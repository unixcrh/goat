import * as Context from "effect/Context";
import * as PlatformError from "effect/PlatformError";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { AuthHubProxyScope, AuthStandardClientScopes } from "@goat/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as Scope from "effect/Scope";
import * as Exit from "effect/Exit";
import * as TestClock from "effect/testing/TestClock";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Environment from "../environment/ServerEnvironment.ts";
import * as Config from "../config.ts";
import * as Sqlite from "../persistence/Sqlite.ts";
import * as Settings from "../serverSettings.ts";
import * as Auth from "./EnvironmentAuth.ts";
import * as Access from "./HubConnectAccess.ts";
import * as Grants from "./PairingGrantStore.ts";
import * as Secrets from "./ServerSecretStore.ts";
import * as Sessions from "./SessionStore.ts";

const services = Layer.mergeAll(Auth.layer, Settings.layer).pipe(
  Layer.provide(Secrets.layer),
  Layer.provide(Environment.layerIdentity),
);
const storage = Sqlite.layerMemory.pipe(
  Layer.provideMerge(Config.layerTest(process.cwd(), { prefix: "goat-connect-restart-test-" })),
  Layer.provideMerge(NodeServices.layer),
);
const layer = Layer.mergeAll(Auth.layer, Settings.layer).pipe(
  Layer.provideMerge(Sqlite.layerMemory),
  Layer.provide(Secrets.layer),
  Layer.provide(Environment.layerIdentity),
  Layer.provideMerge(Config.layerTest(process.cwd(), { prefix: "goat-connect-hub-test-" })),
  Layer.provideMerge(NodeServices.layer),
);
const request = (token: string) =>
  HttpServerRequest.fromWeb(
    new Request("http://hub.test/api/auth/session", {
      headers: { authorization: `Bearer ${token}` },
    }),
  );
const metadata = { deviceType: "mobile" as const };
const setup = Effect.gen(function* () {
  const settings = yield* Settings.ServerSettingsService;
  yield* settings.start;
  return {
    settings,
    auth: yield* Auth.EnvironmentAuth,
    access: yield* Access.HubConnectAccess,
    sessions: yield* Sessions.SessionStore,
    grants: yield* Grants.PairingGrantStore,
  };
});
const issuePrivileged = Effect.gen(function* () {
  const access = yield* Access.HubConnectAccess;
  const sessions = yield* Sessions.SessionStore;
  return yield* access.withPolicy((state) =>
    sessions.issue({
      subject: "cloud-connect",
      scopes: [...AuthStandardClientScopes, AuthHubProxyScope],
      connectAccessGeneration: state.generation,
    }),
  );
});

it.effect("adds hub access only to new Connect grants under effective standing consent", () =>
  Effect.gen(function* () {
    const { settings, auth } = yield* setup;
    for (const [enabled, consent, allowed] of [
      [false, true, false],
      [true, false, false],
      [true, true, true],
    ] as const) {
      yield* settings.updateSettings({ hub: { enabled, connectDevicesHubProxy: consent } });
      const grant = yield* auth.createCloudConnectPairingLink({ proofKeyThumbprint: "device-key" });
      const exchanged = yield* auth.exchangeBootstrapCredentialForAccessToken(
        grant.credential,
        undefined,
        metadata,
        { proofKeyThumbprint: "device-key" },
      );
      const sessions = yield* Sessions.SessionStore;
      const verified = yield* sessions.verify(exchanged.access_token);
      expect(verified.scopes).toEqual(
        allowed ? [...AuthStandardClientScopes, AuthHubProxyScope] : AuthStandardClientScopes,
      );
      expect(verified.connectAccessGeneration !== undefined).toBe(allowed);
    }
  }).pipe(Effect.provide(layer)),
);

it.effect(
  "withdrawal rejects grants before narrowing and old tokens and tickets after re-enable",
  () =>
    Effect.gen(function* () {
      const { settings, auth, access, grants } = yield* setup;
      yield* settings.updateSettings({ hub: { enabled: true, connectDevicesHubProxy: true } });
      const session = yield* issuePrivileged;
      const ticket = yield* auth.issueWebSocketTicket(session, { use: "rpc" });
      const stamp = (yield* access.current).generation;
      const grant = yield* grants.issueOneTimeToken({
        subject: "cloud-connect",
        scopes: [...AuthStandardClientScopes, AuthHubProxyScope],
        connectAccessGeneration: stamp,
      });
      const standard = yield* auth.issueSession({ subject: "cloud-connect" });
      const paired = yield* auth.issueSession({ subject: "paired", scopes: [AuthHubProxyScope] });
      yield* auth.authenticateHttpRequest(request(session.token));
      yield* settings.updateSettings({ hub: { connectDevicesHubProxy: false } });
      yield* settings.updateSettings({ hub: { connectDevicesHubProxy: true } });
      expect(
        yield* auth.authenticateHttpRequest(request(session.token)).pipe(Effect.result),
      ).toMatchObject({ _tag: "Failure" });
      const upgrade = HttpServerRequest.fromWeb(
        new Request(`http://hub.test/ws?wsTicket=${encodeURIComponent(ticket.ticket)}`),
      );
      expect(
        yield* auth.authenticateWebSocketUpgrade(upgrade, "rpc").pipe(Effect.result),
      ).toMatchObject({ _tag: "Failure" });
      expect(
        yield* auth
          .exchangeBootstrapCredentialForAccessToken(
            grant.credential,
            ["orchestration:read"],
            metadata,
          )
          .pipe(Effect.result),
      ).toMatchObject({ _tag: "Failure" });
      expect((yield* auth.authenticateHttpRequest(request(standard.token))).subject).toBe(
        "cloud-connect",
      );
      expect((yield* auth.authenticateHttpRequest(request(paired.token))).subject).toBe("paired");
      const fresh = yield* issuePrivileged;
      yield* auth.authenticateHttpRequest(request(fresh.token));
    }).pipe(Effect.provide(layer)),
);

it.effect("hub disable preserves consent and invalidates unstamped legacy privileges", () =>
  Effect.gen(function* () {
    const { settings, sessions, auth } = yield* setup;
    yield* settings.updateSettings({ hub: { enabled: true, connectDevicesHubProxy: true } });
    const legacy = yield* sessions.issue({ subject: "cloud-connect", scopes: [AuthHubProxyScope] });
    expect(
      yield* auth.authenticateHttpRequest(request(legacy.token)).pipe(Effect.result),
    ).toMatchObject({ _tag: "Failure" });
    const privileged = yield* issuePrivileged;
    yield* settings.updateSettings({ hub: { enabled: false } });
    expect((yield* settings.getSettings).hub.connectDevicesHubProxy).toBe(true);
    yield* settings.updateSettings({ hub: { enabled: true } });
    expect(
      yield* auth.authenticateHttpRequest(request(privileged.token)).pipe(Effect.result),
    ).toMatchObject({ _tag: "Failure" });
  }).pipe(Effect.provide(layer)),
);

it.effect(
  "a failed generation write fences admission, blocks enable, and recovers without a settings edit",
  () =>
    Effect.gen(function* () {
      const { settings, access, auth } = yield* setup;
      const sql = yield* SqlClient.SqlClient;
      const fs = yield* FileSystem.FileSystem;
      const config = yield* Config.ServerConfig;
      yield* settings.updateSettings({ hub: { enabled: true, connectDevicesHubProxy: true } });
      const session = yield* issuePrivileged;
      const verified = yield* (yield* Sessions.SessionStore).verify(session.token);
      const stopped = yield* Deferred.make<void>();
      yield* access
        .awaitDenial(verified)
        .pipe(
          Effect.andThen(Deferred.succeed(stopped, undefined)),
          Effect.forkScoped({ startImmediately: true }),
        );
      yield* sql`CREATE TRIGGER fail_connect_bump BEFORE UPDATE ON hub_connect_access BEGIN SELECT RAISE(FAIL, 'injected write failure'); END`;
      expect(
        yield* settings
          .updateSettings({ hub: { connectDevicesHubProxy: false } })
          .pipe(Effect.result),
      ).toMatchObject({ _tag: "Failure", failure: { _tag: "ServerSettingsError" } });
      yield* Deferred.await(stopped);
      expect(yield* access.current).toMatchObject({ allowed: false, fenced: true });
      expect(yield* fs.exists(`${config.stateDir}/connect-hub-access.fence`)).toBe(true);
      expect(
        yield* auth.authenticateHttpRequest(request(session.token)).pipe(Effect.result),
      ).toMatchObject({ _tag: "Failure" });
      expect(
        yield* settings
          .updateSettings({ hub: { connectDevicesHubProxy: true } })
          .pipe(Effect.result),
      ).toMatchObject({ _tag: "Failure" });
      yield* sql`DROP TRIGGER fail_connect_bump`;
      yield* TestClock.adjust("1 second");
      yield* SubscriptionRef.changes(access.state).pipe(
        Stream.filter((value) => !value.fenced),
        Stream.runHead,
      );
      expect((yield* access.current).fenced).toBe(false);
      expect(yield* fs.exists(`${config.stateDir}/connect-hub-access.fence`)).toBe(false);
      yield* settings.updateSettings({ hub: { connectDevicesHubProxy: true } });
      expect(
        yield* auth.authenticateHttpRequest(request(session.token)).pipe(Effect.result),
      ).toMatchObject({ _tag: "Failure" });
    }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.effect("mint and exchange cannot overtake an in-flight policy commit", () =>
  Effect.gen(function* () {
    const { access, auth } = yield* setup;
    const entered = yield* Deferred.make<void>();
    const release = yield* Deferred.make<void>();
    const commit = yield* access
      .commitPolicy(
        true,
        Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))),
      )
      .pipe(Effect.forkScoped);
    yield* Deferred.await(entered);
    const mint = yield* auth
      .createCloudConnectPairingLink({ proofKeyThumbprint: "device-key" })
      .pipe(Effect.forkScoped);
    yield* Deferred.succeed(release, undefined);
    yield* Fiber.join(commit);
    const grant = yield* Fiber.join(mint);
    const token = yield* auth.exchangeBootstrapCredentialForAccessToken(
      grant.credential,
      undefined,
      metadata,
      { proofKeyThumbprint: "device-key" },
    );
    expect(token.scope.split(" ")).toContain(AuthHubProxyScope);
  }).pipe(Effect.scoped, Effect.provide(layer)),
);

it.effect("generic issuance cannot bypass coordinated Connect hub authorization", () =>
  Effect.gen(function* () {
    const { auth } = yield* setup;
    const input = { subject: "cloud-connect", scopes: [AuthHubProxyScope] };
    expect(yield* auth.createPairingLink(input).pipe(Effect.result)).toMatchObject({
      _tag: "Failure",
    });
    expect(yield* auth.issueSession(input).pipe(Effect.result)).toMatchObject({ _tag: "Failure" });
  }).pipe(Effect.provide(layer)),
);

const openServer = Effect.fn("test.openConnectServer")(function* (fs?: FileSystem.FileSystem) {
  const scope = yield* Scope.make();
  const context = yield* Layer.buildWithScope(Layer.fresh(services), scope).pipe((build) =>
    fs === undefined ? build : build.pipe(Effect.provideService(FileSystem.FileSystem, fs)),
  );
  return {
    scope,
    settings: Context.get(context, Settings.ServerSettingsService),
    access: Context.get(context, Access.HubConnectAccess),
    auth: Context.get(context, Auth.EnvironmentAuth),
    sessions: Context.get(context, Sessions.SessionStore),
  };
});

it.effect(
  "a persistent fence rejects old credentials after scope cancellation and restart with disk true",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const first = yield* openServer();
      yield* first.settings.start;
      yield* first.settings.updateSettings({
        hub: { enabled: true, connectDevicesHubProxy: true },
      });
      const old = yield* first.sessions.issue({
        subject: "cloud-connect",
        scopes: [AuthHubProxyScope],
        connectAccessGeneration: (yield* first.access.current).generation,
      });
      yield* sql`CREATE TRIGGER fail_connect_bump BEFORE UPDATE ON hub_connect_access BEGIN SELECT RAISE(FAIL, 'injected write failure'); END`;
      yield* first.settings
        .updateSettings({ hub: { connectDevicesHubProxy: false } })
        .pipe(Effect.result);
      yield* Scope.close(first.scope, Exit.void);
      const second = yield* openServer();
      expect(yield* second.access.current).toMatchObject({ allowed: false, fenced: true });
      expect(
        yield* second.auth.authenticateHttpRequest(request(old.token)).pipe(Effect.result),
      ).toMatchObject({ _tag: "Failure" });
      const startup = yield* second.settings.start.pipe(Effect.forkScoped);
      yield* sql`DROP TRIGGER fail_connect_bump`;
      yield* TestClock.adjust("1 second");
      yield* Fiber.join(startup);
      expect(yield* second.access.current).toMatchObject({ allowed: true, fenced: false });
      expect(
        yield* second.auth.authenticateHttpRequest(request(old.token)).pipe(Effect.result),
      ).toMatchObject({ _tag: "Failure" });
      yield* Scope.close(second.scope, Exit.void);
    }).pipe(Effect.scoped, Effect.provide(storage)),
);

it.effect("a failed marker write still commits the independent SQLite withdrawal", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const faulty = {
      ...fs,
      writeFileString: (
        file: string,
        ...args: Parameters<typeof fs.writeFileString> extends [string, ...infer Rest]
          ? Rest
          : never
      ) =>
        file.endsWith("connect-hub-access.fence.tmp")
          ? Effect.fail(
              PlatformError.systemError({
                _tag: "PermissionDenied",
                module: "FileSystem",
                method: "writeFileString",
                pathOrDescriptor: file,
              }),
            )
          : fs.writeFileString(file, ...args),
    };
    const server = yield* openServer(faulty);
    yield* server.settings.start;
    yield* server.settings.updateSettings({ hub: { enabled: true, connectDevicesHubProxy: true } });
    const before = yield* server.access.current;
    yield* server.settings.updateSettings({ hub: { connectDevicesHubProxy: false } });
    expect((yield* server.access.current).generation).toBeGreaterThan(before.generation);
    expect(yield* server.access.current).toMatchObject({ allowed: false, fenced: false });
    yield* Scope.close(server.scope, Exit.void);
  }).pipe(Effect.scoped, Effect.provide(storage)),
);

it.effect("marker removal failure and double write failure keep live denial until recovery", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const sql = yield* SqlClient.SqlClient;
    let markerFails = false;
    let removalFails = false;
    const failure = (file: string) =>
      PlatformError.systemError({
        _tag: "PermissionDenied",
        module: "FileSystem",
        method: "writeFileString",
        pathOrDescriptor: file,
      });
    const faulty = {
      ...fs,
      writeFileString: (
        file: string,
        ...args: Parameters<typeof fs.writeFileString> extends [string, ...infer Rest]
          ? Rest
          : never
      ) =>
        markerFails && file.endsWith("connect-hub-access.fence.tmp")
          ? Effect.fail(failure(file))
          : fs.writeFileString(file, ...args),
      remove: (file: string, options?: Parameters<typeof fs.remove>[1]) =>
        removalFails && file.endsWith("connect-hub-access.fence")
          ? Effect.fail(failure(file))
          : fs.remove(file, options),
    };
    const server = yield* openServer(faulty);
    yield* server.settings.start;
    for (const doubleFailure of [false, true]) {
      yield* server.settings.updateSettings({
        hub: { enabled: true, connectDevicesHubProxy: true },
      });
      const token = yield* server.sessions.issue({
        subject: "cloud-connect",
        scopes: ["hub:proxy"],
        connectAccessGeneration: (yield* server.access.current).generation,
      });
      const credential = yield* server.sessions.verify(token.token);
      const stopped = yield* Deferred.make<void>();
      yield* server.access
        .awaitDenial(credential)
        .pipe(
          Effect.andThen(Deferred.succeed(stopped, undefined)),
          Effect.forkScoped({ startImmediately: true }),
        );
      markerFails = doubleFailure;
      removalFails = !doubleFailure;
      if (doubleFailure)
        yield* sql`CREATE TRIGGER fail_connect_bump BEFORE UPDATE ON hub_connect_access BEGIN SELECT RAISE(FAIL, 'injected write failure'); END`;
      expect(
        yield* server.settings
          .updateSettings({ hub: { connectDevicesHubProxy: false } })
          .pipe(Effect.result),
      ).toMatchObject({ _tag: "Failure" });
      yield* Deferred.await(stopped);
      expect(yield* server.access.current).toMatchObject({ allowed: false, fenced: true });
      expect(
        yield* server.auth.authenticateHttpRequest(request(token.token)).pipe(Effect.result),
      ).toMatchObject({ _tag: "Failure" });
      markerFails = false;
      removalFails = false;
      if (doubleFailure) yield* sql`DROP TRIGGER fail_connect_bump`;
      yield* TestClock.adjust("1 second");
      yield* SubscriptionRef.changes(server.access.state).pipe(
        Stream.filter((value) => !value.fenced),
        Stream.runHead,
      );
      yield* server.settings.updateSettings({ hub: { connectDevicesHubProxy: true } });
      expect(
        yield* server.auth.authenticateHttpRequest(request(token.token)).pipe(Effect.result),
      ).toMatchObject({ _tag: "Failure" });
    }
    yield* Scope.close(server.scope, Exit.void);
  }).pipe(Effect.scoped, Effect.provide(storage)),
);

it.effect(
  "a stamped keyless Connect bootstrap carries its generation through browser exchange",
  () =>
    Effect.gen(function* () {
      const { settings, auth, sessions, grants, access } = yield* setup;
      yield* settings.updateSettings({ hub: { enabled: true, connectDevicesHubProxy: true } });
      const generation = (yield* access.current).generation;
      const grant = yield* grants.issueOneTimeToken({
        subject: "cloud-connect",
        scopes: ["hub:proxy"],
        connectAccessGeneration: generation,
      });
      const browser = yield* auth.createBrowserSession(grant.credential, { deviceType: "mobile" });
      expect((yield* sessions.verify(browser.sessionToken)).connectAccessGeneration).toBe(
        generation,
      );
      yield* settings.updateSettings({ hub: { connectDevicesHubProxy: false } });
      expect(
        yield* auth.authenticateHttpRequest(request(browser.sessionToken)).pipe(Effect.result),
      ).toMatchObject({ _tag: "Failure" });
    }).pipe(Effect.provide(layer)),
);

it.effect("Connect hub media tickets remain bearer capabilities but cannot open RPC sockets", () =>
  Effect.gen(function* () {
    const { settings, auth, sessions } = yield* setup;
    yield* settings.updateSettings({ hub: { enabled: true, connectDevicesHubProxy: true } });
    const grant = yield* auth.createCloudConnectPairingLink({ proofKeyThumbprint: "device-key" });
    const token = yield* auth.exchangeBootstrapCredentialForAccessToken(
      grant.credential,
      undefined,
      { deviceType: "mobile" },
      { proofKeyThumbprint: "device-key" },
    );
    const verified = yield* sessions.verify(token.access_token);
    const ticket = yield* auth.issueWebSocketTicket(verified);
    const request = HttpServerRequest.fromWeb(
      new Request(`http://hub.test/ws?wsTicket=${encodeURIComponent(ticket.ticket)}`),
    );
    expect(
      yield* auth.authenticateWebSocketUpgrade(request, "rpc").pipe(Effect.result),
    ).toMatchObject({ _tag: "Failure", failure: { _tag: "ServerAuthInvalidCredentialError" } });
    expect((yield* auth.authenticateWebSocketUpgrade(request, "media")).sessionId).toBe(
      verified.sessionId,
    );
  }).pipe(Effect.provide(layer)),
);
