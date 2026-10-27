import {
  ORCHESTRATION_PROTOCOL_QUERY_PARAM,
  ORCHESTRATION_PROTOCOL_VERSION,
  servesOrchestrationProtocol,
} from "@goat/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import {
  HttpRouter,
  HttpServerRequest,
  HttpServerRespondable,
  HttpServerResponse,
} from "effect/http";
import * as Auth from "./EnvironmentAuth.ts";
import { failEnvironmentAuthInvalid, failEnvironmentInternal } from "./http.ts";
import * as Lifetime from "./SessionSocketLifetime.ts";

export const layer = <E, R>(
  serve: (
    session: Auth.AuthenticatedSession,
    request: HttpServerRequest.HttpServerRequest,
  ) => Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
) =>
  HttpRouter.add(
    "GET",
    "/ws",
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const url = HttpServerRequest.toURL(request);
      if (
        Option.isNone(url) ||
        !servesOrchestrationProtocol(url.value.searchParams.get(ORCHESTRATION_PROTOCOL_QUERY_PARAM))
      )
        return HttpServerResponse.jsonUnsafe(
          {
            code: "orchestration_protocol_incompatible",
            message: `Update this client to one that supports orchestration protocol ${ORCHESTRATION_PROTOCOL_VERSION}.`,
            orchestrationProtocolVersion: ORCHESTRATION_PROTOCOL_VERSION,
          },
          { status: 426 },
        );
      const auth = yield* Auth.EnvironmentAuth;
      const session = yield* auth.authenticateWebSocketUpgrade(request, "rpc").pipe(
        Effect.catchIf(Auth.isServerAuthCredentialError, (error) =>
          failEnvironmentAuthInvalid(
            Auth.serverAuthCredentialReason(error),
            Auth.serverAuthDpopFailureReason(error),
          ),
        ),
        Effect.catchIf(Auth.isServerAuthInternalError, (error) =>
          failEnvironmentInternal("internal_error", error),
        ),
      );
      return yield* Lifetime.run(
        session,
        Effect.suspend(() => serve(session, request)),
      ).pipe(
        Effect.catchTags({
          SessionCredentialVerificationError: (error) =>
            failEnvironmentInternal("internal_error", error),
        }),
      );
    }).pipe(
      Effect.catchTags({
        EnvironmentAuthInvalidError: HttpServerRespondable.toResponse,
        EnvironmentInternalError: HttpServerRespondable.toResponse,
      }),
    ),
  );
