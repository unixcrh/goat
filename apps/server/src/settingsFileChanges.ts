import { ServerSettingsError } from "@goat/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";
import * as ServerConfig from "./config.ts";

export const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const pathService = yield* Path.Path;
  const { settingsPath } = yield* ServerConfig.ServerConfig;
  return (filePath: string, ready?: Deferred.Deferred<void, ServerSettingsError>) => {
    const directory = pathService.dirname(filePath);
    const fileName = pathService.basename(filePath);
    const resolvedFilePath = pathService.resolve(filePath);
    return fs
      .watch(
        directory,
        ready === undefined
          ? undefined
          : {
              onReady: () => {
                Deferred.doneUnsafe(ready, Effect.void);
              },
            },
      )
      .pipe(
        Stream.tapError((cause) =>
          ready === undefined
            ? Effect.void
            : Deferred.fail(
                ready,
                new ServerSettingsError({ settingsPath, operation: "prepare-directory", cause }),
              ),
        ),
        Stream.filter(
          (event) =>
            event.path === fileName ||
            event.path === filePath ||
            pathService.resolve(directory, event.path) === resolvedFilePath,
        ),
      );
  };
});
