import * as Effect from "effect/Effect";
import { HttpServerResponse } from "effect/http";
import type { AuthenticatedSession } from "./EnvironmentAuth.ts";
import * as HubConnectAccess from "./HubConnectAccess.ts";
import * as SessionStore from "./SessionStore.ts";

export const run = Effect.fn("SessionSocketLifetime.run")(function* <E, R>(
  session: AuthenticatedSession,
  socket: Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
) {
  const sessions = yield* SessionStore.SessionStore;
  const access = yield* HubConnectAccess.HubConnectAccess;
  if (!HubConnectAccess.admits(session, yield* access.current)) return HttpServerResponse.empty();
  return yield* Effect.acquireUseRelease(
    sessions.markConnected(session.sessionId),
    () =>
      Effect.raceFirst(
        socket,
        Effect.raceFirst(
          Effect.scoped(access.subscribeDenial(session).pipe(Effect.flatMap((stop) => stop))),
          sessions.awaitInvalidation(session.sessionId),
        ).pipe(Effect.as(HttpServerResponse.empty())),
      ),
    () => sessions.markDisconnected(session.sessionId),
  );
});
