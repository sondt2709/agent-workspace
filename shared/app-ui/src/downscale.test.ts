// The downscale rule (openspec image-attachments, design D3), with a fake codec: the size of the
// fake JPEG grows with the pixel count.
import { MAX_ATTACHMENT_BYTES } from "@aw/client/attachments";
import { describe, expect, it, vi } from "vitest";
import {
  downscale,
  ImageError,
  MAX_INPUT_BYTES,
  TOO_LARGE,
  WRONG_TYPE,
  type ImageCodec,
} from "./downscale.ts";

/** A blob of `size` bytes with a type; the content is not read. */
const blob = (size: number, type: string) =>
  ({ size, type, slice: () => new Blob() }) as unknown as Blob;

function fakeCodec(width: number, height: number, bytesPerPixel: number) {
  const sizes: [number, number][] = [];
  const close = vi.fn();
  const codec: ImageCodec = {
    decode: () => Promise.resolve({ width, height, close }),
    encodeJpeg: (_image, w, h) => {
      sizes.push([w, h]);
      return Promise.resolve(blob(Math.round(w * h * bytesPerPixel), "image/jpeg"));
    },
  };
  return { codec, sizes, close };
}

describe("downscale", () => {
  it("sends an image of 2.5 MiB or less as it is", async () => {
    const { codec, sizes } = fakeCodec(800, 600, 1);
    const file = blob(400 * 1024, "image/png");
    const out = await downscale(file, "screen.png", codec);
    expect(out).toEqual({ blob: file, type: "image/png", name: "screen.png" });
    expect(sizes).toEqual([]);
  });

  it("scales a large photo to 4096 px, then by 0.8 until it is at most 2.5 MiB", async () => {
    // 6000 × 4000 px: 4096 × 2731 px gives 2.8 MiB, one step of 0.8 gives 1.8 MiB.
    const { codec, sizes, close } = fakeCodec(6000, 4000, 0.25);
    const out = await downscale(blob(9 * 1024 * 1024, "image/jpeg"), "photo.jpeg", codec);
    expect(sizes[0]).toEqual([4096, 2731]);
    expect(sizes).toHaveLength(2);
    expect(Math.max(...sizes.at(-1)!)).toBeLessThanOrEqual(4096);
    expect(out.blob.size).toBeLessThanOrEqual(MAX_ATTACHMENT_BYTES);
    expect(out.type).toBe("image/jpeg");
    expect(out.name).toBe("photo.jpg");
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("keeps a small large file at its size when the first JPEG fits", async () => {
    const { codec, sizes } = fakeCodec(2000, 1000, 0.5);
    const out = await downscale(blob(3 * 1024 * 1024, "image/png"), "shot.png", codec);
    expect(sizes).toEqual([[2000, 1000]]);
    expect(out.name).toBe("shot.jpg");
  });

  it("refuses an input over 50 MiB and a type that is not an image", async () => {
    const { codec } = fakeCodec(100, 100, 1);
    await expect(downscale(blob(MAX_INPUT_BYTES + 1, "image/png"), "a.png", codec)).rejects.toThrow(
      new ImageError(TOO_LARGE),
    );
    await expect(downscale(blob(100, "application/pdf"), "notes.pdf", codec)).rejects.toThrow(
      new ImageError(WRONG_TYPE),
    );
    await expect(downscale(blob(100, "image/svg+xml"), "a.svg", codec)).rejects.toThrow(WRONG_TYPE);
  });
});
