# 001 — research import list (Aside exec x5, 2026-10-26)

Sources: /tmp/aside-axwalk.xt9eFP/out.txt (session OGp0SKLY2V9dYyi0) and /tmp/aside-cu-research.NE3yjc/{orca,macos,
crossplat,chatapps}.clean (sessions MEBmjxCcxZVuj1q5, tT8GVRmi0vktEXBn, XClOJYAKaDc43KjR, f2W58bE2UyqcHh0I).
Licenses: stablyai/orca MIT; GNOME Orca LGPL-2.1+ (ideas only); background-computer-use, Peekaboo, AXorcist, kmsg,
openkakao-cli, macapptree, Windows-MCP MIT; screenpipe commercial and cc-haha non-OSI (ideas only); NVDA GPL-2.0 (ideas only).

## Ranked for the driver (macOS first)
| # | Technique | Proven in | Decision |
|---|---|---|---|
| 1 | Dense collections: AXVisibleRows -> frame overlap fallback -> count line; never keep "first N" (oldest chat rows) | stablyai/orca main.swift L2024-2029, L2177-2186; background-computer-use AXDenseCollectionSupport.swift; GNOME ax_utilities_table.py L577-664 (corner hit-test) | ADOPTED as wp1 (deferral + visible first + count line). Frame-overlap fallback -> backlog B1 |
| 2 | Emit the focused element and its ancestor chain regardless of budget | background-computer-use AXRawCaptureService.swift L691-716; AXorcist Element+Hierarchy.swift L44-53; kmsg SendCommand.swift L352-449; GNOME flat_review.py L636-716 | CANDIDATE wp5: adopt if wp2 shows a default read still truncates before the input, else backlog |
| 3 | Batch per-node reads with AXUIElementCopyMultipleAttributeValues, single-read fallback; a generic failure on an optional attribute must not drop the node | Peekaboo AXDescriptorReader.swift L33-55, L130-230; screenpipe macos.rs L1600-1640 (~3x/node); openkakao ax_send.rs (~2x on KakaoTalk) | CANDIDATE wp5 (next driver PR/tag; perf, contract-neutral) |
| 4 | Per-call AX messaging timeout = min(cap, remaining walk budget) | stablyai/orca runtime.py L38-59, L120-135 | CANDIDATE wp5 (tree.rs:44 uses a fixed 2.0 s per element, so one slow call can overrun a 1 s budget) |
| 5 | Per-element attribute-support cache, never read an attribute twice per walk | stablyai/orca main.swift L1947-1966, L2124-2159; issue stablyai/orca#6051 | backlog B2 (fold into #3 if cheap) |
| 6 | Treat AXTextArea under AXRow/AXCell/AXTable as content; the remaining editable text area is the likely input | kmsg issue #3 fix 44202f9, SendCommand.swift L495-545 | wp3 note wording; driver hint -> backlog B3 |
| 7 | Hung-app marker (~1 s) after a timeout, dead-element memory | GNOME ax_object.py L43-362 | backlog B4 |
| 8 | Stable element identity across snapshots (fingerprint locators) | background-computer-use AXRawCaptureService.swift L898-960 | backlog B5 (since/tokens across scroll) |
| 9 | AXObserver-driven incremental refresh | no project proves it for trees | backlog B6 (unproven) |

## Chat-app guidance (GOAT skill notes, not driver code)
- Send verification: composer empty after Return and a new outgoing bubble with the exact text (openkakao
  send_via_ax_classified L1950-2090); otherwise report uncertain, never auto-retry.
- Wrong-chat guard: exact unique chat title; compare the chat window title before typing (openkakao L68-85, L496-533).
- Since KakaoTalk 25.9 chat rows expose no AXPress; selecting the row by token then Return worked on this Mac
  (2026-10-26 run), so keep the existing note.
- KakaoTalk may refuse to send while history is scrolled up (kakao-terminal, author claim only).
Adopted into wp3 as at most one extra sentence (verification); the rest stays here.

## Windows / Linux (backlog B7, shared policy)
Steps "spot dense list -> visible rows -> count line -> later siblings first -> off-screen only for query" are shared;
per-platform visible-row sources: UIA cached IsOffscreen via one-level CacheRequest (Windows-MCP tree/service.py
L554-562; keep edit boxes even if offscreen), AT-SPI Collection GetMatches with SHOWING+VISIBLE or table corner
hit-test. ItemContainer/VirtualizedItem only for query lookups (realizing changes app state).


## Backlog B8 (from wp5 audit r1): deadline-clamped AX timeouts need scoped restore of the 2 s policy on every exit
(retained snapshot objects keep per-object timeouts and later actions use them), re-checks between native calls, and
honest incompleteness when a shortened call fails; not adopted.
