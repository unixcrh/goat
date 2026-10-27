import type { ProviderInstanceMutation, ServerSettingsPatch } from "@goat/contracts";
import * as Effect from "effect/Effect";
import * as Settings from "../serverSettings.ts";
import * as Routes from "../provider/CodexRouteService.ts";
import type { AuthenticatedSession } from "./EnvironmentAuth.ts";
import * as Permit from "./settingsSessionPermit.ts";

export const make = Effect.fn("SettingsWrite.make")(function* (session: AuthenticatedSession) {
  const settings = yield* Settings.ServerSettingsService;
  const routes = yield* Routes.CodexRouteService;
  const permit = yield* Permit.make(session);
  return Effect.fn("SettingsWrite.update")(
    (input: {
      readonly patch: ServerSettingsPatch;
      readonly providerInstanceMutation?: ProviderInstanceMutation;
    }) =>
      input.providerInstanceMutation === undefined
        ? settings.updateSettings(input.patch, permit(input.patch))
        : routes.mutateProviderInstance(
            { mutation: input.providerInstanceMutation, patch: input.patch },
            { kind: "client", sessionId: session.sessionId },
            undefined,
            permit(input.patch, input.providerInstanceMutation),
          ),
  );
});
