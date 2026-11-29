import { FakeClock } from "@aw/core";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { IMAGE_WAIT_MS, imageLines, imageOrigin, ImageWaits, withImages } from "./attachments.ts";

const TASK = "01a2038e-7f00-7000-8000-000000000001";
const BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const IMAGE = {
  path: "artifacts/pixel-9/photo.jpg",
  size: BYTES.length,
  sha256: createHash("sha256").update(BYTES).digest("hex"),
  type: "image/jpeg" as const,
};

let root: string;
let clock: FakeClock;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "aw-images-"));
  clock = new FakeClock();
});
afterEach(() => rm(root, { recursive: true, force: true }));

async function arrive(bytes = BYTES) {
  await mkdir(join(root, "tasks", TASK, "artifacts", "pixel-9"), { recursive: true });
  await writeFile(join(root, "tasks", TASK, "artifacts", "pixel-9", "photo.jpg"), bytes);
}

describe("image lines", () => {
  it("names the absolute path of each image after the text", () => {
    const lines = imageLines("/w", `tasks/${TASK}`, [IMAGE]);
    expect(lines).toEqual([`[AW image /w/tasks/${TASK}/artifacts/pixel-9/photo.jpg]`]);
    expect(withImages("Fix this", lines)).toBe(`Fix this\n${lines[0]}`);
    expect(withImages("", lines)).toBe(lines[0]);
    expect(withImages("Only text", [])).toBe("Only text");
    expect(imageOrigin(IMAGE)).toEqual({ device: "pixel-9", name: "photo.jpg" });
  });
});

describe("ImageWaits", () => {
  it("waits for a missing image, and is ready when it arrives", async () => {
    const waits = new ImageWaits(clock);
    expect(await waits.check("m1", root, `tasks/${TASK}`, [IMAGE])).toEqual({ state: "wait" });
    clock.advance(60_000);
    await arrive();
    expect(await waits.check("m1", root, `tasks/${TASK}`, [IMAGE])).toEqual({
      state: "ready",
      present: [IMAGE],
      missing: [],
      gaveUp: false,
    });
  });

  it("waits while the file has other bytes than its sha256", async () => {
    const waits = new ImageWaits(clock);
    await arrive(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9]));
    expect((await waits.check("m1", root, `tasks/${TASK}`, [IMAGE])).state).toBe("wait");
  });

  it("is ready with the missing image after 10 min", async () => {
    const waits = new ImageWaits(clock);
    expect((await waits.check("m1", root, `tasks/${TASK}`, [IMAGE])).state).toBe("wait");
    clock.advance(IMAGE_WAIT_MS - 1);
    expect((await waits.check("m1", root, `tasks/${TASK}`, [IMAGE])).state).toBe("wait");
    clock.advance(1);
    expect(await waits.check("m1", root, `tasks/${TASK}`, [IMAGE])).toEqual({
      state: "ready",
      present: [],
      missing: [IMAGE],
      gaveUp: true,
    });
    // A retry of the same text does not wait again and gives up only once.
    expect(await waits.check("m1", root, `tasks/${TASK}`, [IMAGE])).toMatchObject({
      state: "ready",
      gaveUp: false,
    });
  });
});
