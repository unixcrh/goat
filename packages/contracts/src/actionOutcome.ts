import * as Schema from "effect/Schema";

/**
 * How a caller may retry an action that did not end with a confirmed result (#110).
 * - never: observe the target first; input may have landed or a gate blocked it.
 * - fix_input: change the selector, value or delivery before trying again.
 * - same_key: send the identical request again; nothing reached the target.
 * - new_key: observe again and issue a new request against the fresh state.
 */
export const ActionRetryClass = Schema.Literals(["never", "fix_input", "same_key", "new_key"]);
export type ActionRetryClass = typeof ActionRetryClass.Type;

/** A value the target did not take, as far as the executor can tell without echoing secrets. */
export const UnappliedInputDiagnostic = Schema.Struct({
  field: Schema.String.check(Schema.isMaxLength(200)),
  requested: Schema.String.check(Schema.isMaxLength(4096)),
  applied: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(4096))),
  step: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(200))),
  siteMessage: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(1024))),
});
export type UnappliedInputDiagnostic = typeof UnappliedInputDiagnostic.Type;

/**
 * The outcome fields preview, computer use and screen code results share. possibleCommit is true
 * whenever input may have reached the target, so a caller observes before sending it again.
 */
export const ActionOutcomeFields = {
  possibleCommit: Schema.optionalKey(Schema.Boolean),
  retryClass: Schema.optionalKey(ActionRetryClass),
  unappliedInput: Schema.optionalKey(UnappliedInputDiagnostic),
};
