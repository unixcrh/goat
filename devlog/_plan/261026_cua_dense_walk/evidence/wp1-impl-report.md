Implementation lane complete. All requested Rust gates and the specified read-only KakaoTalk release smoke passed. Scope: local branch fix/macos-dense-rows-last in /Users/jun/Developer/goat-cua-driver-dense only. No pushes, PRs, tags, agents, goals, typing, clicks, or sends.

Local commits:

- 398de311654c9ff7c57ee70aa53f6a3ed0cb43c5 — chore(rust): clear existing macOS Clippy warnings
- fad1f7330e4e151520169e98a3dfabc6abb89b74 — fix(macos): read dense lists after the rest of the window

Both commit bodies end with Model: gpt-6.1-sol via GOAT/Codex. Version: 0.37.0-goat.3. git status --short was empty after all gates and smoke.

Behavior: native AXTable/AXOutline/AXList/AXGrid rows yield to the rest of the window, visible rows are read next, and offscreen rows are read only for a non-empty query. Deferred lines and nodes splice back at their document anchors; actionable indices, parent references, and markdown prefixes are renumbered together. Intentionally skipped runs produce one summary line each, summaries cannot satisfy filter_tree queries, missing visibility treats all rows as visible, and native membership uses CFHash buckets with CFEqual. The toggle applies only to !full_output && !observation_only and never windows web content. RAII owns each deferred retain and releases it exactly once, including skipped/refused rows; snapshot retains remain independent. Rows deeper than max_depth are not deferred or summarized. Non-dense walks avoid splice/renumber work.

Changed files (relative to checkout):

```text
rust/CHANGELOG.md
rust/Cargo.lock
rust/Cargo.toml
rust/VERSION
rust/crates/cua-driver-core/src/goat_process_group.rs
rust/crates/platform-macos/src/ax/dense_rows.rs
rust/crates/platform-macos/src/ax/mod.rs
rust/crates/platform-macos/src/ax/reveal_scroll.rs
rust/crates/platform-macos/src/ax/tree.rs
rust/crates/platform-macos/src/document_edit.rs
rust/crates/platform-macos/src/tools/click.rs
rust/crates/platform-macos/src/tools/get_window_state.rs
```

Seven added behavior tests (first six in ax/dense_rows.rs; last in ax/tree.rs):

- rows_yield_to_other_children_and_missing_visibility_keeps_all_rows
- deferred_collections_keep_document_order_and_summarize_each_skipped_run
- spliced_indices_resolve_by_snapshot_position_and_remap_parents
- since_reindex_ranges_ascend_when_deferred_rows_precede_a_later_control
- nested_window_reads_restore_the_previous_row_scheduling_mode
- snapshot_targets_and_retains_survive_splicing_walked_skipped_and_refused_rows
- querying_spliced_rows_keeps_ancestors_and_never_matches_offscreen_hints

The since test also proves a summary count change is one changed row rather than remove/add. The ownership test uses retained CF objects through splice, renumber, snapshot position lookup, parent lookup, snapshot.retain, and drop, and verifies balanced counts for walked, skipped, and refused deferred rows. Mutation proof: temporarily removing renumber caused spliced_indices_resolve_by_snapshot_position_and_remap_parents to fail with indices [0,1,3,None,4,2] versus [0,1,2,None,3,4] (cargo exit 101); original implementation was restored, then the full macOS suite passed.

All acceptance commands ran from /Users/jun/Developer/goat-cua-driver-dense/rust. Final command tails follow.

```text
$ cargo fmt --check
(no output)
exit: 0
```

```text
$ cargo clippy -p platform-macos --all-targets -- -D warnings
    Finished `dev` profile [unoptimized + debuginfo] target(s) in 0.13s
exit: 0
```

```text
$ cargo test -p platform-macos --lib
test window_change_detector::tests::a_quiet_poll_returns_after_the_report_window_and_detaches_the_rest ... ok
test window_change_detector::tests::a_short_deadline_leaves_no_detached_tail ... ok
test window_change_detector::tests::end_tail_stops_the_detached_observation ... ok
test tools::health_report::tests::capture_remediation_through_actual_provider_dispatcher_is_owner_scoped ... ok
test tools::health_report::tests::invoke_full_run_produces_macos_check_set ... ok

test result: ok. 649 passed; 0 failed; 7 ignored; 0 measured; 0 filtered out; finished in 2.50s

exit: 0
```

```text
$ TMPDIR=/private/tmp cargo test -p cua-driver-core --lib
test health_report::tests::fail_mode_does_not_set_is_error ... ok
test health_report::tests::include_filter_runs_only_named_check ... ok
test browser::prepare::tests::late_confirmed_consent_allows_the_original_pending_claim_to_finish ... ok
test browser::prepare::tests::timed_out_consent_drains_before_pending_claim_is_dropped ... ok
test browser::prepare::tests::started_consent_settles_success_refusal_and_timeout_for_both_claim_results ... ok

test result: ok. 1081 passed; 0 failed; 1 ignored; 0 measured; 0 filtered out; finished in 16.62s

exit: 0
```

```text
$ CARGO_BUILD_RUSTC_WRAPPER= RUSTC_WRAPPER= CARGO_PROFILE_RELEASE_BUILD_OVERRIDE_STRIP=none CARGO_TARGET_DIR=/Users/jun/Developer/goat-cua-driver-dense/rust/target-direct cargo build --locked -p cua-driver --release
   Compiling cursor-overlay v0.37.0-goat.3 (/Users/jun/Developer/goat-cua-driver-dense/rust/crates/cursor-overlay)
warning: linker stderr: ld: duplicate -rpath '/usr/lib/swift' ignored
         ld: duplicate -rpath '@loader_path' ignored
  |
  = note: `#[warn(linker_messages)]` on by default

warning: `cua-driver-sdk` (lib) generated 1 warning
    Finished `release` profile [optimized] target(s) in 38.17s
exit: 0
```

Release artifact identity:

```text
HEAD: fad1f7330e4e151520169e98a3dfabc6abb89b74
Binary: /Users/jun/Developer/goat-cua-driver-dense/rust/target-direct/release/cua-driver
SHA-256: 364d154597532035219ddb2ad0fb4894080a3212d526f208320e89bb344f7101
```

Live command (exit 0):

```text
node /tmp/dense-walk-harness.3uRdzn/harness.mjs /Users/jun/Developer/goat-cua-driver-dense/rust/target-direct/release/cua-driver 34594 62049
```

Live JSON:

```json
{
  "ms": 101,
  "args": {
    "pid": 34594,
    "window_id": 62049,
    "include_screenshot": false,
    "tree_format": "markdown"
  },
  "truncated": false,
  "element_count": 36,
  "input_found": true,
  "md_lines": 72,
  "md_tail": [
    "  - [31] AXMenuBarItem \"Chats\" [id=_NS:56 actions=[cancel,press,pick]]",
    "  - [32] AXMenuBarItem \"Edit\" [id=_NS:63 actions=[cancel,press,pick]]",
    "  - [33] AXMenuBarItem \"Window\" [id=_NS:119 actions=[cancel,press,pick]]",
    "  - [34] AXMenuBarItem \"Help\" [id=_NS:151 actions=[cancel,press,pick]]",
    "  - [35] AXMenuBarItem [actions=[press]]",
    ""
  ]
}
```

Deviations and environmental evidence:

- Strict Clippy exposed baseline warnings: unused_mut in cua-driver-core/src/goat_process_group.rs, single_match in platform-macos/src/ax/reveal_scroll.rs, non_upper_case_globals from a constant pattern in platform-macos/src/tools/click.rs, and a mismatched duplicate AXValueCreate declaration in platform-macos/src/document_edit.rs. Minimal equivalent fixes are isolated in 398de311. No warning suppressions were added.
- The first unmodified core acceptance command failed only at the existing Unix-socket fixture: 1080 passed, 1 failed, 1 ignored; path must be shorter than SUN_LEN. This session's default TMPDIR is unusually long. TMPDIR=/tmp then caused six existing Python worker fixtures to crash because /tmp is a symlink and their sandbox grants use canonical paths. TMPDIR=/private/tmp fixes both environmental constraints; the same complete suite passed 1081/0/1. No tests were skipped, weakened, retried in code, or changed. Both failed-run logs are retained alongside the final log.
- The release build passed with the specified wrapper/strip workaround. It still prints the existing duplicate -rpath linker warning for cua-driver-sdk; it is not a build failure.
- Deferred retains use the existing RetainedElement RAII guard, rather than manual release loops. They drop during splice after chunk extraction, before pure index repair; independent actionable-node retains survive into AxSnapshot. The ownership test covers that lifetime explicitly.
- AXRows identifies row membership where available. For collections without AXRows, AXRow children are deferred, and AXList/AXGrid direct items are deferred except scrollbar/column/header chrome. AXVisibleRows falls back to AXVisibleChildren, and absent/empty sets treat all rows as visible.

Upstream issue text and a separate trycua/cua patch are prepared as upstream-issue.md and upstream-trycua.patch in this directory. The patch uses libs/cua-driver/ prefixes and excludes GOAT release metadata and baseline lint cleanup. NEEDS_HUMAN: upstream submission; nothing was sent.

NOT RUN: independent post-implementation review (leaf lane may not spawn agents); WP2 cases 2–5, second dense app, structured tree_format:both live consistency checks, merge-commit smoke, signed-helper/GOAT integration, Windows/Linux CI and runtime, publishing/PR/merge/tag. The specified default KakaoTalk chat smoke is the only live case certified here.
