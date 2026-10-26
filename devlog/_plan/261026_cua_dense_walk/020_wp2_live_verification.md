# wp2 — live verification on KakaoTalk

Harness: /tmp/dense-walk-harness.*/harness.mjs <binary> <pid> <window_id> [argsJson] runs `<binary> mcp --direct`
over stdio (no daemon), calls get_window_state with include_screenshot false and prints ms, truncated, nodes,
input_found, tail. Read-only; never type or click.

Cases (old = /Applications/GOAT (Nightly).app/.../cua-driver 0.37.0-goat.2, new = target/release/cua-driver):
1. KakaoTalk chat window (an already open chat such as "<group-chat>"), default args: new must report input_found true; record
   truncation fields, ms and the count lines.
2. Same with query "Enter a message": new finds it; old baseline recorded.
3. Same with query naming an off-screen message text: new walks off-screen rows (phase 3) and finds it, or reports
   truncation honestly.
4. KakaoTalk main window chat list (window titled "KakaoTalk"), default args: visible chats listed, count line present.
5. A non-dense app window (Calculator or Finder) default args: output identical in shape between old and new
   (no count lines, same rows).
Record a before/after table in 021_live_results.md. Criterion c-2 needs case 1.


## Publication gate (audit r1 #5)
Merge and tag happen only after cases 1, 4 and 5 pass on a release build of the exact PR head, and again on the merge
commit before tagging. This is a direct-MCP smoke on macOS (the only changed platform); the GOAT-integrated check through
the signed helper happens in the GOAT pin PR and is reported there; Windows/Linux code is unchanged and only CI-built.


## Rev 3 (audit r2)
- Binary under test: `/Users/jun/Developer/goat-cua-driver-dense/rust/target-direct/release/cua-driver` (the env in 010).
  Record `git rev-parse HEAD` and `shasum -a 256` of that binary for every acceptance run (exact PR head and merge commit).
- Dense apps: KakaoTalk chat window and chat list (AXTable) plus a second app: Finder "Applications" window in list view
  (AXOutline) or, if it is not list view, System Settings sidebar (AXOutline). Non-dense control: Calculator.
- The harness also requests tree_format "both" and checks, for every [N] in the markdown, that elements[] has an entry
  with element_index N whose role matches the line's role and whose parent_index matches the nearest indexed ancestor
  line: this proves renumbering end to end on real AX data, not only rendered text.

- Measured candidates (base binary, 2026-10-26): Finder "generations" window (column view; AXOutline sidebar + AXBrowser
  with AXList columns) truncates at the default budget (truncated true, 106 elements) -> second dense app. System Settings
  sidebar AXOutline (123 elements, not truncated) -> third check. Finder "Applications" is icon view (AXList, few items).
