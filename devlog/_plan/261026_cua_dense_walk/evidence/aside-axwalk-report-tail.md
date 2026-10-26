m each repo's default branch, so a link could 404 if the branch isn't `main`.

## 1. Read only the visible rows instead of every row

**Apple's own guidance (macOS SDK headers):**
- `AXUIElementCopyAttributeValues(element, attr, index, maxValues)` returns one slice of an array attribute. The header says it "is useful for dealing with large arrays, for example, a table view with a large number of children." If the range is out of bounds you get `kAXErrorIllegalArgument`; if `maxValues` runs past the end, it just returns up to the end. <citation refs="cWLw2h46m73sZlGGfLScd">Apple doc</citation>
- `AXVisibleChildren` is documented as the subset of `AXChildren` "that a sighted user can see on the screen… currently scrolled into view." It's recommended for elements whose children can be hidden or scrolled away. <citation refs="T8G_SNSmMqHpgVqOb9aYn">Apple</citation>
- The headers also define `AXVisibleRows` (tables/outlines), `AXVisibleCells` (cell-based tables) and `AXRowCount` (grids).
- `AXUIElementGetAttributeValueCount` gets the row total without fetching any rows.

**Projects that do this in code:**
- **background-computer-use (actuallyepic).** Proven in code: it treats `AXTable`, `AXOutline`, `AXList`, `AXCollection` and `AXContentList` as "dense" once they reach 80 children, then returns only `AXVisibleRows` (labelled "dense_native_collection_visible_rows"). If the app doesn't report visible rows, it falls back to keeping rows whose frame overlaps the scroll area. It skips this for web content.
  - https://github.com/actuallyepic/background-computer-use/blob/main/Sources/BackgroundComputerUse/AXFoundation/AXDenseCollectionSupport.swift
  - https://github.com/actuallyepic/background-computer-use/blob/main/Sources/BackgroundComputerUse/StatePipeline/AXPipelineV2/Capture/AXRawCaptureService.swift
- **cc-haha cu-helper (NanmiCoder).** Proven in code: it merges children from `AXChildren`, `AXRows`, `AXContents` and `AXVisibleChildren`, removing duplicates. It keeps rows whose frame overlaps the parent's frame, at most 20 per list/outline, and prints "(showing 0-N of M items)". Other caps: depth 20, 1500 emitted nodes.
  - https://github.com/NanmiCoder/cc-haha/blob/main/native/cu-helper/Sources/cu-helper/AXTree.swift
  - **Weakness:** it still copies all of `AXRows` before filtering, which is the cost you're trying to avoid.
- **jiuwenswarm cua_engine.** Proven in code: it pages through `AXRows`, `AXVisibleRows`, `AXVisibleCells` and similar attributes. It reads the count first, fetches a range starting at 0, then re-reads the count and errors if the table changed mid-read. It checks the time budget before each call.
  - https://github.com/openJiuwen-ai/jiuwenswarm/blob/main/jiuwenswarm/cua_engine/backends/macos/Sources/Read/AXRelationReader.swift

**Caveats:**
- **Visible rows are optional.** An app can simply not report `AXVisibleRows`. The fallbacks above (frame overlap, first N rows) exist because it sometimes comes back empty.
- **Table types differ.** Cell-based tables expose `AXVisibleCells`. View-based `NSTableView` rows are built only when they scroll into view; I didn't find an authoritative note on how that affects these attributes. SwiftUI `List` on macOS reportedly built every row view upfront before Sequoia, per a developer blog, not Apple. <citation refs="THr_kU52KC386u-PEYegL">troz.net</citation>
- **Not verified:** whether Chromium/Electron implements `AXVisibleRows`. background-computer-use explicitly turns windowing off for web content.
- **Not found** in cua, Peekaboo or AXorcist: any windowing by visible rows (code search turned up nothing for those three).

## 2. Visit the important parts first

- **Hammerspoon `elementSearch` is breadth-first** (level by level), and lets you cap depth and result count. Proven in code: https://github.com/Hammerspoon/hammerspoon/blob/master/extensions/axuielement/axuielement.lua (around line 631).
- **AXorcist** offers both `depthFirst` and `breadthFirst` in `AXTreeTraversal.swift`, and checks the timeout between elements. Proven in code: https://github.com/openclaw/AXorcist (`Sources/AXorcist/Search/AXTreeTraversal.swift`)
- **kmsg (KakaoTalk CLI).** Proven in code, and the closest match to your problem. To find the message input it:
  1. Tries a cached path, revalidated before use.
  2. Checks `AXFocusedUIElement` and its parent chain for an `AXTextArea`/`AXTextField` (small BFS, 48 nodes).
  3. Runs a BFS of the focused window, capped at 36 results the first try and 60 the second, with a node budget of at least 200.
  4. Searches the whole app last.

  For the message list it uses per-role caps (`AXTable`: 8, `AXScrollArea`: 12, 600 nodes total) and scores candidates, giving a big bonus to the focused element.
  - https://github.com/channprj/kmsg/blob/main/Sources/kmsg/KakaoTalk/MessageContextResolver.swift
  - https://github.com/channprj/kmsg/blob/main/Sources/kmsg/Accessibility/UIElement.swift
- **cua-driver still walks depth-first**, with defaults of depth 25 and 2000 elements, and returns a partial tree when the budget runs out. That's the same failure mode you're seeing.
  - https://github.com/trycua/cua/blob/main/libs/cua-driver/rust/crates/platform-macos/src/ax/tree.rs
- **screenpipe** stops loading children once the per-turn budget is spent, and switches pruning based on what `AXFocusedUIElement` is.
  - https://github.com/screenpipe/screenpipe/blob/main/crates/screenpipe-a11y/src/tree/macos.rs

**What I'd do for your driver** (my synthesis, not taken from any one project):
1. Pre-read `AXFocusedUIElement` and keep it.
2. For each container, visit the cheap siblings before going into the big collection (`AXTable`/`AXOutline`/`AXList`).
3. Inside the collection, use `AXVisibleRows` or a count plus a ranged read.

## 3. Batch attribute reads and set timeouts

- **Batching.** `AXUIElementCopyMultipleAttributeValues` with `options = 0` returns results in the same order as the names you asked for. Missing attributes come back as an error value or CFNull in their slot; option `0x1` stops at the first error. (SDK header)
- **screenpipe:** proven in code, with a benchmark example included. Batching role, value, title, description, position and size into one round trip measured about 3x faster per node, and it also fetches `AXChildren` in the same batch. Benchmark: `crates/screenpipe-a11y/examples/macos_axbatch_bench.rs` in the same repo.
- **openkakao-cli (Rust, KakaoTalk):** proven in code. It batches 7 attributes (including `AXChildren`) in one call. Its comment says the old one-attribute-per-call approach cost about 4.3 ms per node on KakaoTalk's roughly 700-node main window, and batching roughly halves walk time. Its budget is depth 128, 20,000 nodes and 30 s ("a large chat list can exceed five seconds"), with a 1 s timeout per AX message.
  - https://github.com/JungHoonGhae/openkakao-cli/blob/main/src/ax_send.rs
- **Hammerspoon** batches all attributes through the same call in `getAllAttributeValues`.
- **Timeouts.** Per Apple's header, a timeout set on the system-wide element applies globally. One set on any other element applies **only to that element reference**, not to equal ones; 0 resets it.
  - **cua-driver** therefore sets the timeout on every node before reading it ("per AX object, not inherited"), at 2.0 s.
  - **background-computer-use** sets a timeout on each element plus a separate one for frame reads in dense collections.
  - **cc-haha** cut its timeout from 8 s to 2 s because slow embedded-web (CEF) nodes were dragging reads out.
  - **AXorcist** has `withMessagingTimeout`, which sets the timeout and clears it afterwards.
  - Hammerspoon's docs say the same about per-element scope. <citation refs="84I5mkzviBU6BP9BcfHW6">Hammerspoon</citation>

## 4. KakaoTalk for Mac structure notes (from third-party code, not official)

- **The input box and the message list are separate scroll areas.** openkakao-cli's `find_input_field` finds the input as "an `AXScrollArea` that wraps an `AXTextArea` but no `AXTable`." The scroll area that contains the `AXTable` is the message list, and each message row holds its text in an `AXTextArea`. So a role-only search for `AXTextArea` will match message bubbles too, not just the input.
- **Chat list path:** main window → chatrooms tab → `AXTable` → `AXRow`. The table only exists while that tab is selected.
- **kakao-terminal** detects a chat window by the presence of "scroll area 2", and notes that KakaoTalk can refuse to send while the history is scrolled up, so it scrolls to the bottom first. <citation refs="Jg6WIrorZkGtdzyVCgL8u">kakao_bridge.py</citation>
- **Not verified:** whether KakaoTalk's message `AXTable` reports `AXVisibleRows` or `AXRowCount`. No source I found tests this; a live probe would settle it.

**Couldn't verify:** terminator, macapptree and Peekaboo walk logic (rate-limited or no matches), Accessibility Inspector internals (no public source), and Electron-specific behaviour of visible rows.
EXIT=0
