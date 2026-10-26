# 261026 cua dense walk — roadmap

Goal: a default `get_window_state` read (timeout_ms 1000, max_elements 250) of a macOS window that holds a
dense list or table still returns the window's other controls. Trigger: KakaoTalk chat windows, where the
message history AXTable is walked first and the message input `AXTextArea "Enter a message"` is never reached.

## Evidence (2026-10-26)
- Shipped driver 0.37.0-goat.2 via `cua-driver mcp --direct` on KakaoTalk "<group-chat>" (pid 34594, window 62049):
  truncated by timeout after 23 nodes (74 pending), input missing (harness /tmp/dense-walk-harness.*).
- KakaoTalk is slow: ~40-75 ms per visited node. Visible rows alone (10 rows x ~5 nodes) exceed 1 s, so
  "visible rows first" inside the table is not enough: the rows must wait until the rest of the window is walked.
- AX probe: message AXTable rows=54, AXVisibleRows=10; input lives in a sibling AXScrollArea > AXTextArea.
- Cause: depth-first walk in rust/crates/platform-macos/src/ax/tree.rs:432 (`walk_element`) recursing children in
  AXChildren order; identical in tag cua-driver-rs-v0.37.0-goat.2 and goat-si/cua-driver main 0ab1a14d.
- Workaround already proven: `max_depth:2` returns the input in 0.65 s, untruncated.

## Constraints
- Only `get_window_state` changes behavior (thread-local toggle like `with_menus_collapsed`, tree.rs:786);
  setup_ui.rs, recording_hooks.rs and other walkers keep the full depth-first walk.
- Markdown keeps document order and indentation (splice deferred chunks back at their anchors), so
  `filter_tree` (query) ancestors and `since` diffs keep working. After splicing, nodes and lines are in document order and element indices are renumbered in
  that order, so indices stay unique and ascending (see 010 Invariants).
- No change to Windows (UIA) or Linux (AT-SPI) walks in this unit (backlog, 040).
- Web content (in_web_content) is never windowed.
- Release: tag must equal rust/Cargo.toml workspace version (goat-ci.yml version job). Bump to 0.37.0-goat.3
  (Cargo.toml, VERSION, Cargo.lock), as in #17 (739ef979).

## Work phases
| id | doc | depends | summary |
|---|---|---|---|
| wp0 | this + 010-040 | - | docs-first roadmap |
| wp1 | 010 | wp0 | driver change + unit tests + version bump + CHANGELOG, sol implementer lane, sol review |
| wp2 | 020 | wp1 | live before/after on KakaoTalk via harness |
| wp3 | 030 | wp0 (bump after wp1 release) | GOAT KakaoTalk note + CUA_DRIVER_VERSION pin bump PR |
| wp4 | 040 | wp0 | Aside research (orca, macos, crossplat, chatapps) -> ranked import list, adopt low-risk items |

## Publication (decision `publish`, user 2026-10-26)
Open PRs; after CI passes AND the wp2 publication gate (020) passes, merge the cua-driver PR and tag `cua-driver-rs-v0.37.0-goat.3`; open the GOAT pin-bump PR.
GOAT merge is not authorized.

