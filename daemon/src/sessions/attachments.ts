// The images of a message on the session device (openspec image-attachments, design D5). A phone
// writes the image and then the event: the log can sync before the image. AW sends the text only
// when each image is here with the sha256 of its record, or after IMAGE_WAIT_MS with the images it
// has. The agent reads each image with its Read tool from the `[AW image <path>]` line.
import type { Clock } from "@aw/core";
import { attachments as attachmentsSchema, type Attachment } from "@aw/schema";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

/** The longest wait for the images of one text: 10 min. */
export const IMAGE_WAIT_MS = 10 * 60 * 1000;

/** The valid records of an event field, or none. */
export function attachmentsOf(value: unknown): Attachment[] {
  const parsed = attachmentsSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

/** The absolute path of an image: `<root>/<folder>/<path>`. */
export function imagePath(root: string, folder: string, image: Attachment): string {
  return join(root, ...folder.split("/"), ...image.path.split("/"));
}

/** One line per image, after the text of the message. */
export function imageLines(root: string, folder: string, images: readonly Attachment[]): string[] {
  return images.map((image) => `[AW image ${imagePath(root, folder, image)}]`);
}

/** The text with one `[AW image …]` line per image. */
export function withImages(text: string, lines: readonly string[]): string {
  if (lines.length === 0) return text;
  return text ? `${text}\n${lines.join("\n")}` : lines.join("\n");
}

/** The name and the device of an image path `artifacts/<device>/<name>`. */
export function imageOrigin(image: Attachment): { device: string; name: string } {
  const [, device = "", ...rest] = image.path.split("/");
  return { device, name: rest.join("/") };
}

export type ImageCheck =
  | { state: "wait" }
  | {
      state: "ready";
      present: Attachment[];
      missing: Attachment[];
      /** True only at the first check after the wait ended with a missing image. */
      gaveUp: boolean;
    };

/** The waits of the texts with images: the first time this device saw each one. */
export class ImageWaits {
  readonly #clock: Clock;
  readonly #since = new Map<string, number>();
  /** The texts whose wait ended with a missing image: they do not wait again. */
  readonly #gaveUp = new Set<string>();
  /** The absolute path and the sha256 of each checked file: a match is read once. */
  readonly #verified = new Set<string>();

  constructor(clock: Clock) {
    this.#clock = clock;
  }

  /**
   * `wait` while an image is missing and the wait is shorter than IMAGE_WAIT_MS; else `ready` with
   * the images that are here and the missing ones. `key` names the text (a delivery id).
   */
  async check(
    key: string,
    root: string,
    folder: string,
    images: readonly Attachment[],
  ): Promise<ImageCheck> {
    const present: Attachment[] = [];
    const missing: Attachment[] = [];
    for (const image of images) {
      ((await this.#here(root, folder, image)) ? present : missing).push(image);
    }
    if (missing.length === 0) {
      this.#since.delete(key);
      return { state: "ready", present, missing, gaveUp: false };
    }
    if (this.#gaveUp.has(key)) return { state: "ready", present, missing, gaveUp: false };
    const now = this.#clock.now();
    const since = this.#since.get(key) ?? now;
    this.#since.set(key, since);
    if (now - since < IMAGE_WAIT_MS) return { state: "wait" };
    this.#since.delete(key);
    this.#gaveUp.add(key);
    return { state: "ready", present, missing, gaveUp: true };
  }

  async #here(root: string, folder: string, image: Attachment): Promise<boolean> {
    const path = imagePath(root, folder, image);
    const key = `${path}\n${image.sha256}`;
    if (this.#verified.has(key)) return true;
    const info = await stat(path).catch(() => null);
    if (!info?.isFile() || info.size !== image.size) return false;
    const bytes = await readFile(path).catch(() => null);
    if (!bytes || createHash("sha256").update(bytes).digest("hex") !== image.sha256) return false;
    this.#verified.add(key);
    return true;
  }
}
