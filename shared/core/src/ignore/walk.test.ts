// The walk of a linked folder (openspec knowledge-linked-folders, design decision 8).
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { ignoreMatcher } from "./rules.ts";
import { readIgnores, walkFolder } from "./walk.ts";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "aw-walk-"));
});
afterEach(() => rm(root, { recursive: true, force: true }));

async function write(files: Record<string, string>): Promise<void> {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
}

async function walk(stop?: () => boolean) {
  const files: string[] = [];
  const ignored: string[] = [];
  const matcher = ignoreMatcher((await readIgnores(root)).entries);
  await walkFolder(root, matcher, {
    onFile: (file) => void files.push(file.path),
    onIgnored: (path) => void ignored.push(path),
    ...(stop ? { stop } : {}),
  });
  return { files: files.sort(), ignored: ignored.sort() };
}

it("gives the files that sync, and does not open an ignored folder", async () => {
  await write({
    ".gitignore": "*.log\n",
    "README.md": "1",
    "docs/plan.md": "22",
    "docs/x.log": "3",
    "node_modules/a/index.js": "4",
    "node_modules/b/index.js": "5",
  });
  const { files, ignored } = await walk();
  expect(files).toEqual([".gitignore", "README.md", "docs/plan.md"]);
  // An ignored folder is not opened, so its files are not named.
  expect(ignored).toEqual(["docs/x.log"]);
});

it("does not follow a symbolic link", async () => {
  await write({ "a.md": "a" });
  await symlink(tmpdir(), join(root, "link"));
  expect((await walk()).files.filter((p) => p.startsWith("link/"))).toEqual([]);
});

it("does not list the files of the sync engine", async () => {
  await write({ "a.md": "a", ".stignore": "x", ".stfolder/marker": "x" });
  expect(await walk()).toEqual({ files: ["a.md"], ignored: [] });
});

it("stops when the caller asks for it", async () => {
  await write({ "a.md": "a", "b/b.md": "b" });
  expect((await walk(() => true)).files).toEqual([]);
});

it("refuses a very large ignore file", async () => {
  await write({ ".awignore": "a\n".repeat(200_000) });
  await expect(readIgnores(root)).rejects.toThrow(".awignore has more than 256 KiB");
});
