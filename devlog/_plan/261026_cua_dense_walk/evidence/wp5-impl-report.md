Implementation evidence: e43c020b200f9b8162c67c40142cc02ab84d2094

Branch: perf/macos-ax-batched-reads
Base: 9eeb4d056203087904073cbfd705a00115ba9d89
Class: C3 internal AX modules; public wire format and version unchanged.

Rev 3 behavior implemented: six content attributes in one options=0 call after unchanged role-first gates; shared borrowed converters; exhaustive absence allowlist; walk-local disabling on unsupported/not-implemented/illegal-argument whole-call errors; other failures replay only while budget remains, otherwise stop_for_timeout and role-only node. Slots are borrowed and a single RAII owner releases the copied array on all paths.

Changed files:

- `rust/CHANGELOG.md`
- `rust/crates/platform-macos/src/ax/batch_attrs.rs`
- `rust/crates/platform-macos/src/ax/bindings.rs`
- `rust/crates/platform-macos/src/ax/content_attrs.rs`
- `rust/crates/platform-macos/src/ax/mod.rs`
- `rust/crates/platform-macos/src/ax/tree.rs`

New behavior tests (24, no added sleeps or wall-clock waits):

- `batch_attrs.rs::batch_decoder_keeps_strings_numbers_and_booleans`
- `batch_attrs.rs::only_null_no_value_and_unsupported_slots_are_absent`
- `batch_attrs.rs::every_other_error_slot_requires_single_read_fallback`
- `batch_attrs.rs::an_undecodable_error_slot_requires_fallback`
- `batch_attrs.rs::malformed_batch_results_require_fallback`
- `batch_attrs.rs::non_error_ax_values_reach_the_converters_without_becoming_absent`
- `batch_attrs.rs::success_borrows_slots_and_releases_the_array_exactly_once`
- `batch_attrs.rs::partial_decode_fallback_releases_the_array_without_retaining_earlier_slots`
- `batch_attrs.rs::whole_call_errors_release_any_returned_object`
- `batch_attrs.rs::unsupported_whole_calls_disable_batching_and_replay_even_after_expiry`
- `batch_attrs.rs::expired_transient_or_decode_failures_stop_without_replay`
- `batch_attrs.rs::failures_with_budget_remaining_replay_singles`
- `batch_attrs.rs::disabled_batching_uses_singles_for_the_rest_of_the_walk`
- `content_attrs.rs::empty_or_whitespace_values_use_the_placeholder_without_trimming_it`
- `content_attrs.rs::non_empty_string_values_win_over_placeholders_without_trimming`
- `content_attrs.rs::numeric_and_boolean_values_show_placeholders_but_keep_typed_state`
- `content_attrs.rs::empty_and_whitespace_only_placeholders_are_preserved_exactly`
- `content_attrs.rs::absent_values_use_placeholders_and_absent_placeholders_stay_absent`
- `content_attrs.rs::a_non_empty_value_does_not_request_the_single_read_placeholder`
- `content_attrs.rs::an_expired_batch_failure_records_timeout_and_refuses_single_replay`
- `content_attrs.rs::unsupported_batching_changes_only_the_current_walks_flag`
- `bindings.rs::borrowed_string_converters_preserve_empty_and_surrounding_whitespace`
- `bindings.rs::borrowed_string_converter_rejects_numbers_booleans_and_non_error_ax_values`
- `tree.rs::a_timed_out_content_read_emits_an_unaddressable_role_only_node`

Acceptance commands were run from the corresponding rust/ directory. All commands below exited 0 on the final source:

| Command | Tail | Exit |
| --- | --- | --- |
| `cargo fmt --check` | no output | 0 |
| `cargo clippy -p platform-macos --all-targets -- -D warnings` | `Finished dev profile [unoptimized + debuginfo] target(s) in 0.18s` | 0 |
| `cargo test -p platform-macos --lib` | `test result: ok. 676 passed; 0 failed; 7 ignored; 0 measured; 0 filtered out; finished in 2.50s` | 0 |
| new release build below | `Finished release profile [optimized] target(s) in 25.02s` | 0 |
| unchanged base release build below | `Finished release profile [optimized] target(s) in 58.38s` | 0 |
| `git diff --check` | no output | 0 |

New release command:
```sh
CARGO_BUILD_RUSTC_WRAPPER= RUSTC_WRAPPER= CARGO_PROFILE_RELEASE_BUILD_OVERRIDE_STRIP=none CARGO_TARGET_DIR=/Users/jun/Developer/goat-cua-driver-perf/rust/target-direct cargo build --locked -p cua-driver --release
```

Base created with the explicit acceptance exception:
```sh
git -C /Users/jun/Developer/goat-cua-driver worktree add --detach /Users/jun/Developer/goat-cua-driver-perf-base 9eeb4d05
```

Base release command:
```sh
CARGO_BUILD_RUSTC_WRAPPER= RUSTC_WRAPPER= CARGO_PROFILE_RELEASE_BUILD_OVERRIDE_STRIP=none CARGO_TARGET_DIR=/Users/jun/Developer/goat-cua-driver-perf-base/rust/target-direct cargo build --locked -p cua-driver --release
```

Binaries (build only; no explicit app observations run):

- `/Users/jun/Developer/goat-cua-driver-perf/rust/target-direct/release/cua-driver`
  SHA-256: `e3fed765ad05481e0d40ac8e08ee4d9f6a0e285578a963ebef244522aadacfc6`
- `/Users/jun/Developer/goat-cua-driver-perf-base/rust/target-direct/release/cua-driver`
  SHA-256: `e8d3ebf5463dd165a8f4c579f19404e9ec411cc0204d1794679902b391b8bc79`

Both builds emitted the existing cua-driver-sdk linker warning about duplicate @loader_path rpath. They exited 0.

One intermediate full lib run exited 101: 675 passed, 1 failed, 7 ignored. The unchanged `browser::platform::tests::existing_discovery_requires_one_endpoint_but_reproof_keeps_exact_approval` fixture failed at browser/platform.rs:1978: observed ports [64657, 64658, 64659, 64668, 64669], expected [64657, 64658, 64659]. The next unmodified full run passed. No fixture changes, test skips, or timeout changes were made. This is a disclosed intermittent fixture failure; it was not reproduced on the base.

Logs outside the checkout:

- `/Users/jun/Developer/goat-cua-driver-perf-tests.log`
- `/Users/jun/Developer/goat-cua-driver-perf-tests-failed.log`
- `/Users/jun/Developer/goat-cua-driver-perf-clippy.log`
- `/Users/jun/Developer/goat-cua-driver-perf-build.log`
- `/Users/jun/Developer/goat-cua-driver-perf-base-build.log`

Spec deviations: no behavioral deviations. Decoder/ownership/policy and content conversion live in separate private ax modules, with copy_attrs_batch re-exported by bindings.rs, to keep the existing FFI file focused. The undecodable AX-error test injects extraction failure at the pure array decoder boundary because valid local AXValue objects always extract; no malformed native object is fabricated.

Search/reuse evidence: searched copy_string_attr, copy_stringish_attr, coerce_stringish_value, copy_attrs_batch, string_from_cf, batch_failure, WalkBudget, and placeholder. Reused existing CF conversions and budget semantics; added no dependencies. Checked Apple SDK AXUIElement.h / AXValue.h / AXError.h for the FFI signature, options width, and constants.

NOT RUN: live old/new app parity matrix, read latency/node measurements, first-launch/warm Chrome, menus, Finder modes, Calculator, System Settings, and KakaoTalk. GUI admission belongs to the coordinator. Unsupported-app behavior has unit coverage only.
NOT RUN: independent post-implementation review, hosted CI, push, PR, merge, upstream submission. This leaf lane has no authority for them.
NOT RUN: 7 pre-existing ignored tests (left ignored as provided by the repository).

Both checkouts are clean. The detached base checkout and both build artifacts remain available for the coordinator. No stash, other source checkout changes, goals, orchestration, child agents, push, or PR were used.
