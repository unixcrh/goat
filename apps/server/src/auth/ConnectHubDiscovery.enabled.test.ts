/// <reference lib="dom" />
// @effect-diagnostics-next-line nodeBuiltinImport:off -- real DPoP signatures across client and server boundaries.
import * as NodeCrypto from "node:crypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { vi } from "vite-plus/test";
import {
  EnvironmentHttpApi,
  EnvironmentId,
  WS_METHODS,
  type ServerConfig,
  type HubNodesSnapshot,
} from "@goat/contracts";
import {
  computeDpopAccessTokenHash,
  computeDpopJwkThumbprint,
  type DpopPublicJwk,
} from "@goat/shared/dpop";
import * as Crypto from "effect/Crypto";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { FetchHttpClient, HttpRouter, HttpServerResponse } from "effect/http";
import * as Etag from "effect/http/Etag";
import * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as Remote from "../../../../packages/client-runtime/src/authorization/service.ts";
import * as Tokens from "../../../../packages/client-runtime/src/authorization/tokenStore.ts";
import * as Capabilities from "../../../../packages/client-runtime/src/platform/capabilities.ts";
import * as Relay from "../../../../packages/client-runtime/src/relay/managedRelay.ts";
import * as RpcHttp from "../../../../packages/client-runtime/src/rpc/http.ts";
import type { RpcSession } from "../../../../packages/client-runtime/src/rpc/session.ts";
import type { WsRpcProtocolClient } from "../../../../packages/client-runtime/src/rpc/protocol.ts";
import {
  BearerConnectionProfile,
  type ConnectionCatalogEntry,
  type ConnectionRegistration,
  type HubProxyConnectionProfile,
} from "../../../../packages/client-runtime/src/connection/catalog.ts";
import {
  AVAILABLE_CONNECTION_STATE,
  BearerConnectionTarget,
  RelayConnectionTarget,
  type PreparedConnection,
  type SupervisorConnectionState,
} from "../../../../packages/client-runtime/src/connection/model.ts";
import { ConnectionProfileStore } from "../../../../packages/client-runtime/src/connection/profileStore.ts";
import { ConnectionCredentialStore } from "../../../../packages/client-runtime/src/connection/credentialStore.ts";
import { EnvironmentRegistry } from "../../../../packages/client-runtime/src/connection/registry.ts";
import { EnvironmentSupervisor } from "../../../../packages/client-runtime/src/connection/supervisor.ts";
import { watchConnectedHubProxyDiscovery } from "../../../../packages/client-runtime/src/connection/hubProxyDiscovery.ts";
import * as HubAuth from "../../../../packages/client-runtime/src/connection/hubProxyAuthSource.ts";
import { requestHubProxyJson } from "../../../../packages/client-runtime/src/connection/hubProxyHttp.ts";
import * as Runtime from "./ConnectHubRuntime.testkit.ts";
import * as AuthHttp from "./http.ts";
import * as Secrets from "./ServerSecretStore.ts";
import * as Environment from "../environment/ServerEnvironment.ts";
import * as ProxyHttp from "../hubProxy/http.ts";
import { HubProxyNodes } from "../hubProxy/HubProxyNodes.ts";
import { HubProxySessions } from "../hubProxy/HubProxySessions.ts";
import {
  startNode,
  makeNodes,
  makeSessions,
  makeSsh,
  makeSecrets,
  sshNode,
} from "../hubProxy/testFixtures.ts";

vi.mock("@goat/shared/goatConnect", async (original) => ({
  ...(await original<typeof import("@goat/shared/goatConnect")>()),
  isGoatConnectEnabled: () => true,
}));
class Api extends HttpApi.make("environment").add(EnvironmentHttpApi.groups.auth) {}

it.effect.each(["managed", "learned-direct"] as const)(
  "enabled %s DPoP discovery registers a node after same-account sign-out/sign-in and reaches a protected 200",
  (mode) =>
    Effect.gen(function* () {
      const watch = yield* Runtime.watcher;
      const runtime = yield* Runtime.open({ fs: watch.fs });
      yield* runtime.settings.start;
      yield* Effect.gen(function* () {
        const environmentId = yield* (yield* Environment.ServerEnvironmentIdentity)
          .getEnvironmentId;
        const descriptor = {
          environmentId,
          label: "Hub",
          platform: { os: "linux" as const, arch: "x64" },
          serverVersion: "test",
          capabilities: { hubProxy: true },
        };
        const node = yield* startNode();
        const nodes = yield* makeNodes();
        const proxySessions = yield* makeSessions(
          nodes.service,
          makeSsh(node.baseUrl).service,
          makeSecrets().service,
        );
        const routes = Layer.mergeAll(
          HttpApiBuilder.layer(Api).pipe(
            Layer.provide(AuthHttp.layer),
            Layer.provide(AuthHttp.layerAuthenticatedAuth),
          ),
          ProxyHttp.layer,
          HttpRouter.add(
            "GET",
            "/.well-known/goat/environment",
            Effect.succeed(HttpServerResponse.jsonUnsafe(descriptor)),
          ),
        ).pipe(
          Layer.provideMerge(Layer.succeed(HubProxyNodes, nodes.service)),
          Layer.provideMerge(Layer.succeed(HubProxySessions, proxySessions)),
          Layer.provideMerge(Layer.succeedContext(runtime.context)),
          Layer.provideMerge(
            HttpPlatform.layer.pipe(
              Layer.provideMerge(Etag.layerWeak),
              Layer.provideMerge(NodeServices.layer),
            ),
          ),
          Layer.provideMerge(FetchHttpClient.layer),
        );
        const web = yield* Effect.acquireRelease(
          Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: true })),
          (web) => Effect.promise(() => web.dispose()),
        );
        const requestContext = yield* Effect.context<Crypto.Crypto | Secrets.ServerSecretStore>();
        const requests: Array<{ url: string; status: number }> = [];
        const fetchFn: typeof fetch = async (url, init) => {
          const response = await web.handler(new Request(url, init), requestContext);
          requests.push({ url: String(url), status: response.status });
          return response;
        };
        const { privateKey, publicKey } = NodeCrypto.generateKeyPairSync("ec", {
          namedCurve: "P-256",
        });
        const jwk = publicKey.export({ format: "jwk" }) as DpopPublicJwk;
        const thumbprint = computeDpopJwkThumbprint(jwk);
        let proofId = 0;
        const signer = Relay.ManagedRelayDpopSigner.of({
          thumbprint: Effect.succeed(thumbprint),
          createProof: (input) =>
            DateTime.now.pipe(
              Effect.map((now) => {
                const encode = (value: unknown) =>
                  Buffer.from(JSON.stringify(value)).toString("base64url");
                const data = `${encode({ typ: "dpop+jwt", alg: "ES256", jwk })}.${encode({ htm: input.method, htu: input.url, ...(input.accessToken === undefined ? {} : { ath: computeDpopAccessTokenHash(input.accessToken) }), iat: Math.floor(now.epochMilliseconds / 1000), jti: `proof-${++proofId}` })}`;
                return `${data}.${NodeCrypto.sign("sha256", Buffer.from(data), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
              }),
            ),
        });
        const identity = yield* Ref.make<Option.Option<Capabilities.CloudSessionIdentity>>(
          Option.some({ accountId: "same-account" }),
        );
        const tokens = new Map<EnvironmentId, Tokens.RemoteDpopAccessToken>();
        let mints = 0;
        const clientLayer = Layer.mergeAll(
          RpcHttp.layerRemoteHttpClient(fetchFn),
          Layer.succeed(Relay.ManagedRelayDpopSigner, signer),
          Layer.succeed(Capabilities.CloudSession, {
            identity: Ref.get(identity),
            clerkToken: Effect.succeed("clerk"),
          }),
          Layer.succeed(Capabilities.RelayDeviceIdentity, {
            deviceId: Effect.succeedSome("phone"),
          }),
          Layer.succeed(Capabilities.ClientPresentation, { metadata: { deviceType: "mobile" } }),
          Layer.succeed(Tokens.RemoteDpopAccessTokenStore, {
            get: (id) => Effect.sync(() => Option.fromUndefinedOr(tokens.get(id))),
            put: (token) =>
              Effect.sync(() => {
                tokens.set(token.environmentId, token);
              }),
            remove: (id) =>
              Effect.sync(() => {
                tokens.delete(id);
              }),
          }),
          Layer.mock(Relay.ManagedRelayClient)({
            connectEnvironment: () =>
              runtime.auth.createCloudConnectPairingLink({ proofKeyThumbprint: thumbprint }).pipe(
                Effect.map((grant) => {
                  mints++;
                  return {
                    environmentId,
                    endpoint: {
                      httpBaseUrl: "https://hub.test",
                      wsBaseUrl: "wss://hub.test",
                      providerKind: "cloudflare_tunnel" as const,
                    },
                    credential: grant.credential,
                    expiresAt: DateTime.formatIso(grant.expiresAt),
                  };
                }),
                Effect.orDie,
              ),
          }),
        );
        yield* Effect.gen(function* () {
          const remote = yield* Remote.RemoteEnvironmentAuthorization;
          const direct =
            mode === "learned-direct" ? { httpBaseUrl: "https://direct.test" } : undefined;
          const current = () =>
            remote.authorizeDpopHttp({
              expectedEnvironmentId: environmentId,
              ...(direct === undefined ? {} : { directEndpoint: direct }),
            });
          const read = Effect.gen(function* () {
            const auth = yield* current();
            return yield* requestHubProxyJson(
              { httpBaseUrl: auth.httpBaseUrl, authorization: auth.httpAuthorization, signer },
              "node-1",
              "/api/orchestration/shell",
              (value) => Effect.succeed(value),
            );
          });
          expect(yield* read.pipe(Effect.result)).toMatchObject({
            _tag: "Failure",
            failure: { reason: "permission" },
          });
          yield* runtime.settings.updateSettings({
            hub: { enabled: true, connectDevicesHubProxy: true },
          });
          expect(yield* read.pipe(Effect.result)).toMatchObject({
            _tag: "Failure",
            failure: { reason: "permission" },
          });
          expect(mints).toBe(1);
          yield* Ref.set(identity, Option.none());
          yield* Ref.set(identity, Option.some({ accountId: "same-account" }));
          const authorized = yield* current();
          expect(mints).toBe(2);
          const target =
            mode === "managed"
              ? new RelayConnectionTarget({ environmentId, label: "Hub" })
              : new BearerConnectionTarget({
                  environmentId,
                  label: "Hub",
                  connectionId: "learned-hub",
                });
          const profile = new BearerConnectionProfile({
            environmentId,
            label: "Hub",
            connectionId: "learned-hub",
            httpBaseUrl: "https://direct.test",
            wsBaseUrl: "wss://direct.test",
            authorization: "t3-connect",
            learned: true,
          });
          const config = { environment: descriptor } as ServerConfig;
          const snapshot: HubNodesSnapshot = {
            hubEnvironmentId: environmentId,
            nodes: [
              {
                nodeId: sshNode.nodeId,
                environmentId: sshNode.environmentId,
                label: sshNode.label,
                kind: "ssh",
                status: "online",
                lastSeenAt: null,
                addedBy: null,
                routes: [
                  {
                    routeId: "ssh:alias",
                    source: "registered",
                    target: {
                      kind: "ssh",
                      alias: "alias",
                      hostname: "actual.host",
                      username: "remote-user",
                      port: 2201,
                    },
                    status: "online",
                    checkedAt: null,
                    lastSeenAt: null,
                    lastError: null,
                  },
                ],
              },
            ],
            notices: [],
          };
          const session: RpcSession = {
            client: {
              [WS_METHODS.hubNodesSubscribe]: () =>
                Stream.concat(Stream.make(snapshot), Stream.never),
            } as unknown as WsRpcProtocolClient,
            initialConfig: Effect.succeed(config),
            subscribeServerConfig: () => Stream.never,
            ready: Effect.void,
            probe: Effect.void,
            closed: Effect.never,
          };
          const supervisor = EnvironmentSupervisor.of({
            target,
            session: yield* SubscriptionRef.make(Option.some(session)),
            state: yield* SubscriptionRef.make<SupervisorConnectionState>({
              ...AVAILABLE_CONNECTION_STATE,
              phase: "connected",
            }),
            prepared: yield* SubscriptionRef.make<Option.Option<PreparedConnection>>(
              Option.some({ ...authorized, target, socketUrl: "wss://hub.test/ws" }),
            ),
            connect: Effect.void,
            disconnect: Effect.void,
            retryNow: Effect.void,
          });
          const registered = yield* Deferred.make<HubProxyConnectionProfile>();
          const entries = yield* SubscriptionRef.make<
            ReadonlyMap<EnvironmentId, ConnectionCatalogEntry>
          >(
            new Map([
              [
                environmentId,
                {
                  target,
                  profile: mode === "managed" ? Option.none() : Option.some(profile),
                  enabled: true,
                },
              ],
            ]),
          );
          const registry = EnvironmentRegistry.of({
            entries,
            state: () =>
              Effect.succeed({ ...AVAILABLE_CONNECTION_STATE, phase: "connected" as const }),
            register: (registration: ConnectionRegistration) =>
              registration._tag === "HubProxyConnectionRegistration"
                ? Deferred.succeed(registered, registration.profile).pipe(Effect.as(true))
                : Effect.succeed(false),
            removeRoute: () => Effect.void,
            followStream: (
              _id: EnvironmentId,
              stream: Stream.Stream<unknown, unknown, EnvironmentSupervisor>,
            ) => stream.pipe(Stream.provideService(EnvironmentSupervisor, supervisor)),
          } as unknown as EnvironmentRegistry["Service"]);
          yield* watchConnectedHubProxyDiscovery.pipe(
            Effect.provideService(EnvironmentRegistry, registry),
            Effect.forkScoped,
          );
          const discovered = yield* Deferred.await(registered);
          expect(discovered.hubConnectionId).toBe(mode === "managed" ? "relay" : "learned-hub");
          const source = yield* HubAuth.make.pipe(
            Effect.provideService(ConnectionProfileStore, {
              get: () => Effect.succeedSome(profile),
              put: () => Effect.void,
              remove: () => Effect.void,
            }),
            Effect.provideService(ConnectionCredentialStore, {
              get: () => Effect.die("Node credentials must not be read"),
              put: () => Effect.void,
              remove: () => Effect.void,
            }),
          );
          const auth = yield* source.resolve(discovered);
          expect(
            yield* requestHubProxyJson(
              auth,
              discovered.nodeId,
              "/api/orchestration/shell",
              (value) => Effect.succeed(value),
            ),
          ).toMatchObject({ projects: [], threads: [] });
          expect(
            requests
              .filter(({ url }) => url.endsWith("/api/orchestration/shell"))
              .map(({ status }) => status),
          ).toEqual([403, 403, 200]);
        }).pipe(
          Effect.provide(Remote.layer.pipe(Layer.provide(clientLayer))),
          Effect.provide(clientLayer),
        );
      }).pipe(Effect.provide(Environment.layerIdentity), Effect.provideContext(runtime.context));
    }).pipe(Effect.scoped, Effect.provide(Runtime.storage)),
);
