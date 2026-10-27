import { ServerSettingsError } from "@goat/contracts";
import { resolveSymlinkTarget } from "@goat/shared/symlink";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";

export const start = Effect.fn("ServerSettingsWatcher.start")(function* (
  settingsPath: string,
  revalidate: Effect.Effect<void, ServerSettingsError>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs
    .makeDirectory(path.dirname(settingsPath), { recursive: true })
    .pipe(
      Effect.mapError(
        (cause) => new ServerSettingsError({ settingsPath, operation: "prepare-directory", cause }),
      ),
    );
  const fileReady = yield* Deferred.make<void, ServerSettingsError>();
  const linkReady = yield* Deferred.make<void, ServerSettingsError>();
  const targetReady = yield* Deferred.make<void, ServerSettingsError>();
  const watch = (file: string, ready: Deferred.Deferred<void, ServerSettingsError>) => {
    const directory = path.dirname(file);
    return fs
      .watch(directory, {
        onReady: () => {
          Deferred.doneUnsafe(ready, Effect.void);
        },
      })
      .pipe(
        Stream.filter(
          (event) =>
            event.path === path.basename(file) ||
            event.path === file ||
            path.resolve(directory, event.path) === path.resolve(file),
        ),
      );
  };
  const linkTarget = resolveSymlinkTarget(settingsPath).pipe(
    Effect.map((target) =>
      target === path.resolve(settingsPath) ? Option.none<string>() : Option.some(target),
    ),
    Effect.flatMap((target) =>
      Option.isSome(target)
        ? fs.makeDirectory(path.dirname(target.value), { recursive: true }).pipe(Effect.as(target))
        : Effect.succeed(target),
    ),
    Effect.orElseSucceed(() => Option.none<string>()),
  );
  const initial = yield* linkTarget;
  if (Option.isNone(initial)) yield* Deferred.succeed(targetReady, undefined);
  const targetEvents = Stream.make(initial).pipe(
    Stream.concat(watch(settingsPath, linkReady).pipe(Stream.mapEffect(() => linkTarget))),
    Stream.changes,
    Stream.switchMap(
      Option.match({ onNone: () => Stream.empty, onSome: (target) => watch(target, targetReady) }),
    ),
  );
  yield* Stream.merge(watch(settingsPath, fileReady), targetEvents).pipe(
    Stream.debounce("100 millis"),
    Stream.runForEach(() => revalidate.pipe(Effect.ignoreCause({ log: true }))),
    Effect.mapError(
      (cause) => new ServerSettingsError({ settingsPath, operation: "read-file", cause }),
    ),
    Effect.onError((cause) =>
      Effect.forEach(
        [fileReady, linkReady, targetReady],
        (ready) => Deferred.failCause(ready, cause),
        { discard: true },
      ),
    ),
    Effect.ignoreCause({ log: true }),
    Effect.forkScoped,
  );
  yield* Deferred.await(fileReady);
  yield* Deferred.await(linkReady);
  yield* Deferred.await(targetReady);
});
