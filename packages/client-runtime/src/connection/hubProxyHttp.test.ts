import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { hubProxyNodePath } from "@goat/contracts";
import { ManagedRelayDpopSigner } from "../relay/managedRelay.ts";
import { layerRemoteHttpClient } from "../rpc/http.ts";
import { requestHubProxyJson } from "./hubProxyHttp.ts";

it.effect.each(["/.well-known/goat/environment", "/snapshot"])(
  "proxy JSON %s retains the hub prefix initially and after rejected-token renewal",
  (route) =>
    Effect.gen(function* () {
      const calls: Array<{ url: string; authorization: string | null; proof: string | null }> = [];
      const proofs: Array<{ method: string; url: string; accessToken?: string }> = [];
      const renewals: Array<string | undefined> = [];
      const signer = ManagedRelayDpopSigner.of({
        thumbprint: Effect.succeed("key"),
        createProof: (input) =>
          Effect.sync(() => {
            proofs.push(input);
            return `proof-${proofs.length}`;
          }),
      });
      const current = (rejectedAccessToken?: string) =>
        Effect.sync(() => {
          renewals.push(rejectedAccessToken);
          return {
            httpBaseUrl:
              rejectedAccessToken === undefined
                ? "https://hub.test/base/"
                : "https://fresh.test/deployed/",
            authorization: {
              _tag: "Dpop" as const,
              accessToken: rejectedAccessToken === undefined ? "old" : "fresh",
              expiresAtEpochMs: 3600000,
            },
            signer,
          };
        });
      const fetchFn: typeof fetch = async (url, init) => {
        const headers = new Headers(init?.headers);
        calls.push({
          url: String(url),
          authorization: headers.get("authorization"),
          proof: headers.get("dpop"),
        });
        return calls.length === 1
          ? new Response(null, { status: 401 })
          : Response.json({ protected: true });
      };
      const result = yield* requestHubProxyJson(
        { ...(yield* current()), current },
        "node/one",
        route,
        (value) => Effect.succeed(value),
      ).pipe(Effect.provide(layerRemoteHttpClient(fetchFn)));
      const suffix = `${hubProxyNodePath("node/one")}${route}`;
      expect(calls).toEqual([
        { url: `https://hub.test/base${suffix}`, authorization: "DPoP old", proof: "proof-1" },
        {
          url: `https://fresh.test/deployed${suffix}`,
          authorization: "DPoP fresh",
          proof: "proof-2",
        },
      ]);
      expect(proofs).toEqual([
        { method: "GET", url: calls[0]?.url, accessToken: "old" },
        { method: "GET", url: calls[1]?.url, accessToken: "fresh" },
      ]);
      expect(renewals).toEqual([undefined, undefined, "old"]);
      expect(result).toEqual({ protected: true });
    }),
);

it.effect.each([null, { _tag: "Bearer" as const, token: "paired" }])(
  "proxy JSON preserves a paired/cookie hub prefix with %j",
  (authorization) =>
    Effect.gen(function* () {
      const calls: Array<{
        url: string;
        credentials?: RequestCredentials;
        authorization: string | null;
      }> = [];
      const fetchFn: typeof fetch = async (url, init) => {
        calls.push({
          url: String(url),
          ...(init?.credentials === undefined ? {} : { credentials: init.credentials }),
          authorization: new Headers(init?.headers).get("authorization"),
        });
        return Response.json({ ok: true });
      };
      yield* requestHubProxyJson(
        { httpBaseUrl: "https://hub.test/base/", authorization },
        "node",
        "/snapshot",
        (value) => Effect.succeed(value),
      ).pipe(Effect.provide(layerRemoteHttpClient(fetchFn)));
      expect(calls).toEqual([
        {
          url: "https://hub.test/base/hub/nodes/node/snapshot",
          authorization: authorization === null ? null : "Bearer paired",
          ...(authorization === null ? { credentials: "include" } : {}),
        },
      ]);
    }),
);
