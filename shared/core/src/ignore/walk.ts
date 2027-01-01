// The files of a linked folder that sync (openspec knowledge-linked-folders): the preview, the
// search and the copies use this walk, so they see the same files as the sync engine.
import type { Dirent } from "node:fs";
import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  compileIgnores,
  type CompiledIgnores,
  type IgnoreMatcher,
  type IgnoreSource,
} from "./rules.ts";

/** The files of the sync engine in a linked folder. They never sync. */
const ENGINE_NAMES =
  /^(?:\.stfolder(?:\..*)?|\.stignore|\.stversions|~syncthing~.*|\.syncthing\..*)$/;
/** The largest ignore file that AW reads. */
const MAX_IGNORE_BYTES = 256 * 1024;
/** Folders that the walk reads at the same time. */
const PARALLEL = 16;

export interface WalkedFile {
  /** Relative to the folder, with `/`. */
  path: string;
  size: number;
}

export interface WalkOptions {
  /** Called for each regular file that syncs. */
  onFile: (file: WalkedFile) => void | Promise<void>;
  /** Called for each regular file that is ignored in a folder that the walk opens. */
  onIgnored?: (path: string) => void | Promise<void>;
  /** True: stop the walk. */
  stop?: () => boolean;
}

/** Walks a folder. It opens no ignored folder and follows no symbolic link. */
export async function walkFolder(
  root: string,
  matcher: IgnoreMatcher,
  options: WalkOptions,
): Promise<void> {
  const queue: string[] = [""];
  const one = async (folder: string): Promise<void> => {
    let entries: Dirent[];
    try {
      entries = await readdir(join(root, folder), { withFileTypes: true });
    } catch (error) {
      // The root must exist. A folder that went away, or that AW cannot read, has no files.
      if (folder === "") throw error;
      return;
    }
    for (const entry of entries) {
      if (options.stop?.()) return;
      if (ENGINE_NAMES.test(entry.name)) continue;
      const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!matcher.skipsFolder(path)) queue.push(path);
      } else if (entry.isFile()) {
        if (matcher.ignores(path)) await options.onIgnored?.(path);
        else {
          const info = await lstat(join(root, path)).catch(() => null);
          if (info?.isFile()) await options.onFile({ path, size: info.size });
        }
      }
    }
  };
  while (queue.length > 0 && !options.stop?.()) {
    await Promise.all(queue.splice(0, PARALLEL).map(one));
  }
}

function checkSize(name: IgnoreSource, bytes: number): void {
  if (bytes > MAX_IGNORE_BYTES) {
    throw new Error(`${name} has more than ${MAX_IGNORE_BYTES / 1024} KiB: make it shorter`);
  }
}

/** The text of an ignore file, or null when it is no regular file. */
export async function readIgnoreText(root: string, name: IgnoreSource): Promise<string | null> {
  const file = join(root, name);
  const info = await lstat(file).catch(() => null);
  if (!info?.isFile()) return null;
  checkSize(name, info.size);
  const text = await readFile(file, "utf8");
  // The file can grow between the 2 calls.
  checkSize(name, Buffer.byteLength(text));
  return text;
}

/**
 * The ignore rules of a linked folder, from the 2 ignore files at its top. `given` is a text in
 * place of the text of `.awignore`.
 */
export async function readIgnores(root: string, given?: string): Promise<CompiledIgnores> {
  if (given !== undefined) checkSize(".awignore", Buffer.byteLength(given));
  const [gitignore, awignore] = await Promise.all([
    readIgnoreText(root, ".gitignore"),
    given ?? readIgnoreText(root, ".awignore"),
  ]);
  return compileIgnores({ gitignore, awignore });
}
