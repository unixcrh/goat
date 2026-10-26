nsafeDowncast(value, to: AXUIElement.self)
    }

    static func elementArrayAttribute(_ element: AXUIElement, attribute: CFString) -> [AXUIElement] {
        copyAttributeValue(element, attribute: attribute) as? [AXUIElement] ?? []
    }

    static func childElements(_ element: AXUIElement) -> [AXUIElement] {
        let visibleChildren = elementArrayAttribute(element, attribute: "AXVisibleChildren" as CFString)
        if visibleChildren.isEmpty == false {
            if visibleChildren.count >= AXDenseCollectionSupport.windowingThreshold,
               let visibleRows = denseVisibleRowsIfAvailable(for: element) {
                return visibleRows
            }
            return visibleChildren
        }
        let children = elementArrayAttribute(element, attribute: kAXChildrenAttribute as CFString)
        if children.count >= AXDenseCollectionSupport.windowingThreshold,
           let visibleRows = denseVisibleRowsIfAvailable(for: element) {
            return visibleRows
        }
        return children
    }

    private static func denseVisibleRowsIfAvailable(for element: AXUIElement) -> [AXUIElement]? {
        let role = stringAttribute(element, attribute: kAXRoleAttribute as CFString)
        guard AXDenseCollectionSupport.isNativeCollectionRole(role) else {
            return nil
        }

        let rows = elementArrayAttribute(element, attribute: AXDenseCollectionSupport.rowsAttribute)
        guard rows.count >= AXDenseCollectionSupport.windowingThreshold else {
            return nil
        }

        let visibleRows = elementArrayAttribute(element, attribute: AXDenseCollectionSupport.visibleRowsAttribute)
        guard visibleRows.isEmpty == false, visibleRows.count < rows.count else {
            return nil
        }

        return visibleRows
    }
Background-computer-use (actuallyepic, MIT) already has almost exactly the planned fix, in working Swift code. Native list, table and outline elements with 80 or more rows walk only `AXVisibleRows`. If that fails, they keep only rows whose position and size fall inside the parent's frame, plus 24 px. Each windowed collection reports total, returned and first/last row numbers. Upstream trycua has not touched `tree.rs` since 2026-10-15, which is before v0.37.0, and the GOAT fork's `tree.rs` has no visible-rows logic yet.

Everything was read through the GitHub API at these heads:
- background-computer-use `52116acf`
- openclaw/AXorcist `56b7913b` (steipete's repos now live under openclaw)
- openclaw/Peekaboo `0ecd54a6`
- cc-haha `a576f2c9`
- screenpipe `5d84243a`

Nothing was signed into, posted or written.

## Ranked techniques

**1. Window dense collections to visible rows, then summarize the rest.** Proven by code. MIT.
- Sources (actuallyepic/background-computer-use):
  - `AXFoundation/AXDenseCollectionSupport.swift` L3-20: threshold 80; roles AXTable, AXOutline, AXList, AXCollection, AXContentList.
  - `StatePipeline/AXPipelineV2/Capture/AXRawCaptureService.swift`:
    - L127-146: reads AXRows and AXVisibleRows in one batched call, only for native, non-web collection roles.
    - L451-560: picks `visibleRows`, then the viewport fallback, then `visibleChildren`.
    - L562-596: maps visible rows back to their real row numbers so paths stay stable.
    - L598-655: viewport fallback; each row-frame read has a 0.05 s timeout.
    - L657-673: summary fields (`totalItems`, `returnedItems`, `visibleStartIndex`/`visibleEndIndex`, `reason`).
    - L675-689: also prefers `AXVisibleChildren` for List, Table, Row, Outline and ScrollArea.
  - The same logic on the action side: `Actions/Shared/AXActionRuntimeSupport.swift` ~L223-257.
- How it applies: in `walk_element`, branch on collection roles before `copy_children`. Emit one row like `AXTable (rows 412-431 of 2,180 visible; query to search)`, the same pattern as the existing collapsed-menu note (upstream `tree.rs` L654-662, L780-781). The input `AXTextArea` then gets budget.

**2. Read the focused element's ancestors first.** Proven by code. MIT.
- background-computer-use `AXRawCaptureService.swift` L56 and L691-716: gets the focused element's ancestor chain via `AXParent` and maps it into the snapshot.
- AXorcist `Sources/AXorcist/Core/Element+Hierarchy.swift` L44-53: adds `AXFocusedUIElement` as an extra child of the app root, "to discover the focused textarea".
- How it applies: before the walk, get the window's `AXFocusedUIElement`. Visit its ancestor chain first, or always emit it outside the budget. KakaoTalk's input is usually focused, so this guarantees it even if windowing misses.
- **Not found in any source:** keeping a share of the budget for later siblings. That is only my suggestion.

**3. Read many attributes in one call (`AXUIElementCopyMultipleAttributeValues`).** Proven by code.
- Screenpipe `crates/screenpipe-a11y/src/tree/macos.rs`:
  - L1600-1640: one call fetches role, value, title, description, position and size. A code comment says this was measured as about 3x faster per node on 2026-07-10, with a benchmark in `examples/macos_axbatch_bench.rs`. I did not re-run it.
  - L1685-1693 and L1990-2010: the children list is fetched in the same call after pruning.
  - **License:** a commercial license. Take the ideas only, don't copy code.
- Peekaboo `Core/PeekabooAutomationKit/.../Services/UI/AXDescriptorReader.swift` (MIT):
  - L33-55: a generic `.failure` on an optional attribute must not drop the node. NSTextView returns it for AXDescription, which is "how a document's editable text area disappears".
  - L130-145 and L208-230: batch read, then fall back to one-by-one reads (L173-205).
- background-computer-use `AXReadSession.multiple` L1064-1096 (MIT) also falls back to single reads on failure.
- How it applies: replace the 7+ single reads per node in `walk_element` with one call. Adopt Peekaboo's error rule, or text areas can silently vanish.

**4. Use the rows as the child list for outlines, lists and tables, with a cap.** Proven by code.
- cc-haha `native/cu-helper/Sources/cu-helper/AXTree.swift`:
  - L1522-1575: for Outline, List, Table and AXBrowser, uses AXRows instead of AXChildren, and removes duplicates with `CFEqual`.
  - L1465-1474: keeps rows whose frame intersects the parent, capped at 20 (`maxVisibleRows`, L108).
- **License:** "cc-haha Community Source License 1.0", which is not OSI-approved. Ideas only.
- macapptree (MacPaw, MIT) `macapptree/uielement.py` L221-246: clips each node's visible box against its parent's visible box, recursively. This handles nested scroll areas better than checking only the direct parent.
- How it applies: this is the fallback when `AXVisibleRows` is empty or unsupported. A per-collection cap stops a chat from eating the budget.

**5. Keep element identity stable across snapshots, for `since` diffs.** Proven by code.
- cc-haha `AXTreeDiff.swift` (non-OSI license, ideas only):
  - L138-194: an element keeps its old ID only if its locator appears exactly once in both snapshots. IDs only increase and are never reused.
  - L288-306: the old ID set is reused only when it's the same proven process and the same window ID. A diff still rebuilds the full tree.
- background-computer-use `AXRawCaptureService.swift` L898-960 (MIT): a refetch locator built from a fingerprint (role, subrole, title, description, placeholder, help, identifier, URL host), plus parent and ancestor fingerprints, position among siblings, and role path. It is resolved again in `Actions/Shared/AXActionTargetResolver.swift` L392-455.
- How it applies: element tokens survive rows scrolling into view. Windowed rows need these locators, because their position in the list shifts.

**6. Pick the right text input and verify the typing.** Proven by code.
- background-computer-use `AXActionTargetResolver.swift` (MIT):
  - L301-352: score the focused element as a text-entry target.
  - L354-390: otherwise accept a text area only if there is exactly one candidate.
- Peekaboo `BackgroundInputDriver+FocusedTextCompletion.swift` L1-40 (MIT): checks the typed text by exact UTF-16 comparison, including the selection range.
- How it applies: with no element given, `type_text` falls back to the single `AXTextArea`. This matters for Korean and emoji text.

**7. A configurable breadth-first or depth-first walk with a deadline.** Proven by code. MIT.
- AXorcist `Sources/AXorcist/Search/AXTraversalOptions.swift` and `Search/AXTreeTraversal.swift` L1-166: one walker with an order switch, a deadline, and a rule that skips an element already expanded at the same or shallower depth.
- Hammerspoon `extensions/axuielement/axuielement.lua` ~L631-712: element search is breadth-first, using a queue and coroutine yields.
- How it applies: breadth-first reaches the input's level before going deep into rows. It's a cheap stopgap, but it loses depth, so it's weaker than #1 plus #2.

**8. Short-lived caching and duplicate detection.** Proven by code.
- Peekaboo `ElementDetectionCache.swift` L1-60 (MIT): a 1.5 s cache keyed by window, pid, process start and flags, also cut short when the desktop changes.
- Screenpipe `tree/cache.rs` (commercial): SimHash fingerprint, treated as "unchanged" within a Hamming distance of 10.
- How it applies: repeat reads within one agent step skip the walk.

**9. Not found anywhere: updating the tree incrementally from accessibility notifications.**
- No surveyed project refreshes the tree from AXObserver events. Observers are only used for menus (background-computer-use `Menu/AXMenuObserverTracker.swift` L80), window move/resize (`WindowMotionBackend.swift` L117-118) and general observation (AXorcist `AXObserverCenter.swift` ~L866).
- cc-haha says outright that a diff still rebuilds the full tree. Treat this idea as unproven.

**10. Small extras.**
- Screenpipe `macos.rs` L2022-2208 (commercial):
  - Yields the thread every 100 nodes.
  - Resets the depth counter at AXWebArea so Electron's wrapper layers don't use up `max_depth`.
  - Has a single stop check covering node count and timeout (L1330-1344).
- Peekaboo `AXTreeCollector.swift` L30-50 and L191-216 (MIT) records separate flags for why a read was cut short. Its defaults are depth 12, 1000 elements and 250 children per node (`DesktopObservationRequestModels.swift` L34-55).
- **Anti-pattern:** Peekaboo and browser-use macOS-use (`mlx_use/mac/tree.py` L52-53, L207-213) cut collections to the first 250 children. In a chat that keeps the oldest messages, so don't copy it.

## Low or no value
- **Upstream trycua/cua after v0.37.0** (released 2026-10-20). No commit touched `ax/tree.rs`; its last change was `3722b11a`. The two `ax/` changes, `a4b5fec1` (hotkeys) and `2d5d5d64` (Space-free window enumeration), don't affect the walk. Two others look related by title but I didn't open them: `97991403` ("retry unverified macOS window prefetches") and `d0eebf0f` (Windows tree completeness). The collapsed-menu change `c1c2b5fe` (2026-10-08) is already in the GOAT fork.
- **mediar-ai/terminator.** macOS support was deleted in `0c11011c` (2025-12-16). Its Windows UI Automation code batches properties into one call (`windows/tree_builder.rs` ~L388-410), which is the Windows version of #3.
- **bytedance/UI-TARS-desktop.** I found no macOS accessibility-tree code. It appears to rely on screenshots; not verified beyond code search.
- **OpenAdapt.** No macOS tree walker found, only a Windows structural observer and an old `legacy/openadapt/window/_macos.py`.
- **simular-ai/Agent-S.** `gui_agents/s1/aci/MacOSACI.py` L50-108 is just an older flat list of nodes. Nothing new.
- **Hammerspoon `libaxuielement.m` L330-360.** Uses `AXUIElementCopyMultipleAttributeValues` to read all attributes at once. It confirms the API works but adds nothing beyond #3.

**Not verified:**
- I didn't check whether KakaoTalk's message list actually supports `AXVisibleRows`. The viewport fallback in #1 and #4 covers it if it doesn't.
- I didn't open the original `steipete/` URLs; they redirect to the openclaw org.
EXIT=0
