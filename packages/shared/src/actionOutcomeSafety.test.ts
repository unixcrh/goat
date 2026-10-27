import { describe, expect, it } from "@effect/vitest";

import {
  classifyActionOutcome,
  classifyBrowserActionOutcome,
  classifyComputerUseActionOutcome,
  classifyDriverRpcError,
  classifyDriverToolOutcome,
  isSafeToAutoRetry,
  outcomeFields,
} from "./actionOutcomeSafety.ts";

describe("actionOutcomeSafety", () => {
  it("keeps possibleCommit false across all read outcomes and allows auto-retry only on transient read failures", () => {
    const completed = classifyActionOutcome({ effect: "read", status: "completed" });
    expect(completed).toEqual({
      possibleCommit: false,
      retryClass: "never",
      writeStatus: "not_applicable",
      code: "read_completed",
    });
    expect(isSafeToAutoRetry(completed)).toBe(false);

    const timedOut = classifyBrowserActionOutcome({
      operation: "snapshot",
      status: "failed",
      errorTag: "PreviewAutomationTimeoutError",
    });
    expect(timedOut).toEqual({
      possibleCommit: false,
      retryClass: "same_key",
      writeStatus: "not_applicable",
      code: "read_timed_out",
    });
    expect(isSafeToAutoRetry(timedOut)).toBe(true);

    const invalidSelector = classifyBrowserActionOutcome({
      operation: "waitFor",
      status: "failed",
      errorTag: "PreviewAutomationInvalidSelectorError",
    });
    expect(invalidSelector).toEqual({
      possibleCommit: false,
      retryClass: "fix_input",
      writeStatus: "not_applicable",
      code: "read_failed_pre_dispatch",
    });
    expect(isSafeToAutoRetry(invalidSelector)).toBe(false);
  });

  it("marks confirmed writes as committed with retryClass never", () => {
    const cuConfirmed = classifyComputerUseActionOutcome({
      outcome: "confirmed",
      dispatch: "verified",
      delivery: "background",
    });
    expect(cuConfirmed).toEqual({
      possibleCommit: true,
      retryClass: "never",
      writeStatus: "committed",
      code: "write_committed",
    });
    expect(isSafeToAutoRetry(cuConfirmed)).toBe(false);

    const browserConfirmed = classifyBrowserActionOutcome({
      operation: "click",
      status: "completed",
    });
    expect(browserConfirmed).toEqual({
      possibleCommit: true,
      retryClass: "never",
      writeStatus: "committed",
      code: "write_committed",
    });
  });

  it("classifies suspected_noop and unapplied field values as rejected_before_commit with fix_input", () => {
    const noop = classifyComputerUseActionOutcome(
      {
        outcome: "suspected_noop",
        dispatch: "verified",
        delivery: "background",
      },
      {
        unappliedInput: {
          field: "  quantity  ",
          requested: "5",
          applied: "1",
          step: " fillOrder ",
          siteMessage: " Maximum allowed is 1 ",
        },
      },
    );
    expect(noop).toEqual({
      possibleCommit: false,
      retryClass: "fix_input",
      writeStatus: "rejected_before_commit",
      code: "write_unapplied",
      unappliedInput: {
        field: "quantity",
        requested: "5",
        applied: "1",
        step: "fillOrder",
        siteMessage: "Maximum allowed is 1",
      },
    });
    expect(isSafeToAutoRetry(noop)).toBe(false);

    const browserUnapplied = classifyBrowserActionOutcome({
      operation: "select",
      status: "completed",
      unappliedInput: {
        field: "country",
        requested: "KR",
        applied: "US",
      },
    });
    expect(browserUnapplied.possibleCommit).toBe(false);
    expect(browserUnapplied.retryClass).toBe("fix_input");
    expect(browserUnapplied.writeStatus).toBe("rejected_before_commit");
    expect(browserUnapplied.code).toBe("write_unapplied");
  });

  it("routes pre-dispatch refusals to transient, reobserve, fix_input, or terminal retry classes with possibleCommit false", () => {
    const busy = classifyComputerUseActionOutcome({
      outcome: "refused",
      reason: "busy",
      message: "Another call is running.",
    });
    expect(busy).toEqual({
      possibleCommit: false,
      retryClass: "same_key",
      writeStatus: "not_started",
      code: "write_refused_transient",
    });
    expect(isSafeToAutoRetry(busy)).toBe(true);

    const stale = classifyComputerUseActionOutcome({
      outcome: "refused",
      reason: "staleElement",
      message: "Element token expired.",
    });
    expect(stale).toEqual({
      possibleCommit: false,
      retryClass: "new_key",
      writeStatus: "not_started",
      code: "write_refused_reobserve",
    });
    expect(isSafeToAutoRetry(stale)).toBe(false);

    const bgUnavailable = classifyComputerUseActionOutcome({
      outcome: "refused",
      reason: "backgroundUnavailable",
      message: "Requires foreground delivery.",
    });
    expect(bgUnavailable).toEqual({
      possibleCommit: false,
      retryClass: "fix_input",
      writeStatus: "rejected_before_commit",
      code: "write_refused_fix_input",
    });

    const locked = classifyComputerUseActionOutcome({
      outcome: "refused",
      reason: "screenLocked",
      message: "Host screen is locked.",
    });
    expect(locked).toEqual({
      possibleCommit: false,
      retryClass: "never",
      writeStatus: "not_started",
      code: "write_refused_terminal",
    });
  });

  it("fails closed with possibleCommit true and retryClass never when a write times out, partially applies, or is cut after dispatch", () => {
    const partial = classifyComputerUseActionOutcome({
      outcome: "partial",
      dispatch: "dispatched_unknown",
      delivery: "background",
    });
    expect(partial).toEqual({
      possibleCommit: true,
      retryClass: "never",
      writeStatus: "may_have_applied",
      code: "write_partial",
    });

    const deadlineExceeded = classifyComputerUseActionOutcome({
      outcome: "unverifiable",
      dispatch: "dispatched_unknown",
      delivery: "background",
      detail: "Action exceeded its 15000ms deadline.",
    });
    expect(deadlineExceeded).toEqual({
      possibleCommit: true,
      retryClass: "never",
      writeStatus: "may_have_applied",
      code: "write_timed_out",
    });

    const postGateCut = classifyBrowserActionOutcome({
      operation: "type",
      status: "failed",
      errorTag: "PreviewAutomationControlInterruptedError",
      controlReason: "privateMode",
      dispatched: true,
    });
    expect(postGateCut).toEqual({
      possibleCommit: true,
      retryClass: "never",
      writeStatus: "may_have_applied",
      code: "write_indeterminate",
    });

    const preGateCut = classifyBrowserActionOutcome({
      operation: "type",
      status: "failed",
      errorTag: "PreviewAutomationControlInterruptedError",
      controlReason: "dialogPending",
      dispatched: false,
    });
    expect(preGateCut).toEqual({
      possibleCommit: false,
      retryClass: "fix_input",
      writeStatus: "rejected_before_commit",
      code: "write_refused_fix_input",
    });
  });
});

describe("driver tool replies map onto the shared outcome contract", () => {
  const write = (structured: unknown, isError = false) =>
    outcomeFields(classifyDriverToolOutcome({ readOnly: false, isError, structured }));

  it("confirmed input committed and is never replayed", () => {
    expect(write({ effect: "confirmed" })).toEqual({ possibleCommit: true, retryClass: "never" });
  });

  it("pre-dispatch refusals never committed and name how to retry", () => {
    expect(write({ code: "stale_element_token" }, true)).toEqual({
      possibleCommit: false,
      retryClass: "new_key",
    });
    expect(write({ effect: "refused", code: "invalid_arguments" }, true)).toEqual({
      possibleCommit: false,
      retryClass: "fix_input",
    });
    expect(write({ status: "refused", refusal: { code: "permission_denied" } }, true)).toEqual({
      possibleCommit: false,
      retryClass: "never",
    });
  });

  it("unverifiable input and errors after dispatch may have committed", () => {
    expect(write({ effect: "unverifiable" })).toEqual({
      possibleCommit: true,
      retryClass: "never",
    });
    expect(write({ code: "tool_invocation_failed" }, true)).toEqual({
      possibleCommit: true,
      retryClass: "never",
    });
    // An error code that can follow mouse-down is not a refusal without the driver's word.
    expect(write({ code: "foreground_unavailable" }, true)).toEqual({
      possibleCommit: true,
      retryClass: "never",
    });
  });

  it("partial input may have committed and keeps the unapplied field", () => {
    const outcome = write({
      effect: "partial",
      unappliedInput: { field: "value", requested: "abc", applied: "ab" },
    });
    expect(outcome).toEqual({
      possibleCommit: true,
      retryClass: "never",
      unappliedInput: { field: "value", requested: "abc", applied: "ab" },
    });
  });

  it("cua-driver #36 timeouts, cancellations and unknown effects may have committed", () => {
    const timeout = classifyDriverToolOutcome({
      readOnly: false,
      isError: true,
      structured: {
        code: "tool_call_timeout",
        effect: "unknown",
        tool: "click",
        deadline_secs: 110,
      },
    });
    expect(timeout).toMatchObject({
      possibleCommit: true,
      retryClass: "never",
      code: "write_timed_out",
    });
    for (const code of ["tool_call_cancelled", "tool_call_abandoned"])
      expect(write({ code, effect: "unknown", tool: "type_text" }, true)).toEqual({
        possibleCommit: true,
        retryClass: "never",
      });
    expect(write({ effect: "unknown" })).toEqual({ possibleCommit: true, retryClass: "never" });
    // The cancellation code wins even over an effect that would otherwise mean nothing was sent.
    expect(write({ code: "tool_call_cancelled", effect: "refused" }, true)).toEqual({
      possibleCommit: true,
      retryClass: "never",
    });
    // A read that timed out changed nothing and may be sent again as is.
    expect(
      outcomeFields(
        classifyDriverToolOutcome({
          readOnly: true,
          isError: true,
          structured: { code: "tool_call_timeout", effect: "unknown" },
        }),
      ),
    ).toEqual({ possibleCommit: false, retryClass: "same_key" });
  });

  it("noop answers did not commit and ask for different input", () => {
    for (const effect of ["suspected_noop", "no_drop", "not_applied"])
      expect(write({ effect })).toEqual({ possibleCommit: false, retryClass: "fix_input" });
  });

  it("JSON-RPC errors commit unless the server rejected the request before running it", () => {
    expect(outcomeFields(classifyDriverRpcError({ readOnly: false, code: -32800 }))).toEqual({
      possibleCommit: true,
      retryClass: "never",
    });
    expect(outcomeFields(classifyDriverRpcError({ readOnly: false, code: -32603 }))).toEqual({
      possibleCommit: true,
      retryClass: "never",
    });
    expect(outcomeFields(classifyDriverRpcError({ readOnly: false, code: -32602 }))).toEqual({
      possibleCommit: false,
      retryClass: "fix_input",
    });
  });
});
