# Phase 2: enrich a successful launch with the next observation step

Depends on the audited research in `000_plan.md`. Base: `16879c120023d609d2f4b2cd10aac5fa0e8ce701`.

## Exact change map

MODIFY `apps/server/src/cua/ComputerUseGuide.test.ts` first. Add a regression case to the existing response-guide suite: a successful response identified by existing request metadata as `launch_app`, with a returned pid and `launch_state.window_ready=false`, receives a next-step text. It tells the agent to make one fresh `list_windows({pid})`, choose only that app's task-relevant window, and call `get_window_state` before input. An empty listing is a bounded terminal condition: report that the app has not exposed a window yet, with no input, invented id, other app, sleep/poll loop or foreground fallback. Do not call `verify_state` before a window exists: the driver requires both pid and window_id. Run it against the unchanged implementation and retain the expected failure. A window-ready launch gets no duplicate handoff. Retain cases proving errors, malformed JSON and unrelated tools remain unchanged.

MODIFY `apps/server/src/cua/ComputerUseGuide.ts` minimally. Accept optional request-tool context plus returned pid/readiness and append the short next-step text only for the uncovered no-window launch. Do not shape-sniff unrelated responses, duplicate the driver's existing window-ready instruction, invent a pid/window, promise readiness, or bypass fresh listing.

MODIFY `apps/server/src/cua/ComputerUseLeaseProxyOptions.ts` and `apps/server/src/cua/ComputerUseLeaseProxy.ts` only to carry the already-known request tool and returned structured launch identity into the existing output decoration boundary. Preserve all cancellation/screen/admission checks and existing `admitDriverReplyScreenshots` behavior. `apps/server/src/cua/ComputerUseLeaseProxyCli.ts` keeps its existing output sink and does not gain a second correlation mechanism.

MODIFY the existing launch coverage under `apps/server/src/cua/ComputerUseForeground.attachment.test.ts` or `ComputerUseLeaseProxy.test.ts`, selecting the smallest existing launch fixture. Add three behavior cases: (1) two interleaved launches answered in reverse order each get their own no-window handoff, proving correlation rather than response-shape sniffing; (2) cancelled or unknown/stale launch replies produce no handoff; (3) a successful empty-window launch produces the bounded fresh-listing handoff. The guide test asserts the actual emitted recovery call uses only `list_windows({pid})`, never an invalid pid-only `verify_state`. Do not duplicate malformed JSON, unrelated-tool or scope tests already owned by the guide/suite.

No new files, constants, dependencies, public exports or UI changes. Reuse the existing guide and test owners found by searching `makeAppGuide`, `launch_app`, `list_windows` and `get_window_state`.

## Acceptance and activation

- Before: a successful launch response contains no launch-specific observation handoff; new focused test fails for that reason.
- After: only a no-window response includes the handoff and retains original content/structuredContent; a window-ready response is unchanged apart from existing decorations.
- Negative: launch errors, cancelled/unknown responses and unrelated tools get no launch handoff; malformed/non-JSON lines pass byte-for-byte.
- Delayed launch: a successful result with `launch_state.window_ready=false` or no windows directs one fresh `list_windows({pid})`. Empty is a bounded terminal pending report, not input, invented identity, app switching, sleeps, repeated polling, foreground, or an invalid `verify_state` without window_id.
- Multiple windows: select by the task/document using fresh title/bounds, never array position or frontmost status.
- Isolation: launch identity comes from existing outstanding request metadata; no second id map or persistent current target is introduced. Separate proxy cases cover two interleaved launches answered in reverse order and cancelled/unknown replies.
- Authority: existing `ComputerUseScope` tests remain unchanged and pass; no implicit app target or permission is added. `launch_app` remains subject to the existing foreground reservation; this patch does not call it a background-launch grant.
- Runtime: in isolated dev state, use the currently required launch/foreground authority, launch Calculator by approved bundle id, observe the guidance, select its actual listed window and verify display state without moving the user's pointer. If only foreground launch is available, keep it brief and approved; do not represent this as background launch proof.

## Commands

- `vp test run apps/server/src/cua/ComputerUseGuide.test.ts` (direct target; managed Node 26.12.1 in this worktree).
- `vp test run apps/server/src/cua/ComputerUseScope.test.ts` (launch admission unchanged).
- `vp run check:changed` (changed-file CI floor; confirm Node pin if required).
- Real-client pass through `test-goat-app` using isolated `.goat` state; no live userdata or installed-app writes.
- Independent C4 review of the exact diff, followed by exact-head CI and `gh pr merge <pr> --admin --squash --match-head-commit <head>`.

## Completion boundary

Commit only the focused production/test change. Keep research, screenshots and personal paths out of the pushed branch. PR body links public research and reports runtime evidence without private transcripts. Do not merge on queued, cancelled, old-head or source-only evidence.
