// The linked folders in awd (openspec knowledge-linked-folders), through the local API and the CLI,
// with no sync engine. The sync itself has its tests in plugins/sync-syncthing and in e2e/.
import { AwApiError } from "@aw/client";
import { KnowledgeClient, type LinkedFolder } from "@aw/client/knowledge";
import { SetupClient } from "@aw/client/setup";
import { FakeClock } from "@aw/core";
import { renderFolderCard } from "@aw/kb-files";
import { EngineRest, linkedFolderId, readConfigText } from "@aw/sync-syncthing";
import { ensureTestEngine } from "@aw/sync-syncthing/testing";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { startTestDaemon, tempDir, waitFor, type TestDaemon } from "../testing.ts";

const ID = "019b0000-0000-7000-8000-000000000001";
const clock = new FakeClock("2026-12-31T08:00:00.000Z");
let d: TestDaemon;
let kb: KnowledgeClient;
/** The folder that holds the folders of the person. */
let place: string;

beforeEach(async () => {
  d = await startTestDaemon({ workspace: true, clock });
  kb = new KnowledgeClient(d.client);
  place = await tempDir("awl-");
});
afterEach(async () => {
  await d.close();
  await rm(place, { recursive: true, force: true });
  await rm(`${d.folder}-linked`, { recursive: true, force: true });
});

async function files(root: string, content: Record<string, string>): Promise<string> {
  await mkdir(root, { recursive: true });
  for (const [path, text] of Object.entries(content)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
  return root;
}

const notes = () =>
  files(join(place, "team-notes"), {
    "README.md": "# Start\n",
    "docs/deploy.md": "The deploy of the invoice service needs a ticket.\n",
    "docs/old.log": "invoice\n",
    ".env": "KEY=synthetic\n",
    ".gitignore": "*.log\n",
    "node_modules/a/index.js": "invoice\n",
  });

async function refused(promise: Promise<unknown>): Promise<{ status: number; message: string }> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AwApiError);
  return { status: (error as AwApiError).status, message: (error as AwApiError).message };
}

const knowledgeHealth = (workspace: string) =>
  d.server.daemon.linkedFolders.health(workspace)[0]?.state;
const knowledgeService = () => d.server.daemon.workspace("acme").knowledge;
const entries = async () => {
  const config = parse(await readFile(join(d.home, "config.yaml"), "utf8")) as {
    linked_folders?: Record<string, Record<string, { path: string; origin: boolean }>>;
  };
  return Object.values(config.linked_folders ?? {})[0] ?? {};
};

/** A card that another computer wrote. */
async function remoteCard(name = "team-notes", path = "shared/team-notes.md"): Promise<void> {
  await files(join(d.folder, "knowledge"), {
    [path]: renderFolderCard({ id: ID, name, description: "Notes", start: "README.md" }),
  });
  await knowledgeService().reconcile();
}

describe("the preview and the link", () => {
  it("shows what syncs and changes nothing", async () => {
    const preview = await kb.previewFolder("-", await notes());
    expect(preview).toMatchObject({
      name: "team-notes",
      files: 3,
      folders: [{ path: "docs", files: 1, rule: "/docs/" }],
      ignore: { text: "", hash: null },
      key_files: { count: 1, paths: [".env"] },
      rules: [],
      computers: [],
    });
    expect((await kb.folders("-")).folders).toEqual([]);
    expect(await entries()).toEqual({});
  });

  it("writes a card with no path of this computer, and keeps the path in config.yaml", async () => {
    const path = await notes();
    const linked = await kb.linkFolder("-", {
      path,
      name: "Team notes",
      description: "How the team works",
      start: "./README.md",
    });
    expect(linked).toMatchObject({
      card: "shared/team-notes.md",
      scope: "shared",
      name: "Team notes",
      start: "README.md",
      folder: path,
      origin: true,
      state: "off",
    });
    const card = await readFile(join(d.folder, "knowledge", linked.card), "utf8");
    expect(card).toContain("type: folder");
    expect(card).not.toContain(place);
    expect(await entries()).toEqual({ [linked.id]: { path, origin: true, cleaned: null } });
    await d.restart();
    expect((await kb.folders("-")).folders).toMatchObject([{ folder: path, origin: true }]);
  });

  it("refuses the same folder, a folder in it or around it, and a used name", async () => {
    const path = await notes();
    await kb.linkFolder("-", { path, name: "team-notes" });
    for (const other of [path, join(path, "docs"), place]) {
      const error = await refused(kb.linkFolder("-", { path: other, name: "other" }));
      expect(error, other).toMatchObject({ status: 409 });
      expect(error.message).toContain("is in the linked folder");
    }
    const second = await files(join(place, "second"), { "a.md": "a" });
    expect(
      await refused(
        kb.linkFolder("-", { path: second, name: "TEAM-notes", project: "billing-api" }),
      ),
    ).toMatchObject({ status: 409 });
    // A knowledge file with this name stays as it is, and no path is kept.
    await kb.write("-", { path: "shared/plain.md", content: "text\n", base: null });
    expect(await refused(kb.linkFolder("-", { path: second, name: "plain" }))).toMatchObject({
      status: 409,
    });
    expect(Object.keys(await entries())).toHaveLength(1);
    expect((await kb.read("-", "shared/plain.md")).content).toBe("text\n");
  });

  it("refuses a project that does not exist, a bad start file and a relative path", async () => {
    const path = await notes();
    expect(
      await refused(kb.linkFolder("-", { path, name: "n", project: "no-project" })),
    ).toMatchObject({ status: 404 });
    for (const start of ["../x", "readme.md", "docs/old.log"]) {
      expect(await refused(kb.linkFolder("-", { path, name: "n", start })), start).toMatchObject({
        status: 400,
      });
    }
    expect(await refused(kb.previewFolder("-", "team-notes"))).toMatchObject({ status: 400 });
  });
});

describe("the ignore rules from the person", () => {
  const hash = (text: string) => createHash("sha256").update(text).digest("hex");
  const text = (path: string) => readFile(join(path, ".awignore"), "utf8").catch(() => null);

  it("shows the preview for other rules, and writes nothing", async () => {
    const path = await files(join(place, "a [1]*"), { "b.md": "b", "x?/[2]/c.md": "c" });
    const first = await kb.previewFolder("-", path);
    expect(first).toMatchObject({ files: 2, folders: [{ path: "x?", rule: "/x\\?/" }] });
    const second = await kb.previewFolder("-", path, `${first.folders[0]!.rule}\n`);
    expect(second).toMatchObject({ files: 1, folders: [], ignore: { text: "", hash: null } });
    expect(await text(path)).toBeNull();
  });

  it("gives the text of .awignore, and the text of the person replaces it", async () => {
    const path = await notes();
    await files(path, { ".awignore": "docs/\n" });
    const ignore = { text: "docs/\n", hash: hash("docs/\n") };
    expect(await kb.previewFolder("-", path)).toMatchObject({ folders: [], ignore });
    expect(await kb.previewFolder("-", path, "")).toMatchObject({
      folders: [{ path: "docs" }],
      ignore,
    });
    expect(await refused(kb.previewFolder("-", path, "é".repeat(200_000)))).toMatchObject({
      status: 400,
    });
  });

  it("writes the rules at the link, and changes no other file", async () => {
    const path = await notes();
    const linked = await kb.linkFolder("-", {
      path,
      name: "team-notes",
      ignore: { text: "/docs/\n", base: null },
    });
    expect(await text(path)).toBe("/docs/\n");
    expect(await readFile(join(path, ".gitignore"), "utf8")).toBe("*.log\n");
    expect(await kb.previewLinkedFolder("-", linked.id)).toMatchObject({ folders: [] });
  });

  it("puts the old rules back when the link fails", async () => {
    const path = await notes();
    const ignore = { text: "/docs/\n", base: null };
    await kb.write("-", { path: "shared/plain.md", content: "text\n", base: null });
    const link = { path, name: "plain" };
    expect(await refused(kb.linkFolder("-", { ...link, ignore }))).toMatchObject({ status: 409 });
    expect(await text(path)).toBeNull();
    await files(path, { ".awignore": "old\n" });
    const next = { ...ignore, base: hash("old\n") };
    await refused(kb.linkFolder("-", { ...link, ignore: next }));
    expect(await text(path)).toBe("old\n");
    expect(await entries()).toEqual({});
  });

  it("changes the rules of a linked folder, and keeps a newer text", async () => {
    const path = await notes();
    const { id } = await kb.linkFolder("-", { path, name: "team-notes" });
    const preview = await kb.previewLinkedFolder("-", id, { ignore: "/docs/\n" });
    expect(preview).toMatchObject({ folders: [], ignore: { hash: null } });
    expect(await text(path)).toBeNull();
    // The reply has the line of a rule that AW does not use as written: awd read the new file.
    const changed = await kb.editFolder("-", id, {
      ignore: { text: "/docs/\n[[:x:]]\n", base: null },
    });
    expect(changed.rules).toMatchObject([{ file: ".awignore", line: 2 }]);
    const error = await refused(kb.editFolder("-", id, { ignore: { text: "", base: null } }));
    expect(error).toMatchObject({ status: 409 });
    expect(error.message).toContain(".awignore changed");
    expect(await text(path)).toBe("/docs/\n[[:x:]]\n");
  });

  it("does not replace a symbolic link, and makes no missing folder", async () => {
    const path = await notes();
    const { id } = await kb.linkFolder("-", { path, name: "team-notes" });
    await symlink(join(path, "README.md"), join(path, ".awignore"));
    const body = { text: "x\n", base: null };
    expect((await refused(kb.editFolder("-", id, { ignore: body }))).message).toContain(
      "is not a file",
    );
    expect(await readFile(join(path, "README.md"), "utf8")).toBe("# Start\n");
    await rm(path, { recursive: true });
    expect((await refused(kb.editFolder("-", id, { ignore: body }))).message).toContain(
      "does not exist",
    );
    expect((await refused(kb.previewLinkedFolder("-", id))).message).toContain("does not exist");
    expect(existsSync(path)).toBe(false);
  });
});

describe("the folders that AW refuses", () => {
  const cases: [string, number, string, () => Promise<string>][] = [
    ["a missing folder", 400, "does not exist", () => Promise.resolve(join(place, "no"))],
    [
      "a file",
      400,
      "is not a folder",
      async () => join(await files(place, { "a.md": "a" }), "a.md"),
    ],
    [
      "a symbolic link",
      409,
      "give the real folder",
      async () => {
        await symlink(await notes(), join(place, "link"));
        return join(place, "link");
      },
    ],
    ["the home folder", 409, "is your home folder", () => Promise.resolve(d.userHome)],
    ["the state folder", 409, "AW state folder", () => Promise.resolve(join(d.home, "run"))],
    [
      "a workspace folder",
      409,
      "workspace folder",
      () => Promise.resolve(join(d.folder, "knowledge")),
    ],
    [
      "a workspace folder of another person",
      409,
      "workspace folder",
      async () => {
        const root = await files(join(place, "ws"), { "tasks/workspace.yaml": "", "in/a.md": "" });
        await writeFile(
          join(root, "tasks/workspace.yaml"),
          await readFile(join(d.folder, "tasks/workspace.yaml")),
        );
        return join(root, "in");
      },
    ],
    [
      "a git worktree",
      409,
      "git worktree",
      async () => files(join(place, "tree"), { ".git": "gitdir: /x\n" }),
    ],
    [
      "a git repository with a remote",
      409,
      "code syncs through git",
      async () => files(join(place, "code"), { ".git/config": '[core]\n[remote "origin"]\n' }),
    ],
    [
      "a folder of another Syncthing",
      409,
      "another Syncthing",
      async () => files(join(place, "st"), { ".stignore": "*.tmp\n" }),
    ],
  ];
  it.each(cases)("%s", async (_name, status, text, make) => {
    const error = await refused(kb.previewFolder("-", await make()));
    expect(error.status).toBe(status);
    expect(error.message).toContain(text);
  });

  it("links a git repository with no remote", async () => {
    const path = await files(join(place, "local"), { ".git/config": "[core]\n", "a.md": "a" });
    expect(await kb.previewFolder("-", path)).toMatchObject({ files: 1 });
  });

  it("refuses a new workspace in a linked folder", async () => {
    const path = await notes();
    await kb.linkFolder("-", { path, name: "team-notes" });
    const error = await refused(d.client.initWorkspace({ path: join(path, "ws"), name: "other" }));
    expect(error.message).toContain("linked folder");
  });
});

describe("a card of another computer", () => {
  it("gets a folder next to the workspace folder, and keeps it", async () => {
    await remoteCard();
    const path = join(`${d.folder}-linked`, "team-notes");
    expect((await kb.folders("-")).folders).toMatchObject([{ folder: path, origin: false }]);
    expect(existsSync(path)).toBe(true);
    await rm(path, { recursive: true });
    await d.restart();
    // AW does not make the folder again: an empty folder would look like a delete.
    expect((await kb.folders("-")).folders).toMatchObject([{ folder: path }]);
    expect(existsSync(path)).toBe(false);
  });

  it("does not use a folder that has files", async () => {
    await files(join(`${d.folder}-linked`, "team-notes"), { "mine.md": "mine" });
    await remoteCard();
    expect((await kb.folders("-")).folders[0]!.folder).toBe(
      join(`${d.folder}-linked`, "team-notes-aw1"),
    );
  });

  it("names a card with a bad name, and makes no folder outside", async () => {
    await files(join(d.folder, "knowledge"), {
      "shared/bad.md": `---\ntype: folder\nid: ${ID}\nname: "../.."\n---\n`,
    });
    await knowledgeService().reconcile();
    const list = await kb.folders("-");
    expect(list.folders).toEqual([]);
    expect(list.problems).toMatchObject([{ path: "shared/bad.md" }]);
  });
});

describe("the actions of a person", () => {
  let linked: LinkedFolder;
  beforeEach(async () => {
    linked = await kb.linkFolder("-", { path: await notes(), name: "team-notes" });
  });

  it("changes the path and moves no file", async () => {
    const next = await files(join(place, "next"), {});
    expect(await kb.editFolder("-", linked.id, { path: next })).toMatchObject({
      folder: next,
      origin: true,
    });
    expect(existsSync(join(place, "team-notes", "README.md"))).toBe(true);
    expect(existsSync(join(next, "README.md"))).toBe(false);
    // The same path again starts a folder that stopped with an error.
    expect(await kb.editFolder("-", linked.id, { path: next })).toMatchObject({ folder: next });
    // The checks of a new folder apply. Its own folder is no other linked folder.
    for (const path of [join(d.folder, "knowledge"), join(place, "gone"), "notes"]) {
      await refused(kb.editFolder("-", linked.id, { path }));
      await refused(kb.previewLinkedFolder("-", linked.id, { path }));
    }
    expect((await kb.folders("-")).folders).toMatchObject([{ folder: next }]);
    const same = await kb.previewLinkedFolder("-", linked.id, { path: next });
    expect(same).toMatchObject({ path: next });
  });

  it("writes the request to delete the copies in the card, and deletes no file here", async () => {
    await kb.cleanFolder("-", "team-notes");
    const card = await kb.read("-", linked.card);
    expect(card.content).toContain("clean: 2026-12-31T08:00:00.");
    expect(existsSync(join(place, "team-notes", "docs/old.log"))).toBe(true);
  });

  it("unlinks and keeps the files, and an Undo links the same folder again", async () => {
    await kb.unlinkFolder("-", linked.card);
    expect((await kb.folders("-")).folders).toEqual([]);
    expect(existsSync(join(place, "team-notes", "README.md"))).toBe(true);
    const history = await kb.history("-", linked.card);
    await kb.undo("-", history.at(-1)!.id);
    expect((await kb.folders("-")).folders).toMatchObject([
      { id: linked.id, folder: linked.folder, origin: true },
    ]);
  });

  it("says why it does not sync when it cannot read the ignore file", async () => {
    await writeFile(join(linked.folder!, ".gitignore"), "a\n".repeat(200_000));
    await d.restart();
    const [folder] = (await kb.folders("-")).folders;
    expect(folder!.state).toBe("error");
    expect(folder!.error).toContain(".gitignore");
  });
});

describe("the edit of a linked folder", () => {
  let linked: LinkedFolder;
  const text = async (path = linked.card) =>
    readFile(join(d.folder, "knowledge", path), "utf8").catch(() => null);
  beforeEach(async () => {
    linked = await kb.linkFolder("-", {
      path: await notes(),
      name: "team-notes",
      description: "How the team works",
    });
  });

  it("changes only the given fields, and an Undo gives the old card back", async () => {
    const old = (await text())!;
    await kb.write("-", { path: linked.card, content: `${old}\nA line of an agent.\n` });
    const first = await kb.editFolder("-", linked.id, { start: "./docs/deploy.md" });
    expect(first).toEqual({ ...linked, start: "docs/deploy.md" });
    const second = await kb.editFolder("-", "team-notes", { name: " Handbook ", description: "" });
    expect(second).toEqual({
      ...linked,
      name: "Handbook",
      description: null,
      start: "docs/deploy.md",
    });
    const card = (await text())!;
    expect(card).toContain("# Handbook\n\nA linked folder.");
    expect(card).toContain("A line of an agent.");
    expect(await entries()).toMatchObject({ [linked.id]: { path: linked.folder, origin: true } });
    await kb.editFolder("-", linked.id, { start: null });
    expect(await text()).not.toContain("start:");

    const history = await kb.history("-", linked.card);
    await kb.undo("-", history.at(-1)!.id);
    expect((await kb.folders("-")).folders).toMatchObject([{ start: "docs/deploy.md" }]);
    // The same values write no new version.
    const count = (await kb.history("-", linked.card)).length;
    await kb.editFolder("-", linked.id, { name: "Handbook", start: "docs/deploy.md" });
    expect(await kb.history("-", linked.card)).toHaveLength(count);
  });

  it("moves the card to a project and back, and keeps the folder", async () => {
    const own = await kb.editFolder("-", linked.id, { project: "billing-api", description: "B" });
    const card = "projects/billing-api/team-notes.md";
    expect(own).toEqual({
      ...linked,
      card,
      scope: "project",
      project: "billing-api",
      description: "B",
    });
    expect(await text()).toBeNull();
    expect(await text(card)).toContain("description: B");
    expect(knowledgeService().linkedPaths("web-shop")).toEqual([]);
    expect((await kb.folders("-")).problems).toEqual([]);
    expect(await entries()).toMatchObject({ [linked.id]: { path: linked.folder, origin: true } });
    await d.restart();
    expect((await kb.folders("-")).folders).toMatchObject([{ card, folder: linked.folder }]);
    expect(await kb.editFolder("-", linked.id, { project: null, description: "C" })).toEqual({
      ...linked,
      description: "C",
    });
    expect(await text(card)).toBeNull();
  });

  it("refuses a wrong value, and then changes nothing", async () => {
    await kb.linkFolder("-", {
      path: await files(join(place, "second"), { "a.md": "a" }),
      name: "second",
    });
    await files(join(d.folder, "knowledge"), { "projects/billing-api/team-notes.md": "mine\n" });
    const old = await text();
    for (const [body, status, message] of [
      [{}, 400, "does not match the schema"],
      [{ name: "SECOND" }, 409, "shared/second.md has the name SECOND already"],
      [{ name: "/" }, 400, "not a valid name"],
      [{ description: "new", project: "no-project" }, 404, "no-project"],
      [{ description: "new", project: "billing-api" }, 409, "team-notes.md exists already"],
      [{ description: "new", start: "../x" }, 400, "not a path in the folder"],
      [{ start: "docs/none.md" }, 400, "docs/none.md is not in the folder"],
      [{ start: "readme.md" }, 400, "the name there is README.md"],
      [{ start: "docs" }, 400, "docs is not a file"],
      [{ start: "docs/old.log" }, 400, "an ignore rule keeps it out"],
    ] as const) {
      const error = await refused(kb.editFolder("-", linked.id, body));
      expect(error, JSON.stringify(body)).toMatchObject({ status });
      expect(error.message).toContain(message);
    }
    expect(await text()).toBe(old);
    expect(await text("projects/billing-api/team-notes.md")).toBe("mine\n");
    expect(await refused(kb.editFolder("-", "none", { name: "x" }))).toMatchObject({ status: 404 });
  });

  it("changes each field with one request, or none of them", async () => {
    const next = await files(join(place, "moved"), { "GUIDE.md": "x", ".awignore": "a\n" });
    const base = createHash("sha256").update("a\n").digest("hex");
    const ignore = { text: "/drafts/\n", base };
    const body = { name: "guide", project: "billing-api", path: next, ignore };
    const rules = () => readFile(join(next, ".awignore"), "utf8");
    const preview = await kb.previewLinkedFolder("-", linked.id, {
      path: next,
      ignore: "/GUIDE.md",
    });
    expect(preview).toMatchObject({ path: next, files: 1, ignore: { text: "a\n", hash: base } });
    // The new card cannot go there, so the path and the rules stay.
    await files(join(d.folder, "knowledge"), { "projects/billing-api/team-notes.md": "mine\n" });
    expect(await refused(kb.editFolder("-", linked.id, body))).toMatchObject({ status: 409 });
    expect(await rules()).toBe("a\n");
    expect((await kb.folders("-")).folders).toEqual([linked]);
    await rm(join(d.folder, "knowledge/projects/billing-api/team-notes.md"));
    await knowledgeService().reconcile();

    expect(await kb.editFolder("-", linked.id, body)).toMatchObject({
      name: "guide",
      project: "billing-api",
      folder: next,
      origin: true,
    });
    expect(await rules()).toBe("/drafts/\n");
    expect(existsSync(join(linked.folder!, "README.md"))).toBe(true);
    // A rule must not keep out the start file that the card has.
    await kb.editFolder("-", linked.id, { start: "GUIDE.md" });
    const own = { text: "*.md\n", base: createHash("sha256").update(ignore.text).digest("hex") };
    expect((await refused(kb.editFolder("-", linked.id, { ignore: own }))).message).toContain(
      "GUIDE.md does not sync",
    );
    expect(await rules()).toBe("/drafts/\n");
  });

  it("does not check the start file while the files are not all here", async () => {
    await kb.unlinkFolder("-", linked.id);
    await remoteCard("other", "shared/other.md");
    expect(await kb.editFolder("-", ID, { start: "docs/later.md" })).toMatchObject({
      start: "docs/later.md",
      origin: false,
    });
    await rm(join(place, "second"), { recursive: true, force: true });
  });
});

describe("the agents", () => {
  const agent = { agent: "claude@macbook-pro" };
  const task = async (project: string) =>
    (await d.client.createTask("-", { project, title: "Fix it", first_message: "x" })).task;

  it("gives the path to the sessions of the project only", async () => {
    await d.client.addProject("-", { slug: "web-shop", name: "Web shop" });
    const path = await notes();
    await kb.linkFolder("-", {
      path,
      name: "team-notes",
      description: "How the team works",
      start: "README.md",
      project: "billing-api",
    });
    const own = await kb.context("-", { task: (await task("billing-api")).id });
    expect(own.text).toContain(path);
    expect(own.text).toContain("How the team works");
    const other = await kb.context("-", { task: (await task("web-shop")).id });
    expect(other.text).not.toContain(path);
    expect(knowledgeService().linkedPaths("billing-api")).toEqual([path]);
    expect(knowledgeService().linkedPaths("web-shop")).toEqual([]);
    expect(knowledgeService().linkedPaths()).toEqual([path]);
  });

  it("finds the text of a linked folder, with the rules of the sync", async () => {
    const path = await notes();
    await kb.linkFolder("-", { path, name: "team-notes" });
    const hits = await kb.search("-", { q: "invoice" });
    expect(hits.map((h) => h.absolute_path)).toEqual([join(path, "docs/deploy.md")]);
    expect(
      await kb.search("-", { q: "invoice", scope: "project", project: "billing-api" }),
    ).toEqual([]);
  });

  it("lets an agent change the text of a card, not the link", async () => {
    const { card } = await kb.linkFolder("-", {
      path: await notes(),
      name: "team-notes",
      project: "billing-api",
    });
    const { content } = await kb.read("-", card);
    const caller = { ...agent, project: "billing-api" } as never;
    const write = (path: string, text: string) =>
      knowledgeService().write({ path, content: text }, caller);
    const other = renderFolderCard({ id: ID, name: "x", description: "", start: null });
    for (const [path, text] of [
      [card, content.replace("name: team-notes", "name: other")],
      [card, content.replace("type: folder", "type: folder\nclean: now")],
      [card, "No front matter\n"],
      ["projects/billing-api/new.md", other],
    ] as const) {
      await expect(write(path, text), text).rejects.toThrow("A change of a linked folder");
    }
    const changed = await write(card, `${content}\nRead docs/deploy.md before a deploy.\n`);
    expect(changed.change).toMatchObject({ kind: "edit", author: agent.agent });
    const linkedAt = (await kb.history("-", card)).find((h) => h.base === null)!;
    await expect(knowledgeService().undo(linkedAt.id, caller)).rejects.toThrow(
      "A change of a linked folder",
    );
  });
});

describe("health.yaml", () => {
  it("looks again for the copies until another computer confirms them", async () => {
    const { daemon } = d.server;
    const synced = { state: "synced", needItems: 0, needBytes: 0, error: null } as const;
    vi.spyOn(daemon.sync, "linkedStatus").mockResolvedValue(synced);
    const copies = vi
      .spyOn(daemon.sync, "linkedCopies")
      .mockResolvedValueOnce({ paths: [], waits: true })
      .mockResolvedValue({ paths: ["docs/old.md"], waits: false });
    await remoteCard("other", "shared/other.md");
    await daemon.linkedFolders.idle();
    const count = async () => (await kb.folders("-")).folders[0]?.ignored_copies;
    expect(await count()).toBe(0);
    await mkdir(join((await kb.folders("-")).folders[0]!.folder!, "docs"), { recursive: true });
    await writeFile(join((await kb.folders("-")).folders[0]!.folder!, "docs/old.md"), "old\n");
    await daemon.linkedFolders.tick(daemon.workspace("acme").id);
    await daemon.linkedFolders.idle();
    expect(await count()).toBe(1);
    // A confirmed answer needs no new search.
    await daemon.linkedFolders.tick(daemon.workspace("acme").id);
    await daemon.linkedFolders.idle();
    expect(copies).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });

  it("has the state and no path of this computer", async () => {
    await kb.linkFolder("-", { path: await notes(), name: "team-notes" });
    const health = d.server.daemon.linkedFolders.health(d.server.daemon.workspace("acme").id);
    expect(health).toMatchObject([{ name: "team-notes", state: "off", ignored_copies: 0 }]);
    expect(JSON.stringify(health)).not.toContain(place);
  });
});

describe("aw kb", () => {
  it("shows the preview, links with --yes, lists, changes the path and unlinks", async () => {
    await notes();
    const preview = await d.aw(["kb", "link", "team-notes"], { cwd: place });
    expect(preview.code).toBe(1);
    expect(preview.stdout).toContain("3 files");
    expect(preview.stdout).toContain("Key files that stay on this computer: 1\n  .env");
    expect(preview.stderr).toContain("Add --yes to link it");
    expect((await d.aw(["kb", "folders"])).stdout).toBe("No linked folders\n");

    const linked = await d.aw(
      ["kb", "link", "team-notes", "--yes", "--description", "Notes", "--project", "billing-api"],
      { cwd: place },
    );
    expect(linked).toMatchObject({ code: 0, stderr: "" });
    expect(linked.stdout).toContain(
      "team-notes  (billing-api)  projects/billing-api/team-notes.md",
    );
    const edit = (...argv: string[]) => d.aw(["kb", "edit", "team-notes", ...argv]);
    expect((await edit()).code).toBe(2);
    expect((await edit("--project", "billing-api", "--all-projects")).code).toBe(2);
    expect((await edit("--start", "README.md", "--all-projects")).stdout).toContain(
      "team-notes  (all projects)  shared/team-notes.md",
    );
    expect((await kb.folders("-")).folders).toMatchObject([
      { description: "Notes", start: "README.md" },
    ]);
    expect((await edit("--start", "", "--description", "")).code).toBe(0);
    expect((await kb.folders("-")).folders).toMatchObject([{ description: null, start: null }]);
    await mkdir(join(place, "next"));
    const moved = await d.aw(["kb", "edit", "team-notes", "--path", "next"], { cwd: place });
    expect(moved.stdout).toContain(join(place, "next"));
    expect((await d.aw(["kb", "clean", "team-notes"])).stdout).toContain("moves its copies");
    expect((await d.aw(["kb", "unlink", "team-notes"])).stdout).toContain("keeps its files");
    expect((await d.aw(["kb", "unlink", "team-notes"])).code).not.toBe(0);
  });

  it("refuses the commands of a person in an agent session", async () => {
    const path = await notes();
    for (const argv of [
      ["kb", "link", path, "--yes"],
      ["kb", "edit", "x", "--name", "y"],
      ["kb", "clean", "x"],
      ["kb", "unlink", "x"],
    ]) {
      const result = await d.aw(argv, { env: { AW_HOME: d.home, AW_MCP_TOKEN: "synthetic" } });
      expect(result.code, argv.join(" ")).toBe(1);
      const session = await d.aw(argv, { env: { AW_HOME: d.home, AW_SESSION: "synthetic" } });
      expect(session.stderr).toContain(`aw kb ${argv[1]} is a command of a person`);
    }
    expect((await kb.folders("-")).folders).toEqual([]);
  });
});

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
}

describe("with the pinned engine", () => {
  it("follows the ignore file, a missing folder, a missing workspace and its removal", async () => {
    await d.close();
    d = await startTestDaemon({
      workspace: true,
      env: {
        AW_SYNC_ENGINE: await ensureTestEngine(),
        AW_SYNC_LISTEN: `tcp://127.0.0.1:${await freePort()}`,
        AW_SYNC_COMMUNITY: "off",
      },
    });
    kb = new KnowledgeClient(d.client);
    const daemon = () => d.server.daemon;
    await daemon().syncStarted;
    const path = await notes();
    const linked = await kb.linkFolder("-", { path, name: "team-notes" });
    const folder = linkedFolderId(daemon().workspace("acme").id, linked.id);
    const rest = async () => {
      const config = readConfigText(await readFile(join(d.home, "sync", "config.xml"), "utf8"));
      return new EngineRest({ socket: config.socket!, apiKey: config.apiKey! });
    };
    const inEngine = async () => (await (await rest()).folders()).find((f) => f.id === folder);
    const state = async () => (await kb.folders("-")).folders[0]?.state;
    await waitFor(async () => (await state()) === "synced", 15_000);
    expect(await inEngine()).toMatchObject({ path, paused: false });

    // A new rule goes to the engine with no awd restart and no heartbeat.
    await writeFile(join(path, ".awignore"), "/docs/\n");
    await waitFor(
      async () => (await readFile(join(path, ".stignore"), "utf8")).includes("/docs"),
      20_000,
    );

    // The folder goes away and comes back: the engine is paused between.
    await rename(path, `${path}-away`);
    await daemon().heartbeatOnce();
    await waitFor(async () => (await inEngine())?.paused === true, 5_000);
    expect(await state()).toBe("missing");
    expect(existsSync(path)).toBe(false);
    expect(knowledgeHealth(daemon().workspace("acme").id)).toBe("missing");
    await rename(`${path}-away`, path);
    await daemon().heartbeatOnce();
    await waitFor(async () => (await state()) === "synced", 10_000);

    // A missing workspace folder is no unlink.
    await rename(d.folder, `${d.folder}-away`);
    await daemon().heartbeatOnce();
    expect(await inEngine()).toMatchObject({ paused: true });
    await rename(`${d.folder}-away`, d.folder);
    // awd opens the workspace again after OPEN_RETRY_MS.
    await waitFor(async () => (await inEngine())?.paused === false, 25_000);

    await new SetupClient(d.client).removeWorkspace("acme");
    expect(await inEngine()).toBeUndefined();
    expect(existsSync(join(path, "README.md"))).toBe(true);
    expect(existsSync(join(path, ".stfolder"))).toBe(false);
    expect(existsSync(join(path, ".stignore"))).toBe(false);
  }, 90_000);
});
