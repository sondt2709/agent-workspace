// The ignore matcher of @aw/core and the real engine give the same result for the same rules
// (openspec knowledge-linked-folders, design decision 8). So the preview shows what syncs.
import { compileIgnores, engineLines, ignoreMatcher } from "@aw/core";
import { generateRules, random, TREE } from "@aw/core/testing";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { readConfigText } from "./config.ts";
import { EngineRest } from "./rest.ts";
import { ensureTestEngine, testNode, type TestNode } from "./testing.ts";

let node: TestNode;
let rest: EngineRest;
let base: string;

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), "aw-ign-"));
  node = await testNode({
    binary: await ensureTestEngine(),
    slug: "macbook-pro",
    role: "local",
    workspace: "acme",
  });
  await node.transport.start();
  const config = readConfigText(await readFile(join(node.home, "sync", "config.xml"), "utf8"));
  rest = new EngineRest({ socket: config.socket!, apiKey: config.apiKey! });
}, 120_000);
afterAll(async () => {
  await node.close();
  await rm(base, { recursive: true, force: true });
});

const EXTRA = [
  ...["q{1}.txt", "[x].txt", "Cert.PEM", "a b.txt", "file1.txt", "filea.txt", ".gitignore"],
  ...["docs/deep/er/b.md", "docs/b.md", "src/.git/config", "src/node_modules/y.js", "x.aw-tmp"],
];
const FILES = [...TREE, ...EXTRA];

const SETS = [
  [],
  ["*.log", "!keep.log"],
  ["/*", "!/src", "!/docs/"],
  [".env*", "/*", "!/conf.d"],
  ["*", "!*/", "!*.md"],
  ["secrets/", "*.log", "!*.md"],
  ["a/*", "!a/a.md"],
  ["**/src", "docs/**/b.md"],
  ["q{1}.txt", "\\[x\\].txt", "a\\ b.txt", "file[0-9].txt"],
  ["*", "!*.md", "!/docs"],
];

let count = 0;
/** The files in the engine index after the first scan with these rules. */
async function indexed(lines: string[]): Promise<string[]> {
  const id = `ignore-${(count += 1)}`;
  const path = join(base, id);
  for (const folder of new Set(FILES.map((f) => dirname(f))))
    await mkdir(join(path, folder), { recursive: true });
  await Promise.all(FILES.map((f) => writeFile(join(path, f), f)));
  await rest.putFolder({
    id,
    label: id,
    path,
    type: "sendreceive",
    devices: [{ deviceID: node.transport.syncId! }],
    fsWatcherEnabled: false,
    rescanIntervalS: 0,
    paused: true,
  });
  await rest.setIgnores(id, lines);
  await rest.putFolder({ ...(await rest.folder(id))!, paused: false });
  await rest.scan(id);
  const found = await Promise.all(
    FILES.map(async (f) => ((await rest.file(id, f)).local === null ? [] : [f])),
  );
  await rest.deleteFolder(id);
  return found.flat().sort();
}

it("gives the same files as the engine", async () => {
  const next = random(7);
  const sets = [...SETS, ...Array.from({ length: 30 }, () => generateRules(next))];
  for (const [i, rules] of sets.entries()) {
    // The generated sets are plain, so that a default rule does not hide a difference.
    const { entries } = compileIgnores({
      gitignore: rules.join("\n"),
      awignore: null,
      plain: i >= SETS.length,
    });
    const matcher = ignoreMatcher(entries);
    expect(await indexed(engineLines(entries)), JSON.stringify(rules)).toEqual(
      FILES.filter((f) => !matcher.ignores(f)).sort(),
    );
  }
}, 120_000);
