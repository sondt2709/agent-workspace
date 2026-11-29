// The recursive watcher of a folder tree (tree-watcher.ts). On Linux, @parcel/watcher does not
// watch a folder that appears in a new folder before it watches the new folder
// (parcel-bundler/watcher issue 97, `mkdir -p`). awd then missed the events of another device in
// `tasks/<id>/log/` (CI: awd.e2e "indexes a gate that another device opened").
import { mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createLogger } from "../log.ts";
import { tempDir, waitFor } from "../testing.ts";
import { watchTree, type TreeEvent, type TreeWatcher } from "./tree-watcher.ts";

let watcher: TreeWatcher | null = null;
let folder = "";

afterEach(async () => {
  await watcher?.close();
  watcher = null;
  if (folder) await rm(folder, { recursive: true, force: true });
});

const log = createLogger("silent");
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("watchTree", () => {
  it("reports a file in folders that appeared together, also after many new folders", async () => {
    // The real path: the watcher reports /private/var/… on macOS for a folder in /var/….
    folder = await realpath(await tempDir("aw-tree-"));
    // Each change call: its events, or [] for "read all files again".
    const calls: { at: number; events: readonly TreeEvent[] }[] = [];
    watcher = await watchTree(folder, (events) => calls.push({ at: Date.now(), events }), {
      ignore: ["**/*.aw-tmp"],
      log,
      name: "test",
    });
    for (let round = 0; round < 5; round++) {
      const deep = join(folder, `task-${round}`, "log", "day");
      await mkdir(deep, { recursive: true });
      await pause(300);
      const file = join(deep, "ubuntu-01.jsonl");
      await writeFile(file, "{}\n");
      const written = Date.now();
      // The event of the file, or a "read all" call after the write (a file written while the
      // watcher subscribes again has no event of its own).
      await waitFor(
        () =>
          calls.some(
            (c) =>
              c.events.some((e) => e.path === file) || (c.events.length === 0 && c.at >= written),
          ),
        5000,
      );
    }
  }, 60_000);

  it("reports nothing after close", async () => {
    folder = await tempDir("aw-tree-");
    const events: TreeEvent[] = [];
    watcher = await watchTree(folder, (batch) => events.push(...batch), {
      ignore: [],
      log,
      name: "test",
    });
    await watcher.close();
    watcher = null;
    await mkdir(join(folder, "a", "b"), { recursive: true });
    await writeFile(join(folder, "a", "b", "f.txt"), "x");
    await pause(500);
    expect(events).toEqual([]);
  });
});
