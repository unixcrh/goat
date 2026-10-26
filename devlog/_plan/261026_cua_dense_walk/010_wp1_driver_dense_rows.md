# wp1 — driver: defer dense collection rows, visible first (rev 2, folds audit r1)

Repo worktree /Users/jun/Developer/goat-cua-driver-dense (branch fix/macos-dense-rows-last from origin/main 0ab1a14d).
Paths below are under rust/crates/ unless absolute. Local release builds need
`CARGO_BUILD_RUSTC_WRAPPER= RUSTC_WRAPPER= CARGO_PROFILE_RELEASE_BUILD_OVERRIDE_STRIP=none CARGO_TARGET_DIR=$PWD/target-direct`
(this Mac's Xcode 27 strip corrupts release proc-macro dylibs; CI is unaffected; target-direct is in .git/info/exclude).

## Invariants (audit r1 #1, #3)
- After the walk, `nodes` and markdown lines are in document order and element indices are renumbered in that order,
  so every existing consumer keeps DFS-equivalent monotonic indices: AxSnapshot::from_nodes resolves by vector position
  (platform-macos/src/ax/snapshot.rs:45-53), build_elements_array_with_token promises markdown order
  (tools/get_window_state.rs:1047-1066), since reindex ranges (cua-driver-core/src/window_state_view.rs:935-949,
  1075-1079) and "stops at row" hints (:354-360, :453-456) assume ascending indices. No consumer change needed.
- Walk-time lines and nodes are 1:1 (tree.rs walk_element pushes one line per node before prune_echo_text_rows), so a
  deferred row's anchor is `nodes.len()` (== lines.len()) and its chunk carries both its lines and its nodes.

## NEW platform-macos/src/ax/dense_rows.rs
- Toggle: `thread_local! ROWS_WINDOWED: Cell<bool>`, `pub fn with_dense_rows_windowed<T>(on, walk) -> T` (restores the
  previous value), `pub(crate) fn rows_windowed() -> bool`.
- `DENSE_COLLECTION_ROLES = ["AXTable", "AXOutline", "AXList", "AXGrid"]`.
- `plan_children(child_count, is_row: impl Fn(usize)->bool, visible: Option<&dyn Fn(usize)->bool>) -> Vec<ChildPlan>`
  (`WalkNow` | `Defer{visible}`); visible None (no AXVisibleRows/AXVisibleChildren or empty set) => every row visible.
- Membership via CFHash buckets + CFEqual (no O(n*m) scans).
- `DeferredRow { anchor, seq, element (retained), depth, parent_index, in_web_content, visible, walked: Option<Chunk> }`,
  `Chunk { lines: Vec<(usize,String)>, nodes: Vec<AXNode> }`.
- `splice(lines, nodes, deferred) -> (lines, nodes)` stable by (anchor, seq). Walked rows insert their chunk; each maximal
  run of intentionally skipped off-screen rows inserts one summary line and no node. Splice returns lines, nodes and a
  parallel `Vec<Option<usize>>` mapping each line to its node (summary lines map to None) for renumbering. Unwalked visible rows (budget refused them; they are counted pending by WalkBudget::admit) insert
  nothing.
- Summary line text: `- (offscreen rows: N; scroll the list, or pass query to search them)` at the rows' depth. Its
  parse_rows identity is `indent|(offscreen|` (stable across N, so a count change diffs as `~`, audit r1 #4).
  `pub(crate) fn is_summary_line(line)`.
- `renumber(lines, nodes, map)`: assign new element_index in document order to actionable nodes, remap
  parent_element_index, rewrite the leading `- [old]` of the mapped line to `- [new]`.

## MODIFY platform-macos/src/ax/tree.rs (thin hooks)
- `walk_element` gains `deferred: &mut Vec<DeferredRow>`; every recursive call and the top-level loop pass it.
- Hook both child loops that can see a collection: the no-content branch (tree.rs:535-552, children at depth+1,
  parent_index unchanged) and the final loop (tree.rs:672-687, depth+1, next_parent). The AXScrollArea/AXGroup branch
  (tree.rs:465-485) only collapses wrappers; a collection inside it reaches one of the two hooks. Condition:
  `rows_windowed() && !in_web_content && DENSE_COLLECTION_ROLES.contains(role)` and not under a collapsed menu.
- `walk_tree_with_web_content` after the top-level loop: phase 2 walks deferred visible rows in seq order, each into a
  fresh chunk (windowing off for nested collections via with_dense_rows_windowed(false,..)); phase 3 walks deferred
  off-screen rows only when query is non-empty; then splice, renumber, CFRelease every deferred element exactly once
  (walked, skipped or refused), then prune_echo_text_rows, render, filter_tree.
- `filter_tree` skips is_summary_line lines as match candidates (audit r1 #4).
- Module doc (tree.rs:12) notes the deferral and that indices are renumbered to document order.

## MODIFY platform-macos/src/tools/get_window_state.rs:285-309 (audit r1 #2)
`let window_dense_rows = !view.full_output && !observation_only;` and wrap the walk in
`with_dense_rows_windowed(window_dense_rows, ..)` inside with_menus_collapsed. Query reads keep windowing (phase 3).

## MODIFY tool description
Add one sentence where get_window_state's description says "START NARROW": long lists and tables are read after the
rest of the window, on-screen rows first; skipped off-screen rows appear as one "(offscreen rows: N ...)" line unless
query is set.

## Tests (dense_rows.rs and tree.rs #[cfg(test)], titles state behavior)
1. plan_children: rows defer, non-row children walk now, visibility respected, missing visibility => all visible.
2. splice: chunks land at anchors in (anchor, seq) order; two collections sharing an anchor stay ordered; runs of skipped
   rows above and below the visible block give two summary lines with right N; refused visible rows insert nothing.
3. renumber: indices ascend in document order after splice; parent_element_index remapped; line prefixes rewritten;
   AxSnapshot-style position lookup (filter actionable nodes) returns the node whose line shows that index.
4. since diff regression (cua-driver-core window_state_view tests or a tree.rs test feeding diff_markdown if reachable):
   markdown produced by splice+renumber with a deferred block before a later sibling yields ascending reindex ranges
   (audit r1 #1 repro "[3-2]").
5. filter_tree (tree.rs tests): a hit inside a spliced row keeps its ancestors; a query "scroll" does not match summary
   lines.
6. toggle nesting restores the previous value.
7. Compound ownership test (platform-macos/src/ax/snapshot.rs tests style, snapshot.rs:107-143; no AX walker needed):
   build chunks of AXNode with retained CF objects, run splice -> renumber -> AxSnapshot::from_nodes, assert
   snapshot.retain(i) returns the node whose rewritten line shows [i] and whose parent_element_index points at the right
   ancestor, and that retain counts are balanced after moving nodes between chunks and dropping the snapshot.
Integration of the FFI walker itself (no fake AX seam exists upstream; adding one is a large upstream-conflicting refactor)
is proven live in wp2 on two dense apps and one non-dense app (rebuttal to audit r1 #3 "walker regression" part).

## Version / CHANGELOG
rust/Cargo.toml workspace version + rust/VERSION -> 0.37.0-goat.3; Cargo.lock via build; rust/CHANGELOG.md entry.

## Acceptance (in rust/)
cargo test -p platform-macos --lib; cargo test -p cua-driver-core --lib; cargo clippy -p platform-macos --all-targets
-- -D warnings; cargo fmt --check; release build (env above); sol review PASS/near-pass.

## Upstream (GOAT.md:20-21, audit r1 #7)
Prepare an upstream issue text and a separate trycua/cua PR patch; sending them needs explicit user approval (outside the
recorded publish decision) — tracked as NEEDS_HUMAN, not done silently.

