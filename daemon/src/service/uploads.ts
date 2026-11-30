// The images that a person attaches on this device (openspec image-attachments, design D2). The
// desktop posts the bytes before the send; create task, send message and Inbox ask then move each
// upload into the owner folder. An upload is not synced: it is in `<AW_HOME>/uploads/`, and awd
// removes it after 1 h.
import type { Clock } from "@aw/core";
import { attachmentType, MAX_ATTACHMENT_BYTES, newId, type AttachmentType } from "@aw/schema";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { invalid } from "./errors.ts";

/** An upload older than this is removed: 1 h. */
export const UPLOAD_TTL_MS = 60 * 60 * 1000;

const LABEL: Record<AttachmentType, string> = {
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/webp": "WebP",
  "image/gif": "GIF",
};
const EXTENSION: Record<AttachmentType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};
const UPLOAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** The image type of the bytes by their magic bytes, or null. */
export function imageTypeOf(bytes: Uint8Array): AttachmentType | null {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return "image/png";
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  const head = b.subarray(0, 12).toString("latin1");
  if (head.startsWith("GIF87a") || head.startsWith("GIF89a")) return "image/gif";
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return "image/webp";
  return null;
}

/**
 * The file name of an attachment: only `[A-Za-z0-9._-]`, no leading dot, at most 100 characters,
 * and an extension of the type when the name has none.
 */
export function safeAttachmentName(name: string, type: AttachmentType): string {
  let safe = name.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "");
  if (!safe) safe = "image";
  if (!/\.[A-Za-z0-9]+$/.test(safe)) safe = `${safe}.${EXTENSION[type]}`;
  if (safe.length > 100) {
    const dot = safe.lastIndexOf(".");
    const ext = safe.slice(dot);
    safe = `${safe.slice(0, 100 - ext.length)}${ext}`;
  }
  return safe;
}

export interface UploadReceipt {
  upload: string;
  size: number;
  sha256: string;
  type: AttachmentType;
}

export interface TakenUpload {
  name: string;
  type: AttachmentType;
  bytes: Uint8Array;
}

interface UploadMeta {
  name: string;
  type: AttachmentType;
  at: number;
}

export class UploadStore {
  readonly #dir: string;
  readonly #clock: Clock;

  constructor(stateDir: string, clock: Clock) {
    this.#dir = join(stateDir, "uploads");
    this.#clock = clock;
  }

  /** Checks and keeps one image. */
  async put(bytes: Uint8Array, type: string, name: string): Promise<UploadReceipt> {
    const parsed = attachmentType.safeParse(type);
    if (!parsed.success) {
      throw invalid("Only PNG, JPEG, WebP or GIF images", [{ path: "type", message: type }]);
    }
    const kind = parsed.data;
    if (bytes.byteLength > MAX_ATTACHMENT_BYTES) {
      throw invalid("The image is larger than 2.5 MiB", [{ path: "body", message: "too large" }]);
    }
    if (bytes.byteLength === 0 || imageTypeOf(bytes) !== kind) {
      throw invalid(`Not a ${LABEL[kind]} image`, [{ path: "body", message: "magic bytes" }]);
    }
    await mkdir(this.#dir, { recursive: true, mode: 0o700 });
    await this.prune();
    const upload = newId(this.#clock);
    const meta: UploadMeta = {
      name: safeAttachmentName(name, kind),
      type: kind,
      at: this.#clock.now(),
    };
    await writeFile(join(this.#dir, `${upload}.bin`), bytes, { mode: 0o600 });
    await writeFile(join(this.#dir, `${upload}.json`), JSON.stringify(meta), { mode: 0o600 });
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    return { upload, size: bytes.byteLength, sha256, type: kind };
  }

  /** Reads one upload. An unknown or expired id gives invalid_input. */
  async read(upload: string): Promise<TakenUpload> {
    const meta = UPLOAD_ID.test(upload) ? await this.#meta(upload) : null;
    if (!meta || this.#expired(meta)) {
      throw invalid(`The upload ${upload} is unknown or expired. Attach the image again.`, [
        { path: "attachments", message: "unknown upload" },
      ]);
    }
    const bytes = await readFile(join(this.#dir, `${upload}.bin`));
    return { name: meta.name, type: meta.type, bytes };
  }

  /** Removes one upload after its move. */
  discard(upload: string): Promise<void> {
    return UPLOAD_ID.test(upload) ? this.#remove(upload) : Promise.resolve();
  }

  /** Removes each upload older than 1 h. */
  async prune(): Promise<void> {
    const names = await readdir(this.#dir).catch(() => [] as string[]);
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      const upload = name.slice(0, -5);
      const meta = await this.#meta(upload);
      if (!meta || this.#expired(meta)) await this.#remove(upload);
    }
  }

  async #meta(upload: string): Promise<UploadMeta | null> {
    try {
      return JSON.parse(await readFile(join(this.#dir, `${upload}.json`), "utf8")) as UploadMeta;
    } catch {
      return null;
    }
  }

  #expired(meta: UploadMeta): boolean {
    return this.#clock.now() - meta.at > UPLOAD_TTL_MS;
  }

  async #remove(upload: string): Promise<void> {
    await rm(join(this.#dir, `${upload}.bin`), { force: true });
    await rm(join(this.#dir, `${upload}.json`), { force: true });
  }
}
