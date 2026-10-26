 that skips layout-only elements), then walks depth-first under the budget (`platform-windows/src/uia/mod.rs` L307-324, L649-695). The walk doesn't check visibility or reorder anything. That one-shot fetch also runs before the budget starts counting (comment at L276-278), so a huge list that isn't virtualized gets paid for in full first.
- **Linux:** It reads the child count first and skips any container with more than 2048 children (`CHILD_ENUMERATION_CAP`, `atspi/native.rs` L633-640, L1582-1587). Below that cap it fetches every child and pushes them all onto the stack in order (L1833-1834). It never checks the "manages descendants" flag (see #3).

**Techniques, ranked by expected value**

1. **Walk later siblings first, or reserve budget for them (Windows-MCP)**
   - Source: `CursorTouch/Windows-MCP` `src/windows_mcp/tree/service.py` L859-865 walks native-app children right to left. L1029 restores the original order before output. L861-865 stops descending once the budget runs out.
   - Proven by code. MIT.
   - For the driver: this is the cheapest fix for the KakaoTalk pattern, because an input box placed after the message list gets visited before the list can eat the budget. It works the same on all three platforms. The more general version: walk siblings one level deep first, then expand dense collections with whatever budget is left.

2. **Linux: show only "showing" items in big containers**
   - Spec: SHOWING means the item and all its ancestors are shown. VISIBLE alone means only "potentially" visible, possibly scrolled or clipped out (`GNOME/at-spi2-core` `atspi/atspi-constants.h` L524-527, L538-546).
   - Orca filters on SHOWING plus VISIBLE everywhere (`GNOME/orca` `src/orca/ax_utilities_collection.py` L849-910).
   - The Collection interface's `GetMatches(rule, sortby, count, traverse)` returns only matching descendants in one call, with a result cap (`at-spi2-core` `xml/Collection.xml` L20-73; Orca wrapper `src/orca/ax_collection.py` L45-135).
   - Proven by code. Orca and at-spi2-core are LGPL-2.1, so reuse the technique, not the code. The D-Bus interface itself is a public spec.
   - Cost: the app still loops over all children, but inside its own process. For GTK3/ATK apps that loop stops at 65,536 children (`atk-adaptor/adaptors/collection-adaptor.c` L501-539; the 65,536 cap is defined at `atspi-constants.h` L1801). That's far cheaper than one D-Bus call per row.
   - Support:
     - **Qt:** answers `GetMatches` only (`qt/qtbase` `src/gui/accessible/linux/atspiadaptor.cpp` L1925-1958).
     - **GTK4:** I found no Collection handling in `gtk/a11y/gtkatspicontext.c`. This is inferred from a code search, not confirmed.
     - **Chromium:** not verified.
   - For the driver: when the child count is above a threshold, call `GetMatches` for SHOWING plus VISIBLE with a count limit of about 50. Then emit a "+N offscreen" row using the child count. If the app doesn't support it, fall back to the current cap.

3. **Linux: respect the "manages descendants" flag**
   - Spec: this flag means the app's children "should not, and need not, be enumerated" (`atspi-constants.h` L547-556). Orca uses it to resolve the active child (`src/orca/ax_object.py` L678-700).
   - Spec plus Orca code. LGPL-2.1.
   - For the driver: treat it as a dense-collection trigger even when the child count is under 2048. Read the active child (Collection `GetActiveDescendant`, `Collection.xml` L162) plus the showing items, never the full list.

4. **Linux tables: find visible rows by hit-testing the corners (Orca)**
   - Source: `src/orca/ax_utilities_table.py` L577-643, L646-664. It gets the table's rectangle, hit-tests near the top-left and bottom-right corners to find the first and last visible cells, then reads only that row range by index. L698-737 does the same per row with a SHOWING check.
   - Table interface: row count and cell-at-index (`at-spi2-core` `xml/Table.xml` L23, L81).
   - Proven by code. LGPL-2.1, technique only.
   - For the driver: this gives a visible-rows equivalent without listing children, and it costs a handful of calls. The same idea works on Windows using hit-testing (`ElementFromPoint`) on the list's rectangle.

5. **Windows: fetch one level at a time instead of the whole window**
   - NVDA fetches each element's children in one bulk call, one level at a time (`nvaccess/nvda` `source/NVDAObjects/UIA/__init__.py` L2233-2265; the walker plus bulk-fetch calls at L2194-2231).
   - Windows-MCP does the same with separate requests for "this element" and "this element plus its children" (`tree/service.py` L945-950; `tree/cache_utils.py` L50-90, L156-208).
   - Microsoft's docs say the cache defaults to the control view and the request's scope controls which elements get pre-fetched (<citation refs="JhZkS7C5ZF-g-lLQEN8Mo">by default, caching is performed only for elements in the control view, and TreeScope sets which elements are cached</citation>).
   - Proven by code. NVDA is GPL-2.0, technique only. Windows-MCP is MIT.
   - For the driver: replace the whole-window fetch with one-level fetches so the budget covers the cost. A dense list's children then arrive in one call, and the driver can sort and filter them by visibility before going deeper.
   - Contrast: terminator (MIT) does a whole-subtree fetch (`mediar-ai/terminator` `crates/terminator/src/platforms/windows/tree_builder.rs` L388-469). It reports about 30-50x faster small trees, but I found no visibility filtering, so it carries the same large-list risk.

6. **Windows: rank children by the cached "offscreen" property, but keep text inputs**
   - Windows-MCP: `is_visible = area>0 and (not is_offscreen or EditControl or browser ListItem)` (`tree/service.py` L554-562). Explicitly keeping edit boxes even when marked offscreen suggests that flag is unreliable for text inputs, which fits our problem.
   - pywinauto also derives "visible" from the offscreen property (`pywinauto/windows/uia_element_info.py` L182).
   - Proven by code. MIT and BSD-3.
   - For the driver: inside a dense list, show items that aren't offscreen first, summarize the rest, and never drop an edit box on the offscreen flag alone.

7. **Windows: look up offscreen list items by name on demand (ItemContainer + VirtualizedItem)**
   - Spec: lists that only build their visible items (<citation refs="jqhmHX4rbBnNH4R5xsGqh">virtualized items do not exist in the tree; FindItemByProperty returns a placeholder supporting only VirtualizedItem, and Realize exposes the full element</citation>). Other rules from the same page:
     - <citation refs="jqhmHX4rbBnNH4R5xsGqh">no item count or index information is available for virtualized items</citation>
     - <citation refs="jqhmHX4rbBnNH4R5xsGqh">FindItemByProperty can be slow</citation>
     - <citation refs="jqhmHX4rbBnNH4R5xsGqh">placeholders can be invalidated by another call or a viewport change, so realize immediately</citation>
   - pywinauto uses it only for single-item lookups by name or index, with a fallback (`pywinauto/controls/uia_controls.py` L917-968). Its `get_items()` (L973-975) just returns the realized children.
   - Proven by code. BSD-3.
   - For the driver: use it only for `query` lookups that target an offscreen row, never in the default walk. Realizing an item makes the app build it in the UI, which changes app state.
   - Anti-pattern: FlaUI's WPF `ListBox.Items` loops over the whole container this way, enumerating every item including placeholders (`FlaUI/FlaUI` `src/FlaUI.Core/AutomationElements/ListBox.cs` L29-50). Its own ItemContainer tests are marked ignored (`src/FlaUI.Core.UITests/Patterns/ItemContainerPatternTests.cs` L6). MIT.

8. **Use a search call instead of walking when there's a query**
   - Microsoft says `FindAll` returns matches in tree order and warns against searching the whole desktop (<citation refs="ZKuWjqLBxl0wgNldTs9I9">a whole-subtree search could iterate thousands of items and lead to a stack overflow</citation>).
   - NVDA's quick navigation uses `findAll(TreeScope_Descendants, condition)` for typed searches (`source/UIAHandler/browseMode.py` L233-256).
   - pywinauto's default walker applies its search condition while walking, and its full "raw view" walker is documented as slow (`uia_element_info.py` L101-102, L415-432).
   - Proven by code.
   - For the driver: with a substring query, ask the provider to match on control type or other indexed properties in one call. Then filter the names on our side, rather than walking and filtering.

9. **Linux: bulk-load the tree with the Cache interface**
   - Spec: `GetItems` returns all objects in one call, then the client updates from add/remove events (`at-spi2-core` `xml/Cache.xml` L3-23, L78-108). GTK4 has `gtk/a11y/gtkatspicache.c`. Qt doesn't appear to (no match in `atspiadaptor.cpp`; inferred).
   - Spec only. I didn't find a client that uses it for this.
   - For the driver: optional and medium value. It speeds up the walk and the `since` diff reads, but it returns the whole app, so it doesn't fix dense lists by itself.

10. **Windows: run the walk inside the target app (UIA Remote Operations)**
    - NVDA turns this on for Windows 11 and later (`source/UIAHandler/remote.py` L35-51). Its readme says the code runs "all in one cross-process call", and that iterator functions can walk element trees and yield results across instruction limits (`source/UIAHandler/_remoteOps/readme.md` L6, L533-556). Microsoft's helper library is `microsoft/microsoft-ui-uiautomation` (MIT).
    - Proven in NVDA (GPL-2.0). Not verified for this driver.
    - For the driver: a later option to do "visible rows plus later siblings" in one round trip. High effort.

11. **Budget only counts output, plus cycle protection (Windows-MCP)**
    - Source: `src/windows_mcp/tree/budget.py` L1-92 (default 500, marks results as truncated). Cutting cycles by repeated element IDs: `tree/service.py` L479-496.
    - Proven by code. MIT.
    - For the driver: Linux already counts only actionable nodes (`native.rs` L1842-1845). Windows doesn't, as far as I can tell (unverified). Adding the cycle cut protects the walk against providers that loop back on themselves.

**Not verified or out of scope**
- **Narrator:** closed source, so I couldn't inspect how it handles large lists. Microsoft's open tool Accessibility Insights (`microsoft/axe-windows`, MIT) just caps the element count (`src/Desktop/UIAutomation/TreeWalkers/TreeWalkerForTest.cs` L49-52, L152) and chooses between the raw, control and content views (`A11yAutomation.cs` L318-331). No virtualization logic.
- **terminator:** has max depth plus per-call timeouts (`tree_builder.rs` L31-34, L143-144, L356-377). I found no offscreen or visible-row filtering.
- **Chromium and GTK4 Collection support:** not confirmed.
- **KakaoTalk for Windows:** I didn't check how well its UI exposes accessibility at all.

**How this maps to one cross-platform "visible rows first" policy**

| Policy step | macOS | Windows (UIA) | Linux (AT-SPI) |
|---|---|---|---|
| 1. Spot a dense list | `AXRows` count | List/DataGrid/Table/Tree type, many children, or ItemContainer support | Child count above threshold, "manages descendants" flag (#3), or table row count |
| 2. Get visible rows | `AXVisibleRows` | Not offscreen, read from one-level fetch (#5, #6), or corner hit-testing (#4) | `GetMatches` for SHOWING plus VISIBLE (#2), or table corner hit-test (#4) |
| 3. Summarize the rest | "+N offscreen" row | Count from child count or GridPattern row count | Count from child count or table row count |
| 4. Protect later siblings | Same for all three: reserved budget or later-siblings-first (#1) | | |
| 5. Reach offscreen items only for a `query` | — | ItemContainer lookup plus Realize (#7) | Collection with a role/state rule plus a client-side name filter |

Steps 1-4 are fully shared. Only "how do I get the visible rows" needs per-platform code. #7, #9 and #10 are platform-specific extras, not part of the core policy.
EXIT=0
