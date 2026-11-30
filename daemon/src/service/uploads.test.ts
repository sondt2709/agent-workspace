import { FakeClock } from "@aw/core";
import { MAX_ATTACHMENT_BYTES } from "@aw/schema";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ServiceError } from "./errors.ts";
import { imageTypeOf, safeAttachmentName, UploadStore } from "./uploads.ts";

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64),
]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const GIF = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(64)]);
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.alloc(4),
  Buffer.from("WEBP"),
  Buffer.alloc(64),
]);

describe("imageTypeOf", () => {
  it("finds the type by the magic bytes", () => {
    expect(imageTypeOf(PNG)).toBe("image/png");
    expect(imageTypeOf(JPEG)).toBe("image/jpeg");
    expect(imageTypeOf(GIF)).toBe("image/gif");
    expect(imageTypeOf(WEBP)).toBe("image/webp");
    expect(imageTypeOf(Buffer.from("hello, this is text"))).toBeNull();
  });
});

describe("safeAttachmentName", () => {
  it("keeps a safe name and replaces the other characters", () => {
    expect(safeAttachmentName("screen.png", "image/png")).toBe("screen.png");
    expect(safeAttachmentName("Ảnh chụp màn hình 1.PNG", "image/png")).toBe(
      "_nh_ch_p_m_n_h_nh_1.PNG",
    );
    expect(safeAttachmentName("..hidden", "image/gif")).toBe("hidden.gif");
    expect(safeAttachmentName("", "image/jpeg")).toBe("image.jpg");
    expect(safeAttachmentName("photo", "image/webp")).toBe("photo.webp");
    expect(safeAttachmentName("a".repeat(300) + ".png", "image/png").length).toBeLessThanOrEqual(
      100,
    );
  });
});

describe("UploadStore", () => {
  let dir: string;
  let clock: FakeClock;
  let store: UploadStore;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "aw-uploads-"));
    clock = new FakeClock();
    store = new UploadStore(dir, clock);
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("keeps an image until the discard", async () => {
    const put = await store.put(PNG, "image/png", "screen.png");
    expect(put).toMatchObject({
      size: PNG.length,
      sha256: createHash("sha256").update(PNG).digest("hex"),
      type: "image/png",
    });
    const taken = await store.read(put.upload);
    expect(taken.name).toBe("screen.png");
    expect(Buffer.compare(Buffer.from(taken.bytes), PNG)).toBe(0);
    await store.discard(put.upload);
    await expect(store.read(put.upload)).rejects.toThrow(/unknown or expired/);
  });

  it("refuses bytes that are not the given type", async () => {
    const error = await store
      .put(Buffer.from("plain text, not a picture"), "image/png", "a.png")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceError);
    expect((error as ServiceError).message).toBe("Not a PNG image");
  });

  it("refuses a type that is not an image type", async () => {
    await expect(store.put(PNG, "application/pdf", "a.pdf")).rejects.toThrow(
      "Only PNG, JPEG, WebP or GIF images",
    );
  });

  it("refuses an image over 2.5 MiB", async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(MAX_ATTACHMENT_BYTES)]);
    await expect(store.put(big, "image/png", "big.png")).rejects.toThrow(/larger than 2.5 MiB/);
  });

  it("refuses an id that is not an upload id", async () => {
    await expect(store.read("../../etc/passwd")).rejects.toThrow(/unknown or expired/);
  });

  it("removes an upload after 1 h", async () => {
    const put = await store.put(JPEG, "image/jpeg", "a.jpg");
    clock.advance(60 * 60 * 1000 + 1);
    await store.prune();
    expect(await readdir(join(dir, "uploads"))).toEqual([]);
    await expect(store.read(put.upload)).rejects.toThrow(/unknown or expired/);
  });

  it("keeps a new upload at prune", async () => {
    const put = await store.put(GIF, "image/gif", "a.gif");
    clock.advance(59 * 60 * 1000);
    await store.prune();
    expect((await store.read(put.upload)).type).toBe("image/gif");
  });
});
