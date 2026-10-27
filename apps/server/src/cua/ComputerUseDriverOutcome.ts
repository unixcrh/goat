/**
 * What an input tool's reply from the macOS driver means to the agent. The driver forwards
 * AXUIElementPerformAction errors as plain tool failures, yet kAXErrorCannotComplete "does not
 * necessarily mean that the function has failed" (Apple, AXUIElementPerformAction): a Finder
 * AXOpen landed and still answered -25205. An agent that reads a plain failure retries and acts
 * twice, so an input error the driver raised after input may have left is marked unverifiable,
 * as Linux's action results already are (packages/shared/src/computerUseActions.ts).
 *
 * Every input tool's structured reply also carries the shared outcome fields (#110):
 * possibleCommit and retryClass from @goat/shared/actionOutcomeSafety, the classifier preview and
 * screen code use too.
 *
 * @module ComputerUseDriverOutcome
 */
// Driver lines are forwarded as written; only an input tool's result fields are read.
// @effect-diagnostics preferSchemaOverJson:off
import type { ActionRetryClass, ComputerUseRefusalDetail } from "@goat/contracts";
import {
  classifyDriverRpcError,
  classifyDriverToolOutcome,
  outcomeFields,
} from "@goat/shared/actionOutcomeSafety";
import { PRE_DISPATCH_CODES } from "@goat/shared/computerUseActions";

import { READ_ONLY_TOOLS } from "./ComputerUseLeaseMessages.ts";

export { driverExitReason } from "./ComputerUseDriverExit.ts";

const UNVERIFIED_INPUT_NOTE =
  "GOAT: this input was already sent when the driver reported the error, so it may have acted. Do not resend it unchanged; observe the window before retrying.";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A driver answer's fields with GOAT's classification; a possibleCommit the driver set stays. */
const stamp = (
  fields: Record<string, unknown>,
  outcome: ReturnType<typeof outcomeFields>,
): Record<string, unknown> => ({
  ...fields,
  ...outcome,
  possibleCommit: outcome.possibleCommit || fields.possibleCommit === true,
});

/**
 * The driver's reply to an input tool, with the shared outcome fields, and with effect
 * "unverifiable" added when an error may have acted. A success with no structuredContent gets the
 * fields as a text block instead: Codex shows the model a non-null structuredContent in place of
 * every content block (ComputerUseDriverReply.ts), so adding one would hide the driver's text.
 */
export function markUnverified(tool: string | undefined, line: string): string {
  if (tool === undefined || READ_ONLY_TOOLS.has(tool)) return line;
  let message: unknown;
  try {
    message = JSON.parse(line);
  } catch {
    return line;
  }
  if (!isRecord(message)) return line;
  if (isRecord(message.error)) {
    const data = message.error.data;
    if (data !== undefined && !isRecord(data)) return line;
    const outcome = outcomeFields(
      classifyDriverRpcError({ readOnly: false, code: message.error.code }),
    );
    return JSON.stringify({
      ...message,
      error: { ...message.error, data: stamp(data ?? {}, outcome) },
    });
  }
  if (!isRecord(message.result)) return line;
  const result = message.result;
  const isError = result.isError === true;
  const structured = isRecord(result.structuredContent) ? result.structuredContent : undefined;
  const outcome = outcomeFields(
    classifyDriverToolOutcome({ readOnly: false, isError, structured }),
  );
  const content = Array.isArray(result.content) ? result.content : [];
  if (structured === undefined && !isError)
    return JSON.stringify({
      ...message,
      result: {
        ...result,
        content: [...content, { type: "text", text: `GOAT outcome: ${JSON.stringify(outcome)}` }],
      },
    });
  const fields = structured ?? {};
  const code = fields.code;
  const unverified =
    isError &&
    fields.effect === undefined &&
    fields.status !== "refused" &&
    !(typeof code === "string" && PRE_DISPATCH_CODES.has(code));
  if (!unverified)
    return JSON.stringify({
      ...message,
      result: { ...result, structuredContent: stamp(fields, outcome) },
    });
  return JSON.stringify({
    ...message,
    result: {
      ...result,
      content: [...content, { type: "text", text: UNVERIFIED_INPUT_NOTE }],
      structuredContent: stamp({ ...fields, effect: "unverifiable" }, outcome),
    },
  });
}

/**
 * How an agent may retry a call GOAT refused before it reached the driver. Nothing was sent, so
 * possibleCommit is false; the class follows what the refusal asks the agent to do next.
 */
export function refusalOutcomeFields(detail: ComputerUseRefusalDetail): {
  readonly possibleCommit: false;
  readonly retryClass: ActionRetryClass;
} {
  return { possibleCommit: false, retryClass: REFUSAL_RETRY[detail] ?? "never" };
}

const REFUSAL_RETRY: Partial<Record<ComputerUseRefusalDetail, ActionRetryClass>> = {
  target_busy: "new_key",
  app_busy: "new_key",
  invalid_target: "new_key",
  wrong_display: "new_key",
  app_not_approved: "new_key",
  capture_hide_unconfirmed: "same_key",
  foreground_not_approved: "fix_input",
  desktop_capture_off: "fix_input",
  screen_shared: "fix_input",
  token_first: "fix_input",
  pointer_locked: "fix_input",
};
