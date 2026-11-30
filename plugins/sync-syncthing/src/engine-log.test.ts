// The engine log that awd writes (openspec sync-relay-discovery): no relay token, rotation.
import { chmod, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { EngineLog, redactTokens } from "./engine-log.ts";

const RELAY =
  "relay://203.0.113.10:22067/?id=AAAAAAA-BBBBBBB-CCCCCCC-DDDDDDD-EEEEEEE-FFFFFFF-GGGGGGG-HHHHHHH";
let dir = "";
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = "";
});

describe("redactTokens", () => {
  it("replaces each token value and keeps the rest of the line", () => {
    expect(
      redactTokens(`Relay listener starting (id=${RELAY}&token=test-relay-token-0001 log.pkg=x)`),
    ).toBe(`Relay listener starting (id=${RELAY}&token=[redacted] log.pkg=x)`);
    expect(redactTokens("relay://h:1/?token=abc&id=X")).toBe("relay://h:1/?token=[redacted]&id=X");
    expect(redactTokens("no token here")).toBe("no token here");
  });
});

describe("EngineLog", () => {
  it("redacts a token that goes across 2 chunks", async () => {
    dir = await mkdtemp(join(tmpdir(), "aw-englog-"));
    const path = join(dir, "logs", "sync-engine.log");
    const log = new EngineLog(path);
    log.write(`INF Relay listener starting (id=${RELAY}&token=test-relay`);
    log.write("-token-0001)\nINF next line\npartial");
    log.flush();
    const text = await readFile(path, "utf8");
    expect(text).not.toContain("test-relay-token-0001");
    expect(text).toBe(
      `INF Relay listener starting (id=${RELAY}&token=[redacted])\nINF next line\npartial\n`,
    );
  });

  it("rotates at the size limit and keeps 3 old files", async () => {
    dir = await mkdtemp(join(tmpdir(), "aw-englog-"));
    const path = join(dir, "sync-engine.log");
    const log = new EngineLog(path, 100);
    for (let i = 0; i < 6; i++) log.write(`${String(i).repeat(60)}\n`);
    expect(await readFile(path, "utf8")).toBe(`${"5".repeat(60)}\n`);
    expect(await readFile(`${path}.1`, "utf8")).toBe(`${"4".repeat(60)}\n`);
    expect(await readFile(`${path}.3`, "utf8")).toBe(`${"2".repeat(60)}\n`);
    await expect(readFile(`${path}.4`, "utf8")).rejects.toThrow(/ENOENT/);
  });

  it("sets mode 0600 on the log file of an older engine", async () => {
    dir = await mkdtemp(join(tmpdir(), "aw-englog-"));
    const path = join(dir, "sync-engine.log");
    await writeFile(path, "old line\n");
    await chmod(path, 0o664);
    new EngineLog(path).write("new line\n");
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await readFile(path, "utf8")).toBe("old line\nnew line\n");
  });
});
