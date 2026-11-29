// The recursive watcher of a folder tree, with @parcel/watcher. On Linux, the watcher does not
// watch a folder that appears in a new folder before it watches the new folder: `mkdir -p`, or a
// sync engine that makes `tasks/<id>/log/` (parcel-bundler/watcher issue 97, open on 2.6.0). Its
// later events never arrive. So on Linux, after each new folder, the watcher subscribes again, which
// watches the whole tree again, and one more change call reads the files that arrived in between.
// macOS (FSEvents) watches the tree in one stream and needs no new subscription.
import type { AsyncSubscription } from "@parcel/watcher";
import { lstat } from "node:fs/promises";
import type { Logger } from "../log.ts";

export interface TreeEvent {
  type: "create" | "update" | "delete";
  path: string;
}

export interface TreeWatcher {
  close(): Promise<void>;
}

export interface TreeWatchOptions {
  ignore: string[];
  log: Logger;
  /** The name in the log messages, for example "file" or "knowledge". */
  name: string;
}

/** True when one of the created paths is a folder. */
async function madeFolder(events: readonly TreeEvent[]): Promise<boolean> {
  for (const event of events) {
    if (event.type !== "create") continue;
    const info = await lstat(event.path).catch(() => null);
    if (info?.isDirectory()) return true;
  }
  return false;
}

/** Watches `folder` and its subfolders, also the subfolders of a new folder. */
export async function watchTree(
  folder: string,
  onChange: (events: readonly TreeEvent[]) => void,
  options: TreeWatchOptions,
): Promise<TreeWatcher> {
  const watcher = await import("@parcel/watcher");
  // Only Linux has the bug: macOS (FSEvents) watches the tree in one stream.
  const resubscribe = process.platform === "linux";
  let closed = false;
  let current: AsyncSubscription | null = null;
  // One new subscription at a time. A new folder during it gives one more.
  let running = false;
  let again = false;

  const subscribe = (): Promise<AsyncSubscription> =>
    watcher.subscribe(
      folder,
      (error, events) => {
        if (error) {
          options.log.warn({ err: error }, `The ${options.name} watcher reported an error`);
        }
        onChange(events);
        if (resubscribe && events.some((e) => e.type === "create")) void newFolders(events);
      },
      { ignore: options.ignore },
    );

  async function newFolders(events: readonly TreeEvent[]): Promise<void> {
    if (closed || !(await madeFolder(events))) return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        // The watcher keeps one shared watch for a folder and its options: a second subscription
        // reads no new folders. So the old one ends first.
        await current?.unsubscribe().catch(() => undefined);
        current = null;
        if (closed) return;
        current = await subscribe();
        if (closed) {
          await current.unsubscribe().catch(() => undefined);
          current = null;
          return;
        }
        // The files that arrived before the new subscription, also in the new folders.
        onChange([]);
      } while (again && !closed);
    } catch (error) {
      options.log.warn({ err: error }, `The ${options.name} watcher could not watch a new folder`);
    } finally {
      running = false;
    }
  }

  current = await subscribe();
  return {
    async close() {
      closed = true;
      await current?.unsubscribe().catch(() => undefined);
      current = null;
    },
  };
}
