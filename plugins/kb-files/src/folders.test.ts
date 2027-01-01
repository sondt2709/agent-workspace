// The cards of the linked folders and the search in them (openspec knowledge-linked-folders).
import type { FolderCard } from "@aw/plugin-api";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  isFolderCard,
  renderFolderCard,
  sameFolder,
  searchFolders,
  startPath,
  withClean,
  withDetails,
} from "./folders.ts";
import { readFrontMatter } from "./front-matter.ts";
import { TestFolder, type Device } from "./testing.ts";

const ID = "0193a7c2-5b1e-7c3a-9f20-6d1e2a4b8c77";
const text = (over: Partial<{ id: string; name: string; start: string | null }> = {}) =>
  renderFolderCard({
    id: ID,
    name: "team-notes",
    description: "Decisions of the team",
    start: "README.md",
    ...over,
  });

let folder: TestFolder;
let device: Device;
beforeEach(async () => {
  folder = await TestFolder.create();
  device = folder.device("macbook-pro");
});
afterEach(() => folder.cleanup());

describe("the card of a linked folder", () => {
  it("reads the cards of the workspace and of a project", async () => {
    await folder.edit("shared/team-notes.md", text());
    await folder.edit(
      "projects/billing-api/designs.md",
      text({ id: ID.replace("77", "78"), name: "designs", start: null }),
    );
    await folder.edit("shared/guide.md", "# Guide\n");
    const { cards, problems } = await device.store.folderCards();
    expect(problems).toEqual([]);
    expect(cards.map((c) => [c.path, c.scope, c.project, c.name, c.start])).toEqual([
      ["projects/billing-api/designs.md", "project", "billing-api", "designs", null],
      ["shared/team-notes.md", "shared", null, "team-notes", "README.md"],
    ]);
    // The card is a normal knowledge file for an older awd.
    const file = (await device.store.list()).find((f) => f.path === "shared/team-notes.md")!;
    expect(file.front_matter).toMatchObject({
      apply: "auto",
      description: "Decisions of the team",
    });
    expect(file.front_matter_error).toBeNull();
  });

  it("names each card that AW does not use", async () => {
    await folder.edit("shared/a.md", text());
    await folder.edit("shared/b.md", text());
    await folder.edit("shared/c.md", text({ id: "../../x" }));
    await folder.edit("shared/d.md", text({ id: ID.replace("77", "79"), name: ".." }));
    const { cards, problems } = await device.store.folderCards();
    expect(cards.map((c) => c.path)).toEqual(["shared/a.md"]);
    expect(problems.map((p) => p.path)).toEqual(["shared/b.md", "shared/c.md", "shared/d.md"]);
    expect(problems[0]!.message).toContain("shared/a.md");
  });

  it("makes a name safe that has a path", async () => {
    await folder.edit("shared/a.md", text({ name: "../../outside" }));
    expect((await device.store.folderCards()).cards[0]!.name).not.toMatch(/[/\\]|^\./);
  });

  it("uses only a start file in the folder", () => {
    expect(startPath("./docs/README.md")).toBe("docs/README.md");
    for (const bad of ["/etc/hosts", "../x.md", "a/../../b", "a\\b", "", 7, null])
      expect(startPath(bad)).toBeNull();
  });

  it("keeps the other fields and the text when it asks for the delete of the copies", () => {
    const next = withClean(`${text()}More text.\n`, "2026-12-31T10:00:00.000Z");
    expect(isFolderCard(next)).toBe(true);
    const parsed = readFrontMatter(next, { rule: false, markdown: true });
    expect(parsed.data).toMatchObject({ id: ID, clean: "2026-12-31T10:00:00.000Z" });
    expect(parsed.body).toContain("More text.");
  });

  it("changes only the given details, and keeps a title of the person", () => {
    const card = withClean(`${text()}More text.\n`, "2026-12-31T10:00:00.000Z");
    const next = withDetails(card, { name: "$& handbook", start: null, description: undefined });
    const parsed = readFrontMatter(next, { rule: false, markdown: true });
    expect(parsed.data).toEqual({
      type: "folder",
      id: ID,
      name: "$& handbook",
      description: "Decisions of the team",
      clean: "2026-12-31T10:00:00.000Z",
    });
    expect(parsed.body).toContain("# $& handbook\n\nA linked folder.");
    expect(parsed.body).toContain("More text.");
    const own = withDetails(text().replace("# team-notes", "# Start here"), { name: "x" });
    expect(own).toContain("# Start here\n");
    expect(withDetails(text(), {})).toBe(text());
  });

  it("tells a change of the text from a change of the folder", () => {
    const card = text();
    expect(sameFolder(card, card.replace("Decisions", "Plans"))).toBe(true);
    expect(sameFolder(card, card.replace(ID, ID.replace("77", "78")))).toBe(false);
    expect(sameFolder(card, withClean(card, "2026-12-31T10:00:00.000Z"))).toBe(false);
    expect(sameFolder(null, card)).toBe(false);
    expect(sameFolder("# Guide\n", "# Other\n")).toBe(true);
  });
});

describe("the search in linked folders", () => {
  it("finds text with the absolute path, and skips ignored and binary files", async () => {
    const root = join(folder.state, "team-notes");
    for (const [path, content] of Object.entries({
      ".gitignore": "drafts/\n",
      "docs/plan.md": "# Plan\nThe invoice reset runs at night.\n",
      "drafts/x.md": "invoice draft\n",
      ".env": "INVOICE=synthetic\n",
      "image.bin": "invoice\0\0",
    })) {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), content);
    }
    const card = { name: "team-notes" } as FolderCard;
    const hits = await searchFolders(
      [
        { card, folder: root, state: "ready" },
        { card, folder: null, state: "missing" },
        { card, folder: join(folder.state, "none"), state: "ready" },
      ],
      "invoice",
      20,
    );
    expect(hits).toEqual([
      expect.objectContaining({
        path: "team-notes/docs/plan.md",
        line: 2,
        absolute_path: join(root, "docs/plan.md"),
      }),
    ]);
  });
});
