# 004 — Done: agent browser card parity (wp1)

## Conclusion

PR https://github.com/goat-si/goat/pull/1708 merged to dev as 0e024dfd10017a957d09c49861db60b177d58d87
(2026-10-26T01:23:21Z, squash, --admin --match-head-commit 3435183d1e). On the desktop app an agent's
natively drawn browser tab shows live in the agents-on-screen card (computer use format) with the
floating player's Open in panel / Pop out / Close actions; one cursor mark for browser and desktop cards.

## Evidence

- Plan audits (gpt-6.1-sol): FAIL (stream approach withdrawn) -> FAIL (4 spec blockers folded, 003) -> PASS.
- Code reviews (gpt-6.1-sol): r1 MUST-FIX 4 (floating PiP, reveal restore, stopped restore, wheel), r2 MUST-FIX 1
  (privacy masking), r3 MUST-FIX 1 (permanent painting hold), r4 MUST-FIX 1 (subagents), r5 PASS at 3435183d1e.
  Every fix landed with a test verified red on the previous head.
- Fresh tests: vp test run src/components/preview src/browser — 28 files, 162 passed (receipt
  .codexclaw/evidence/<session>/test-receipt.json); vp run check:changed all pass.
- Real client: vp run dev:desktop of the branch (isolated .goat, CDP port 9333), a Codex thread drove a
  Wikipedia tab: large card with live page + cursor, no floating player; corner controls over the webview;
  live small card; Close then "Agents on screen" restore. Found and fixed: agent tabs stalled (15 s hover
  timeouts) when no view showed them -> AgentTabPainting.
- CI: goat-ci-result SUCCESS on 3435183d1e; goat-ci all on dev success on 0e024dfd10 (run 40254049764).
- Deploy: goat-nightly run 40257948425 (sha 0e024dfd10, publish=true) succeeded and published
  GOAT Nightly 0.1.2-nightly.20261026.274 (0e024dfd1001) to goat-si/goat-releases at 2026-10-26T03:31:35Z.
  Stable promotion is left to its 24 h schedule.

## Decisions

- cua-driver fork: no change. The on-screen CUA cursor is GOAT's helper (apps/desktop/native/computer-use-helper/Overlay.swift);
  this change is web-client only.
- Take over stays hidden for natively drawn tabs: server browser takeover is stream-only (PreviewSessions.ts:7,290).
- Large card is not masked on private/human (person's own view); small card is.

## What did not improve / residual (LOOP-PESSIMIST-01)

- Hypothesis that died: streaming a parked webview (001) — CdpRelay shares one screencast session across viewers,
  cross-site-frame typing refused, background throttling.
- Pre-existing, not addressed: shared relay screencast between viewers; agent hover on Wikipedia timed out where the
  responsive layout hides the search box at the tab's viewport (page-level, also on dev).
- Popped-out stack cannot host a webview: placeholder + open in main window's right panel; opening when the main window
  is minimized only navigates.
- Refuting evidence for the direction would be: users needing panel-only tools (address bar, devtools) in the card,
  or GPU complaints from painting held during long agent turns.
