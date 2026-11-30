// The engine log `<AW_HOME>/logs/sync-engine.log` (docs/phase-1.md 6.1): awd writes the output of
// the engine into it, not the engine. So awd removes each relay token first (openspec
// sync-relay-discovery): the engine logs its listen addresses, and an own relay address has the
// token. The file rotates at 10 MB and keeps 3 old files (`.1` to `.3`), as the engine did.
import { appendFileSync, chmodSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";

/** The largest log file before a rotation. */
export const ENGINE_LOG_MAX_BYTES = 10 * 1024 * 1024;
/** The old files that a rotation keeps. */
export const ENGINE_LOG_KEEP = 3;

/** Replaces the value of each `token=` query parameter with `[redacted]`. */
export function redactTokens(text: string): string {
  return text.replace(/([?&]token=)[^&\s"'),;]+/g, "$1[redacted]");
}

export class EngineLog {
  readonly #path: string;
  readonly #maxBytes: number;
  #size = -1;
  /** The end of the last chunk with no newline: a token can go across 2 chunks. */
  #partial = "";

  constructor(path: string, maxBytes = ENGINE_LOG_MAX_BYTES) {
    this.#path = path;
    this.#maxBytes = maxBytes;
  }

  /** Writes a chunk of engine output. Only full lines go to the file. */
  write(chunk: string): void {
    const text = this.#partial + chunk;
    const end = text.lastIndexOf("\n");
    if (end < 0) {
      // A line with no newline after 64 KiB is written anyway.
      if (text.length < 65_536) {
        this.#partial = text;
        return;
      }
      this.#partial = "";
      this.#append(`${text}\n`);
      return;
    }
    this.#partial = text.slice(end + 1);
    this.#append(text.slice(0, end + 1));
  }

  /** Writes the rest of the output (the engine exited). */
  flush(): void {
    if (this.#partial === "") return;
    const rest = this.#partial;
    this.#partial = "";
    this.#append(`${rest}\n`);
  }

  #append(lines: string): void {
    const text = redactTokens(lines);
    const bytes = Buffer.byteLength(text);
    try {
      if (this.#size < 0) {
        mkdirSync(dirname(this.#path), { recursive: true, mode: 0o700 });
        this.#size = sizeOf(this.#path);
        // A file of an older engine can have another mode.
        if (this.#size > 0) chmodSync(this.#path, 0o600);
      }
      if (this.#size > 0 && this.#size + bytes > this.#maxBytes) this.#rotate();
      appendFileSync(this.#path, text, { mode: 0o600 });
      this.#size += bytes;
    } catch {
      // A full disk or a removed folder: the engine keeps running with no log line.
      this.#size = -1;
    }
  }

  #rotate(): void {
    rmSync(`${this.#path}.${ENGINE_LOG_KEEP}`, { force: true });
    for (let i = ENGINE_LOG_KEEP - 1; i >= 1; i--) {
      try {
        renameSync(`${this.#path}.${i}`, `${this.#path}.${i + 1}`);
      } catch {
        // No old file with this number.
      }
    }
    renameSync(this.#path, `${this.#path}.1`);
    this.#size = 0;
  }
}

function sizeOf(path: string): number {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
}
