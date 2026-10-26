# wp3 — GOAT reflection (rev 2)

Worktree: `node scripts/worktree-add.ts ../goat-cua-dense-walk -b fix/cua-driver-0.37.0-goat.3 origin/dev`.

## Note (packages/provider-core/src/server/builtinSkills/computerUseSkillFiles.ts:31)
Message field: the AXTextArea labelled "Enter a message"; message bubbles are AXTextArea too, so choose by that label.
Off-screen history shows as an "(offscreen rows: N ...)" line. If a read misses the field, read again with max_depth 2.

## Pin bump (after tag cua-driver-rs-v0.37.0-goat.3 publishes)
- Download the five archives and the release SHA256SUMS; each sha256 must match SHA256SUMS, and each downloaded file size must equal the release asset size from `gh release view --json assets`
  (goat-ci.yml:709-714) and `gh attestation verify <archive> --repo goat-si/cua-driver` must pass with the signer
  workflow goat-ci.yml and the tagged source commit (audit r1 #6).
- packages/shared/src/cuaDriverRelease.ts (version, archiveName, bytes, sha256); packages/shared/src/cuaDriverRelease.test.ts
  if it asserts values; third-party-licenses.config.json:268-269; apps/desktop/src/cua/notices/node-runtime-NOTICE.md:10.
- Classify other "0.37.0-goat.2" mentions on origin/dev: docs/internals/computer-use.md:483 (current pin -> update),
  ADR-0022:44 and ADR-0023:22 (update if they state the current pin, keep if historical), devlog/_chase/20_cua_baseline.md,
  20_cua_chase_MOC.md, 20.001_cua_chase_fork_bootstrap.md (historical records -> keep).

## Checks / PR
`vp run check:changed`; `vp test run packages/shared/src/cuaDriverRelease.test.ts`. GOAT-integrated live check: run the
desktop/helper path with the new pin if a local helper build is feasible, else state NOT RUN in the PR. PR body: problem,
fix, wp2 evidence, model/harness line; register with goat pull_request.link. No GOAT merge (decision publish).

