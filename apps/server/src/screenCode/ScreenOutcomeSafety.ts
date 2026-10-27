import type {
  ActionRetryClass,
  ScreenEffectReceipt,
  ScreenMethod,
  ScreenRunError,
  ScreenRunResult,
  UnappliedInputDiagnostic,
} from "@goat/contracts";
import { classifyActionOutcome, outcomeFields } from "@goat/shared/actionOutcomeSafety";

/**
 * Screen code's share of the result contract (#110): each receipt and error carries the
 * possibleCommit and retryClass that preview and computer use report, from the same classifier.
 */

const READ_METHODS: ReadonlySet<ScreenMethod> = new Set([
  "list_apps",
  "list_windows",
  "get_window_state",
  "get_accessibility_tree",
  "verify_state",
  "screenshot",
  "list_tabs",
  "observe",
  "wait_for",
]);

/** Anything not known to only read may change the target, so it is a write. */
export const isScreenWrite = (method: ScreenMethod): boolean => !READ_METHODS.has(method);

type RefusalCategory = "transient" | "reobserve" | "fix_input" | "terminal";

const REFUSAL_CATEGORY: Partial<Record<ScreenRunError["code"], RefusalCategory>> = {
  unavailable: "transient",
  pending_limit: "transient",
  resource_exhausted: "transient",
  live_children_limit: "transient",
  deadline: "transient",
  downstream_failure: "transient",
  stale_reference: "reobserve",
  stale_target: "reobserve",
  target_missing: "reobserve",
  target_ambiguous: "reobserve",
  context_reset: "reobserve",
  not_run: "reobserve",
  invalid_argument: "fix_input",
  unsupported: "fix_input",
  source_limit: "fix_input",
  wall_limit: "fix_input",
  call_limit: "fix_input",
  output_limit: "fix_input",
  text_limit: "fix_input",
  tree_limit: "fix_input",
  image_limit: "fix_input",
};

const RETRY: Record<RefusalCategory, ActionRetryClass> = {
  transient: "same_key",
  reobserve: "new_key",
  fix_input: "fix_input",
  terminal: "never",
};

/** One call's outcome fields from its receipt; code names the refusal when it was refused. */
export function screenReceiptOutcome(
  receipt: Pick<ScreenEffectReceipt, "method" | "category" | "dispatched">,
  options?: {
    readonly code?: ScreenRunError["code"] | undefined;
    readonly unappliedInput?: UnappliedInputDiagnostic | undefined;
  },
) {
  const effect = isScreenWrite(receipt.method) ? "write" : "read";
  const unappliedInput = options?.unappliedInput;
  switch (receipt.category) {
    case "confirmed":
      return outcomeFields(classifyActionOutcome({ effect, status: "completed" }));
    case "suspected_noop":
      return outcomeFields(classifyActionOutcome({ effect, status: "unapplied", unappliedInput }));
    case "partial":
      return outcomeFields(
        classifyActionOutcome({ effect, status: "partial", dispatched: true, unappliedInput }),
      );
    case "unverifiable":
    case "unknown_outcome":
      return outcomeFields(
        classifyActionOutcome({ effect, status: "indeterminate", dispatched: receipt.dispatched }),
      );
    case "refused":
      return outcomeFields(
        classifyActionOutcome({
          effect,
          status: "refused",
          dispatched: receipt.dispatched,
          refusalCategory:
            (options?.code === undefined ? undefined : REFUSAL_CATEGORY[options.code]) ??
            (options?.code === undefined ? "reobserve" : "terminal"),
          unappliedInput,
        }),
      );
  }
}

/**
 * An error's fields. A call-level error names its method; a cell-level one does not, so any
 * started effect counts as a possible commit there, as does any receipt that may have committed.
 */
export function screenErrorOutcome(
  error: ScreenRunError,
  method?: ScreenMethod,
): { readonly possibleCommit: boolean; readonly retryClass: ActionRetryClass } {
  const started =
    error.code === "unknown_outcome" ||
    (error.effectStarted && (method === undefined || isScreenWrite(method)));
  const possibleCommit =
    started ||
    error.possibleCommit === true ||
    (error.receipts ?? []).some((receipt) => receipt.possibleCommit === true);
  if (possibleCommit) return { possibleCommit, retryClass: "never" };
  return { possibleCommit, retryClass: RETRY[REFUSAL_CATEGORY[error.code] ?? "terminal"] };
}

const annotateReceipt = (receipt: ScreenEffectReceipt): ScreenEffectReceipt => {
  const derived = screenReceiptOutcome(receipt, { unappliedInput: receipt.unappliedInput });
  return {
    ...receipt,
    ...derived,
    // A refusal's class came from its code where it was recorded; the receipt no longer has it.
    ...(receipt.category === "refused" && receipt.retryClass !== undefined
      ? { retryClass: receipt.retryClass }
      : {}),
  };
};

/** The final error the agent reads, with every receipt and the error itself classified. */
export function annotateScreenRunError(error: ScreenRunError): ScreenRunError {
  const receipts = error.receipts?.map(annotateReceipt);
  const annotated = { ...error, ...(receipts === undefined ? {} : { receipts }) };
  return { ...annotated, ...screenErrorOutcome(annotated) };
}

/** The final result the agent reads, with every journal receipt classified. */
export function annotateScreenRunResult(result: ScreenRunResult): ScreenRunResult {
  const journal = result.journal.map((entry) => ({
    ...entry,
    receipt: annotateReceipt(entry.receipt),
  }));
  const error =
    result.error !== undefined && "code" in result.error
      ? annotateScreenRunError(result.error)
      : result.error;
  return { ...result, journal, ...(error === undefined ? {} : { error }) };
}
