// End-to-end test of the read rule for a linked folder (openspec knowledge-linked-folders) with
// awd, a real tmux on a private socket, aw-launch and the fake claude: the agent of a project
// reads the linked folder of the project with no prompt, and AW gives it no other linked folder.
import { KnowledgeClient } from "@aw/client/knowledge";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { sessionPaths } from "./records.ts";
import { startSessionDaemon, TEST_TMUX, type SessionTestDaemon } from "./testing.ts";

let awd: SessionTestDaemon | null = null;
let place = "";

afterEach(async () => {
  await awd?.close();
  awd = null;
  if (place) await rm(place, { recursive: true, force: true });
  place = "";
});

describe.skipIf(!TEST_TMUX)("the linked folders of a session", () => {
  it("lets the agent read the linked folder of its project only", async () => {
    // Not in the state folder of AW: AW refuses a folder there.
    place = await realpath(await mkdtemp(join(tmpdir(), "aw-linked-")));
    awd = await startSessionDaemon();
    await awd.client.addProject("acme", { slug: "web-shop", name: "Web shop" });
    const kb = new KnowledgeClient(awd.client);
    const link = async (name: string, project: string) => {
      const path = join(place, name);
      await mkdir(path, { recursive: true });
      await writeFile(join(path, "README.md"), "# Notes\n");
      await kb.linkFolder("acme", { path, name, project });
      return path;
    };
    const own = await link("team-notes", "billing-api");
    const other = await link("shop-notes", "web-shop");
    const task = await awd.createTask("reply ready");
    await awd.waitRow(task.id, (r) => r.type === "message.agent");
    const settings = JSON.parse(
      await readFile(sessionPaths(awd.home, awd.session(task.id)).settings, "utf8"),
    ) as { permissions: { allow: string[] } };
    expect(settings.permissions.allow).toContain(`Read(/${own}/**)`);
    expect(settings.permissions.allow).not.toContain(`Read(/${other}/**)`);
  }, 90_000);
});
