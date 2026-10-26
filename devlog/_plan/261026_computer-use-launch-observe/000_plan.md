# Continue from app launch to observed work

GOAT already has admission, launch, observation and verification tools, but a successful launch has no explicit handoff into the observe-act-verify loop. The first research cycle selects a minimal, read-only response-enrichment change: after a successful launch with no ready window, tell the agent to list the opened app's windows and read the chosen window before input. This borrows Aside's observable workflow, not its code or an implicit current-window authority.

## Loop specification

- Archetype: satisfy-spec; research roadmap first, implementation in a later cycle.
- Trigger: requested proactive Computer Use based on an authorized Aside Calculator run.
- Goal: remove the launch-to-observation gap while preserving every admission, window-selection and stop rule.
- Non-goals: no new app handle, implicit current target, polling, screen surveillance, widened grants, new dependency, provider-specific behavior, or copied Aside implementation.
- Resource bounds: local read/write tools and existing gh credentials authorized; no user time/token bound stated; host limits apply.
- Verifier: focused ComputerUseGuide regression tests, `vp run check:changed`, an isolated real-client launch and observation, independent C4 review, exact-head CI.
- Stop: one minimal PR merged, or an evidenced NOOP/blocker without weakening criteria.
- Memory artifacts: this plan, the bound goalplan and test receipts; no private transcripts or screen images in the PR branch.
- Outcomes: DONE as above; NOOP only with evidence of parity; BLOCKED/NEEDS_HUMAN for concrete unavailable prerequisites; UNSAFE if authority or privacy must weaken.
- Escalation: any new public contract, permission change, cross-provider contract expansion, or inability to identify the launched app returns to main before implementation.

## Research evidence

Observed installed Aside 1.0.1022.1: explicit GUI capability attachment was necessary in the tested session; Calculator started at 0, background button actions entered 12+30, and a later read showed 42. The response kept a Calculator last-view panel available. The run proves acquisition-observation-verification and inspectable UX, not the internal implementation.

Public source: https://github.com/minpeter/openaside/tree/2c2186317f6487e79a90da082e56fa05e233c419 . Its `computer-sidecar` and native-provider paths document a helper/socket boundary and app-state/action methods. This is reference material, not production code to copy.

Shipped artifact: REA opened `/Users/jun/.aside/runtime-computer-use/Aside Computer Use.app/Contents/MacOS/aside-computer-use`, SHA-256 `7ff55e700aa7dff9c07cf994d11d7676a65dce4f816ce1c9f2b055325e2f8717`, arm64 Mach-O. Evidence `ev_beb4b4f4d5c60b373d0554f53fd692aadfa1af010996195eb9ad6aed30984fbc` reports 40 dependencies and seven native provenance records; imports/exports are explicitly incomplete. Deep string/decompilation was unavailable because Ghidra is not configured and Hopper is not installed. No installed-binary behavior is inferred from missing symbols.

Current GOAT base: `16879c120023d609d2f4b2cd10aac5fa0e8ce701`. `apps/server/src/cua/ComputerUseGuide.ts:62` already enriches MCP responses; `apps/server/src/cua/ComputerUseLeaseProxyCli.ts:262` applies it to agent output. `packages/provider-core/src/server/builtinSkills/computerUse.ts:14` requires explicit window choice. `apps/server/src/cua/ComputerUseScope.ts:108` retains launch approval checks. `apps/web/src/components/chat/ComputerUseRunCard.tsx:33` already renders status/target/screenshots. No UI or contract expansion is justified by this gap.

## Dependency-ordered roadmap

1. Research and roadmap (this cycle): preserve observed evidence, select the launch handoff, audit and close the documentation cycle.
2. Launch-to-observe handoff: `010_launch_observe.md` is the executable focused change and verification plan across the existing guide, proxy output context and their existing tests.
3. Publication: `020_publication.md` defines independent C4 review, real-client proof, PR registration, exact-head CI and squash-merge evidence.

## Necessity and alternatives

Doing nothing leaves a successful launch detached from the required next observation. Static skill text was considered but is less timely than a response directly following launch. A synthetic launch result with a window identity was rejected because the pinned launch schema has not been shown to guarantee one. A new app handle or implicit current target was rejected because it duplicates explicit window selection and adds stale-target risk. A persistent last-view surface is separate from the demonstrated defect and not included.

## Surface checklist

Server response enrichment and its existing test are the only behavior surfaces. Every provider benefits through the shared lease proxy. Web/desktop/mobile schemas and rendering are unchanged; Settings, command palette, keybindings, scheduled tasks and MCP keep their existing behavior. No reverse-state, transport, connection-mode, documentation, or structure-map change is needed.

## Consultation record

Architect `01a17589-af63-7252-b0dd-717f5667d564` (inherited model) returned D1 guide handoff, D2 correlate the existing request tool and use returned pid, D3 no-window/ambiguous recovery without foreground, D4 guide-only verification with no permission bypass. Main accepted all four; no background-launch gate change is in scope. The pinned macOS driver returns pid, bundle id, name and possibly-empty windows (`/Users/jun/Developer/goat-cua-fork/libs/cua-driver/rust/crates/platform-macos/src/tools/launch_app.rs:450`), and its text already asks for observation when windows exist. The gap is therefore the no-window/generic response handoff, not a missing window schema.

Reflection on revision 1 returned MISALIGNED because correlation belonged in the proxy, pid-scoped selection and bounded no-window recovery were underspecified, and the file scope/integration evidence were incomplete. Revision 2 assigns correlation to the existing proxy request metadata, preserves a proxy integration assertion, requires `list_windows({pid})` plus task-based selection, and explicitly retains launch's foreground reservation. Main folded all four gaps into `010_launch_observe.md`; no design decision changed. The same architect reviewed revision 2 and returned ALIGNED for D1-D4.

Independent reviewer `01a17590-ad47-7471-992e-520568e41c39` returned FAIL on revision 2. Main accepted all blockers: revision 3 enriches only the uncovered no-window case, requires separate reversed-reply/cancelled-response integration cases, and adds the publication decade document. Revision 3's proposed `verify_state` discovery was rejected in re-audit because the driver requires both pid and window_id (`cua-driver-contract/src/verification.rs:149`). Revision 4 therefore uses one fresh `list_windows({pid})` followed by a pending report when empty; it does not invent a wait capability or expand the public contract. D1-D4 responsibilities did not change. The same reviewer re-audited revision 4 and returned VERDICT: PASS with no remaining blockers.

## Verification probe

`vp test run apps/server/src/cua/ComputerUseGuide.test.ts` directly names the change target. The initial test exited 1 because the ambient Node was 24.17.0. `vp env on node` was scoped to this isolated worktree, and `vp env current --json` then reported Node 26.12.1 from `engines.node`. The baseline test passed: 1 file, 6 tests, exit 0. No repository file changed.
