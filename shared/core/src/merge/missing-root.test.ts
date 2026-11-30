// A merge of a workspace root that does not exist (openspec fix-missing-root-merge): a person moved
// the folder, and the file watcher merges before the folder check. The merge fails and keeps the
// last view, so no task goes away and the session manager stops no session.
import { rename } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { FakeClock } from "../clock.ts";
import { MergeEngine } from "./engine.ts";
import { WorkspaceRootMissingError } from "./source.ts";
import { FIXTURE_TASK, TestWorkspace } from "./testing.ts";

let ws: TestWorkspace | null = null;
afterEach(async () => {
  await ws?.remove();
  ws = null;
});

const clock = () => new FakeClock("2026-11-30T10:00:00.000Z");

describe("a merge of a missing workspace root", () => {
  it("fails and keeps the last view", async () => {
    ws = await TestWorkspace.create();
    const engine = new MergeEngine({ root: ws.root, clock: clock() });
    const first = await engine.update();
    expect(first.view.tasks.map((t) => t.id)).toContain(FIXTURE_TASK);

    const moved = `${ws.root}-moved`;
    await rename(ws.root, moved);
    try {
      await expect(engine.update()).rejects.toBeInstanceOf(WorkspaceRootMissingError);
      expect(engine.view?.tasks.map((t) => t.id)).toContain(FIXTURE_TASK);
    } finally {
      await rename(moved, ws.root);
    }
  });

  it("gives an empty view for a root with no tasks folder", async () => {
    ws = await TestWorkspace.create({ fixture: false });
    const engine = new MergeEngine({ root: ws.root, clock: clock() });
    const update = await engine.update();
    expect(update.view.tasks).toEqual([]);
  });
});
