# wp5 — driver: batched node reads (rev 2, folds audit r1; adopts 001 #3)

Repo goat-si/cua-driver, worktree /Users/jun/Developer/goat-cua-driver-perf, branch perf/macos-ax-batched-reads from
origin/main 9eeb4d05 (contains #23 and #19). Version stays 0.37.0-goat.3 (untagged; decision tag-scope); extend its
CHANGELOG entry. Paths under rust/crates/.

## Scope change from rev 1
Deadline-clamped messaging timeouts (rev 1 part A) are DROPPED to backlog B8: a shortened timeout stays on the retained
AX object and would govern later actions (snapshot.rs:61 retains it, click.rs:1590 acts on it), one clamp per node does
not bound later reads, and timeout failures could yield "complete" trees (audit r1 #1-#3). Timeouts stay at the
existing fixed 2.0 s (tree.rs:50).

## Change: batch the per-node content attributes after the existing gates
- Keep `AXRole` as today's single read FIRST and keep every role-first gate unchanged: web-content exclusion
  (tree.rs:503), AXScrollArea/AXGroup collapse (reads only role + children), AXManualAccessibility enablement order.
- For nodes that pass those gates, read [AXTitle, AXValue, AXPlaceholderValue, AXDescription, AXIdentifier, AXHelp] with
  ONE AXUIElementCopyMultipleAttributeValues(options 0). Placeholder is still used only when the value is empty/blank.
- NEW bindings.rs `copy_attrs_batch(element, names) -> BatchRead` with a pure decoder:
  - `BatchRead::Slots(Vec<Slot>)` where Slot = Value(retained CFType) | Absent (CFNull, or AX-error AXValue with
    kAXErrorNoValue / kAXErrorAttributeUnsupported / kAXErrorFailure... only "no data" codes);
  - `BatchRead::Fallback` when the call fails as a whole (any error incl. AttributeUnsupported/NotImplemented/
    CannotComplete), returns a non-array or wrong length, OR any slot carries a communication-class error
    (kAXErrorCannotComplete, kAXErrorNotImplemented, kAXErrorAPIDisabled, kAXErrorInvalidUIElement). Fallback = exactly
    today's single reads for that node, so failure handling and honesty are unchanged.
  - Non-error AXValue slots (CGPoint/CGSize/etc.) are passed to the shared converter, which treats them as today's single
    read does (no stringish acceptance beyond current behavior).
- Refactor copy_string_attr / copy_stringish_attr bodies into `string_from_cf` / `stringish_from_cf` used by both paths
  (identical trimming, typed value_state for CFNumber/CFBoolean).
- Unchanged: action names, AXEnabled, AXSelected, settable probe, frame, control state, children, dense-row reads.

## Tests (pure, titled by behavior)
1. decoder: CFString/CFNumber/CFBoolean values kept; CFNull and no-data AX errors -> Absent; a CannotComplete slot ->
   Fallback; wrong length / non-array -> Fallback; retained slot values balance (retain-count check like snapshot.rs:107).
2. shared converters: string_from_cf and stringish_from_cf give the same results as before for strings with surrounding
   whitespace, empty strings, numbers, booleans, and a non-error AXValue.
3. placeholder rule: empty or whitespace value + placeholder -> placeholder; non-empty value wins.

## Acceptance
fmt; clippy -p platform-macos --all-targets -D warnings; cargo test -p platform-macos --lib; release build (env in 010).
Live, read-only, only while GOAT computer-use admission is active: for each window compare main build (9eeb4d05) vs new
with tree_format "both": identical tree_markdown AND identical elements[] (role, label, value, value_state, enabled,
selected, frame) — any difference is a blocker. Windows: Calculator; Finder Downloads and Finder column view (default
budget and max_elements 2000/timeout_ms 20000); System Settings; a Chrome window (first read after launch where possible
and a warm read); a menu read with query (expanded menus) and with full_output true; KakaoTalk chat + list when logged in.
Record per-read ms and nodes visited for default-budget reads (expect equal or more nodes within the same budget).
Independent sol review PASS. PR to goat-si/cua-driver with green CI; merge per tag-scope decision. Upstream follow-up per
GOAT.md:20 stays NEEDS_HUMAN.


## Rev 3 (folds audit r2; supersedes the decoder bullets above where they differ)
- Absence allowlist (exhaustive): CFNull, AX-error AXValue with kAXErrorNoValue, kAXErrorAttributeUnsupported -> Absent.
  Every other error code (incl. kAXErrorFailure, kAXErrorIllegalArgument, kAXErrorCannotComplete, kAXErrorNotImplemented,
  kAXErrorAPIDisabled, kAXErrorInvalidUIElement, unknown codes) and any failure to extract the error code -> Fallback.
- Failure-path cost bound, decided by a pure policy fn `batch_failure_action(kind, budget_expired, batching_disabled)`:
  - whole call returns kAXErrorAttributeUnsupported / kAXErrorNotImplemented / kAXErrorIllegalArgument (the app does not
    support batching): set a per-walk `batching_disabled` flag (walk-local, passed with the budget), replay singles for
    this node; later nodes use singles directly (at most one wasted batch per walk);
  - any other whole-call error or Fallback slot: if `budget.expired()`, call `budget.stop_for_timeout()` (walk reports
    truncated honestly) and keep only the role for this node, no replay; otherwise replay singles (worst case one batch
    timeout plus today's singles, once per affected node).
- Ownership: decoder borrows the CFArray's elements (no per-slot retain); converters take borrowed refs; the CFArray is
  released once on every path, including partial-decode fallback. Test retain balance on success and on a Fallback found
  after earlier slots decoded.
- Parity cases added to tests: numeric/boolean AXValue (no string_value) + non-empty placeholder -> placeholder shown,
  value_state stays the typed value; raw empty and whitespace-only placeholders preserved exactly as today's helpers do.
- Tests for policy: unsupported -> disable + replay; expired -> stop_for_timeout, no replay; not expired -> replay;
  decoder: Failure, IllegalArgument, unknown code, undecodable error value -> Fallback.
- Live acceptance adds a failure-path note: if no app on this Mac rejects batching, record that the unsupported path is
  covered only by unit tests.

