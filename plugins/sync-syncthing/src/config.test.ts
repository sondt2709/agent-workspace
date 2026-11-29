// pauseMissingFolders (openspec workspace-move): before an engine start, a workspace folder whose
// path is gone is paused in config.xml, so the engine never starts it with an empty path.
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pauseMissingFolders } from "./config.ts";

let base: string;
beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "aws-cfg-"));
});
afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

const folder = (id: string, path: string, paused = false) =>
  `    <folder id="${id}" label="tasks" path="${path}" type="sendreceive">\n        <maxConflicts>10</maxConflicts>\n        <paused>${paused}</paused>\n    </folder>\n`;

describe("pauseMissingFolders", () => {
  it("pauses only a workspace folder whose path is gone", async () => {
    const here = join(base, "ws", "tasks");
    await mkdir(here, { recursive: true });
    const gone = join(base, "moved & gone", "tasks");
    const file = join(base, "config.xml");
    const text = [
      '<configuration version="52">\n',
      folder("aw-0193a7c2-5b1e-7c3a-9f20-6d1e2a4b8c01-tasks", here),
      folder("aw-0193a7c2-5b1e-7c3a-9f20-6d1e2a4b8c02-tasks", gone.replace("&", "&amp;")),
      folder("aw-pair-0193a7c2", join(base, "pairing-gone")),
      "</configuration>\n",
    ].join("");
    await writeFile(file, text);
    expect(await pauseMissingFolders(file)).toEqual([
      "aw-0193a7c2-5b1e-7c3a-9f20-6d1e2a4b8c02-tasks",
    ]);
    const after = await readFile(file, "utf8");
    expect(after).toBe(
      text.replace(
        `${folder("aw-0193a7c2-5b1e-7c3a-9f20-6d1e2a4b8c02-tasks", gone.replace("&", "&amp;"))}`,
        folder("aw-0193a7c2-5b1e-7c3a-9f20-6d1e2a4b8c02-tasks", gone.replace("&", "&amp;"), true),
      ),
    );
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    // A second call changes nothing.
    expect(await pauseMissingFolders(file)).toEqual([]);
  });

  it("does nothing with no config.xml", async () => {
    expect(await pauseMissingFolders(join(base, "none.xml"))).toEqual([]);
  });
});
