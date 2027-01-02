// The linked folders with 2 real engines (openspec knowledge-linked-folders). macbook-pro linked
// the folder, ubuntu-01 gets it. Each test goes on from the state of the last one.
import { compileIgnores, engineLines, ignoreMatcher } from "@aw/core";
import type { LinkedFolderSpec } from "@aw/plugin-api";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { pauseMissingFolders, readConfigText } from "./config.ts";
import {
  folderIsGone,
  linkedFolderId,
  linkedState,
  parseLinkedFolderId,
  resolveLinkedCopy,
  versionPath,
} from "./linked.ts";
import { shortId } from "./peers.ts";
import { EngineRest } from "./rest.ts";
import { ensureTestEngine, testNode, waitFor, type TestNode } from "./testing.ts";

const WS = "0193a7c2-5b1e-7c3a-9f20-6d1e2a4b8c01";
const ID = "0193a7c2-5b1e-7c3a-9f20-6d1e2a4b8c77";
const FOLDER = linkedFolderId(WS, ID);
let a: TestNode;
let b: TestNode;
let atA: string;
let atB: string;

const read = (root: string, path: string) =>
  readFile(join(root, path), "utf8").catch((): null => null);
async function write(root: string, path: string, text: string): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), text);
}
const isThere = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  );
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function restOf(node: TestNode): Promise<EngineRest> {
  const config = readConfigText(await readFile(join(node.home, "sync", "config.xml"), "utf8"));
  return new EngineRest({ socket: config.socket!, apiKey: config.apiKey! });
}

function spec(path: string, origin: boolean, awignore: string | null = null): LinkedFolderSpec {
  const { entries } = compileIgnores({ gitignore: null, awignore });
  return { id: ID, path, origin, ignore: engineLines(entries), ...ignoreMatcher(entries) };
}

const peerOf = (node: TestNode) => ({
  device: node.slug,
  sync_id: node.transport.syncId!,
  role: node.role,
  addresses: [`tcp://127.0.0.1:${node.port}`],
});

/** Both computers use the same rules. */
async function rules(awignore: string | null): Promise<void> {
  await a.transport.setLinkedFolders(WS, [spec(atA, true, awignore)]);
  await b.transport.setLinkedFolders(WS, [spec(atB, false, awignore)]);
}

/** The texts of the old versions of a file on a computer. */
async function oldVersions(
  node: TestNode,
  folder: string,
  name: string,
): Promise<(string | null)[]> {
  const at = join(node.home, "sync-versions", FOLDER, folder);
  const names = await readdir(at).catch((): string[] => []);
  return Promise.all(names.filter((n) => n.startsWith(`${name}~`)).map((n) => read(at, n)));
}

async function synced(): Promise<void> {
  await waitFor(
    async () => (await a.transport.syncNow({ timeoutMs: 20_000 })).pending.length === 0,
    30_000,
  );
  await waitFor(
    async () => (await b.transport.syncNow({ timeoutMs: 20_000 })).pending.length === 0,
    30_000,
  );
}

beforeAll(async () => {
  const binary = await ensureTestEngine();
  const order = ["ubuntu-01"];
  [a, b] = await Promise.all([
    testNode({ binary, slug: "macbook-pro", role: "local", workspace: WS, deviceOrder: order }),
    testNode({ binary, slug: "ubuntu-01", role: "remote", workspace: WS, deviceOrder: order }),
  ]);
  atA = join(dirname(a.root), "team-notes");
  atB = join(dirname(b.root), "w-linked", "team-notes");
  await mkdir(atB, { recursive: true });
  await Promise.all([a.transport.start(), b.transport.start()]);
  await a.transport.addWorkspace(WS, a.root);
  await b.transport.addWorkspace(WS, b.root);
  await a.transport.addPeer(peerOf(b));
  await b.transport.addPeer(peerOf(a));
}, 120_000);

afterAll(async () => {
  await Promise.all([a?.close(), b?.close()]);
}, 30_000);

describe("a linked folder on 2 computers", () => {
  it("syncs the files, and an ignored file is never in the index", async () => {
    await write(atA, "README.md", "hello\n");
    await write(atA, "docs/plan.md", "plan\n");
    await write(atA, "docs/private.md", "private\n");
    await write(atA, ".env", "TOKEN=synthetic\n");
    await rules(null);
    await waitFor(async () => (await read(atB, "docs/plan.md")) === "plan\n");
    await synced();
    expect(await isThere(join(atB, ".env"))).toBe(false);
    expect((await (await restOf(a)).file(FOLDER, ".env")).local).toBeNull();
    expect((await a.transport.linkedStatus(WS, ID)).state).toBe("synced");
    expect((await b.transport.linkedStatus(WS, ID)).state).toBe("synced");
  }, 60_000);

  it("syncs an edit of the remote computer into the original folder", async () => {
    await write(atB, "docs/plan.md", "plan of ubuntu-01\n");
    await waitFor(async () => (await read(atA, "docs/plan.md")) === "plan of ubuntu-01\n");
  }, 40_000);

  it("keeps the version of the higher priority, and the other one in the old versions", async () => {
    await synced();
    await Promise.all([a.transport.pause(), b.transport.pause()]);
    await write(atA, "docs/plan.md", "from macbook-pro\n");
    await pause(1500);
    await write(atB, "docs/plan.md", "from ubuntu-01, newer\n");
    await Promise.all([(await restOf(a)).scan(FOLDER), (await restOf(b)).scan(FOLDER)]);
    await Promise.all([a.transport.resume(), b.transport.resume()]);
    // The engine keeps the newer one, AW the one of the local device.
    await waitFor(async () => {
      const texts = [await read(atA, "docs/plan.md"), await read(atB, "docs/plan.md")];
      const names = [...(await readdir(join(atA, "docs"))), ...(await readdir(join(atB, "docs")))];
      return (
        texts.every((t) => t === "from macbook-pro\n") &&
        !names.some((n) => n.includes(".sync-conflict-"))
      );
    }, 50_000);
    const versions = join(a.home, "sync-versions", FOLDER, "docs");
    const kept = await Promise.all((await readdir(versions)).map((name) => read(versions, name)));
    expect(kept).toContain("from ubuntu-01, newer\n");
  }, 90_000);

  it("leaves a conflict copy that no device of AW made", async () => {
    const copy = "docs/plan.sync-conflict-20260101-101500-ABCDEF2.md";
    await write(atA, copy, "of another tool\n");
    await a.transport.sweep();
    expect(await read(atA, copy)).toBe("of another tool\n");
    await rm(join(atA, copy));
  }, 30_000);

  it("names and deletes only the copies of ignored files on the other computer", async () => {
    // A file of ubuntu-01 that never synced, in a folder that a default rule ignores.
    await write(atB, "node_modules/x/index.js", "local\n");
    await write(atA, "old/a.md", "a\n");
    await write(atA, "whole/sub/b.md", "b\n");
    await write(atA, "old/changed.md", "c\n");
    await waitFor(async () => (await read(atB, "old/changed.md")) === "c\n");
    await synced();
    await rules("docs/private.md\nold/\nonly-b.md\nwhole/\n");
    await write(atB, "only-b.md", "never synced\n");
    await write(atB, "old/changed.md", "changed after the rule\n");
    const copies = { paths: ["docs/private.md", "old/a.md", "whole/sub/b.md"], waits: false };
    // With no connection, no computer confirms a copy.
    await a.transport.pause();
    await waitFor(async () => (await b.transport.linkedCopies(WS, ID)).waits, 20_000);
    const scan = vi.spyOn(EngineRest.prototype, "scan");
    expect((await b.transport.linkedCopies(WS, ID)).paths).toEqual([]);
    expect(scan).not.toHaveBeenCalled();
    scan.mockRestore();
    await a.transport.resume();
    await waitFor(async () => !(await b.transport.linkedCopies(WS, ID)).waits, 40_000);
    expect(await b.transport.linkedCopies(WS, ID)).toEqual(copies);
    // The computer that linked the folder never deletes a file.
    expect(await a.transport.deleteLinkedCopies(WS, ID)).toEqual([]);
    expect(await b.transport.deleteLinkedCopies(WS, ID)).toEqual(copies.paths);
    expect(await isThere(join(atB, "docs/private.md"))).toBe(false);
    expect(await oldVersions(b, "docs", "private")).toEqual(["private\n"]);
    expect(await read(atB, "old/changed.md")).toBe("changed after the rule\n");
    expect(await read(atB, "only-b.md")).toBe("never synced\n");
    expect(await read(atB, "node_modules/x/index.js")).toBe("local\n");
    expect(await read(atA, "docs/private.md")).toBe("private\n");
    expect(await read(atA, "old/a.md")).toBe("a\n");
    // `whole/` ignores the files in `whole`, not `whole`: its delete would be an error on macbook-pro.
    expect(await readdir(join(atB, "whole"))).toEqual([]);
    await (await restOf(b)).scan(FOLDER);
    await synced();
    expect((await a.transport.linkedStatus(WS, ID)).state).toBe("synced");
    expect(await read(atA, "whole/sub/b.md")).toBe("b\n");
  }, 120_000);

  it("gets a deleted copy again when a rule includes it, and sends no delete", async () => {
    // The computer with the deleted copy gets the new rule first: the dangerous order.
    await b.transport.setLinkedFolders(WS, [spec(atB, false)]);
    await (await restOf(b)).scan(FOLDER);
    await pause(1500);
    expect(await read(atA, "docs/private.md")).toBe("private\n");
    await a.transport.setLinkedFolders(WS, [spec(atA, true)]);
    await waitFor(async () => (await read(atB, "docs/private.md")) === "private\n", 40_000);
    expect(await read(atA, "docs/private.md")).toBe("private\n");
    expect(await read(atA, "old/a.md")).toBe("a\n");
  }, 60_000);

  it("pauses a folder that goes away, also after a restart, and sends no delete", async () => {
    await synced();
    await rename(atB, `${atB}-moved`);
    await b.transport.setLinkedFolders(WS, [spec(atB, false)]);
    expect((await b.transport.linkedStatus(WS, ID)).state).toBe("missing");
    await b.transport.stop();
    await b.transport.start();
    await pause(1500);
    expect(await isThere(atB)).toBe(false);
    expect((await (await restOf(b)).folder(FOLDER))!.paused).toBe(true);
    expect((await b.transport.linkedStatus(WS, ID)).state).toBe("missing");
    expect(await read(atA, "README.md")).toBe("hello\n");
    // The missing folder of the other computer does not hold Sync now.
    await waitFor(async () => (await a.transport.status())[0]?.inSync, 30_000);
    // The folder is back: the sync goes on.
    await rename(`${atB}-moved`, atB);
    await b.transport.setLinkedFolders(WS, [spec(atB, false)]);
    await write(atA, "README.md", "hello again\n");
    await waitFor(async () => (await read(atB, "README.md")) === "hello again\n", 40_000);
  }, 120_000);

  it("fills an empty folder at a new path, and sends no delete", async () => {
    const next = join(dirname(atB), "team-notes-2");
    await mkdir(next);
    await b.transport.setLinkedFolders(WS, [spec(next, false)]);
    await waitFor(async () => (await read(next, "README.md")) === "hello again\n", 40_000);
    expect(await read(atA, "README.md")).toBe("hello again\n");
    // The files at the old path stay, the files of the engine go.
    const old = await readdir(atB);
    expect(old).toContain("README.md");
    expect(old.filter((name) => name.startsWith(".st"))).toEqual([]);
    atB = next;
  }, 60_000);

  it("keeps the only version when the new folder of the other computer does not have it", async () => {
    await write(atA, "big/one.md", "one\n");
    await waitFor(async () => (await read(atB, "big/one.md")) === "one\n", 40_000);
    await synced();
    const next = join(dirname(atA), "empty");
    await mkdir(next);
    await a.transport.setLinkedFolders(WS, [spec(next, true, "/big/")]);
    // macbook-pro gets the entry from ubuntu-01, and never the file. The rule arrives there later.
    const entry = async () => (await (await restOf(a)).file(FOLDER, "big/one.md")).local;
    await waitFor(async () => (await entry())?.ignored === true, 40_000);
    await b.transport.setLinkedFolders(WS, [spec(atB, false, "/big/")]);
    await waitFor(
      async () => (await b.transport.linkedCopies(WS, ID)).paths.includes("big/one.md"),
      40_000,
    );
    expect(await isThere(join(next, "big/one.md"))).toBe(false);
    await b.transport.deleteLinkedCopies(WS, ID);
    expect(await isThere(join(atB, "big/one.md"))).toBe(false);
    expect(await oldVersions(b, "big", "one")).toEqual(["one\n"]);
    atA = next;
  }, 120_000);

  it("writes the rules of now before the scan at the engine start", async () => {
    await a.transport.stop();
    await write(atA, "late.txt", "ignored while the engine was down\n");
    await a.transport.setLinkedFolders(WS, [spec(atA, true, "late.txt")]);
    await a.transport.start();
    await waitFor(async () => (await a.transport.linkedStatus(WS, ID)).state === "synced", 20_000);
    await (await restOf(a)).scan(FOLDER);
    expect((await (await restOf(a)).file(FOLDER, "late.txt")).local).toBeNull();
    expect(await isThere(join(atB, "late.txt"))).toBe(false);
  }, 60_000);

  it("pauses the folder with its workspace, and keeps it at an engine start", async () => {
    await a.transport.pauseLinkedFolders(WS);
    expect((await a.transport.linkedStatus(WS, ID)).state).toBe("paused");
    expect((await (await restOf(a)).folder(FOLDER))!.paused).toBe(true);
    await a.transport.setLinkedFolders(WS, [spec(atA, true)]);
    expect((await (await restOf(a)).folder(FOLDER))!.paused).toBe(false);
  }, 30_000);

  it("stops at the unlink, keeps the files and removes the files of the engine", async () => {
    await a.transport.setLinkedFolders(WS, []);
    await b.transport.removeWorkspace(WS);
    for (const [node, path] of [
      [a, atA],
      [b, atB],
    ] as const) {
      expect(await (await restOf(node)).folder(FOLDER)).toBeNull();
      const names = await readdir(path);
      expect(names).toContain("README.md");
      expect(names.filter((name) => name.startsWith(".st"))).toEqual([]);
    }
    await write(atA, "README.md", "after the unlink\n");
    await pause(2500);
    expect(await read(atB, "README.md")).toBe("hello again\n");
    expect((await a.transport.linkedStatus(WS, ID)).state).toBe("off");
  }, 40_000);
});

describe("the devices of a linked folder", () => {
  it("does not share it with a phone", async () => {
    const phone = "CLYYKI3-6JVFTIF-CRK4YG6-AE5MVQQ-C2JKFAK-CS45ZZF-4RQXQCT-GNZA4QG";
    const peer = { device: "pixel-9", sync_id: phone, role: "mobile" as const };
    await a.transport.addPeer({ ...peer, addresses: ["dynamic"] });
    await a.transport.setLinkedFolders(WS, [spec(atA, true)]);
    const devices = async (id: string) =>
      (await (await restOf(a)).folder(id))!.devices.map((d) => d.deviceID);
    expect(await devices(FOLDER)).toContain(b.transport.syncId);
    expect(await devices(FOLDER)).not.toContain(phone);
    expect(await devices(`aw-${WS}-knowledge`)).toContain(phone);
    await a.transport.removePeer("pixel-9");
  }, 30_000);
});

describe("the parts of a linked folder", () => {
  it("reads the engine folder id", () => {
    expect(parseLinkedFolderId(FOLDER)).toEqual({ workspace: WS, id: ID });
    expect(parseLinkedFolderId(`aw-${WS}-tasks`)).toBeNull();
    expect(parseLinkedFolderId(`aw-pair-linked-${ID}`)).toBeNull();
  });

  it("gives an old version the name format of the engine", () => {
    expect(versionPath("docs/plan.md", "20261231-101500")).toBe("docs/plan~20261231-101500.md");
    expect(versionPath("Makefile", "20261231-101500")).toBe("Makefile~20261231-101500");
  });

  it("does not say synced before the first index of the other computer", () => {
    const status = { state: "idle", globalFiles: 0, needTotalItems: 0, needBytes: 0 };
    const input = { gone: false, paused: false, origin: false, status };
    expect(linkedState(input)).toBe("syncing");
    expect(linkedState({ ...input, origin: true })).toBe("synced");
    expect(linkedState({ ...input, status: { ...status, error: "no space left" } })).toBe("error");
    expect(linkedState({ ...input, status: null })).toBe("syncing");
  });

  it("counts an empty folder with no marker as gone only for a known folder", async () => {
    const path = join(a.home, "empty");
    await mkdir(path);
    expect(await folderIsGone(path, true)).toBe(true);
    expect(await folderIsGone(path, false)).toBe(false);
    await write(path, "a.md", "a");
    expect(await folderIsGone(path, true)).toBe(false);
    expect(await folderIsGone(join(path, "none"), false)).toBe(true);
  });

  it("pauses each linked folder before the engine starts", async () => {
    const file = join(a.home, "config-test.xml");
    const xml = (id: string, path: string) =>
      `<folder id="${id}" label="x" path="${path}" type="sendreceive"><paused>false</paused></folder>`;
    await writeFile(file, xml(FOLDER, a.home) + xml(`aw-${WS}-tasks`, a.home));
    // The path of both is there, so no id is in the result.
    expect(await pauseMissingFolders(file)).toEqual([]);
    const text = await readFile(file, "utf8");
    expect(text.match(/<paused>true<\/paused>/g)).toHaveLength(1);
    expect(text.indexOf("<paused>true")).toBeLessThan(text.indexOf("-tasks"));
  });

  it("keeps the newer version with 3 computers, because the author is not known", async () => {
    const root = join(a.home, "three");
    const short = shortId("ABCDEFG-AAAAAAA");
    const copy = `plan.sync-conflict-20260101-101500-${short}.md`;
    await write(root, "plan.md", "newer\n");
    await write(root, copy, "older\n");
    const devices = ["macbook-pro", "ubuntu-01", "mac-mini-lab"].map((device, rank) => ({
      device,
      rank,
    }));
    const outcome = await resolveLinkedCopy(copy, {
      root,
      versions: join(a.home, "versions"),
      clock: { now: () => Date.UTC(2026, 11, 31, 10, 15), sleep: () => Promise.resolve() },
      byShortId: () => devices[1]!,
      devices,
      originalModifiedBy: () => Promise.resolve(short),
      elected: () => true,
    });
    expect(outcome.action).toBe("kept_original");
    expect(await read(root, "plan.md")).toBe("newer\n");
    expect(await isThere(join(root, copy))).toBe(false);
    expect(await read(join(a.home, "versions"), "plan~20261231-101500.md")).toBe("older\n");
  });
});
