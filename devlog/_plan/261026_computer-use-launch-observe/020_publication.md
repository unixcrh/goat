# Phase 3: independently review and publish the verified handoff

Depends on a committed, locally verified `010_launch_observe.md` implementation. No production files change in this phase.

## Evidence and delivery steps

1. Dispatch a fresh inherited-model independent C4 reviewer with the original security constraints, exact base/head and complete diff. It must inspect positive, no-window, cancellation and interleaving behavior plus screenshot/admission ordering. Fold real findings and re-review; do not merge on the builder's self-report.
2. Use `test-goat-app` against the isolated worktree's `.goat` state. Preserve live `~/.goat/userdata`, installed apps, unrelated windows and existing dev servers. Capture the successful launch-to-observation exchange and, if practical without weakening security, delayed-window behavior. A runtime blocker is reported, not replaced with source-only certification.
3. Run `vp run check:changed` after the final integration and confirm expected focused tests ran with zero failures. List each unrun layer explicitly.
4. Commit the focused production/test files locally. Before pushing, inspect the complete diff for personal paths, private transcripts, screenshots, credentials and copied Aside implementation; research stays outside the branch.
5. Push `feat-computer-use-proactive` and open one PR to `dev` with a conventional title. Explain the no-window launch gap, the static bounded handoff and unchanged authority. Link public openaside research and include relevant runtime captures through `scripts/pr-assets.ts` only if a UI change requires them; this server-only patch needs a runtime transcript instead.
6. Register the full PR URL with `pull_request.link` and verify `pull_request.list` before finishing. Use `pull_request.watch` while waiting for hosted checks; do not poll or rebase merely because dev moved.
7. Refresh PR head and checks. Merge only when `goat-ci-result=SUCCESS` on the exact current head: `gh pr merge <pr> --admin --squash --match-head-commit <full-head-sha>`. CLEAN or UNSTABLE behind dev is acceptable under repository policy; CONFLICTING requires rebase and new proof.
8. Record the PR with `cxc loop pr-record`, mark criteria only from fresh evidence, and report full head/merge SHA, commands/totals and NOT RUN. Do not claim release or installed-nightly behavior from PR CI.

## Stop conditions

Independent MUST-FIX findings, real-client inability to demonstrate the behavior, missing required checks, old/cancelled/queued CI, or any permission/privacy expansion keeps the PR unmerged. A concrete human-only approval/signing blocker is NEEDS_HUMAN. No force-push, release, deployment or credential change is authorized.
