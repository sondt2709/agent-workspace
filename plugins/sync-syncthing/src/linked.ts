// The engine folders of linked folders (openspec knowledge-linked-folders): the ids, the check of a
// folder that went away, the conflict copies and the copies of ignored files. A linked folder is a
// folder of the person, so this module changes no file that the engine or AW did not make.
import {
  IGNORE_HEADER,
  NotRegularFileError,
  parseConflictCopy,
  refuseLinkedFolders,
  type Clock,
} from "@aw/core";
import type { LinkedCopies, LinkedFolderState } from "@aw/plugin-api";
import { copyFile, lstat, mkdir, readdir, readFile, rename, rm, rmdir } from "node:fs/promises";
import { dirname, join, posix } from "node:path";
import PQueue from "p-queue";
import { decideShared, type Author, type ResolveOutcome } from "./resolver.ts";
import type { EngineFileInfo, EngineFolderStatus } from "./rest.ts";

const LINKED_FOLDER = /^aw-(?!pair-)(.+)-linked-([0-9a-f-]{36})$/;

/** The engine folder id of a linked folder. */
export function linkedFolderId(workspace: string, id: string): string {
  return `aw-${workspace}-linked-${id}`;
}

/** The workspace and the id of an engine folder id, or null when it is not a linked folder. */
export function parseLinkedFolderId(folder: string): { workspace: string; id: string } | null {
  const match = LINKED_FOLDER.exec(folder);
  return match ? { workspace: match[1]!, id: match[2]! } : null;
}

const typeOf = (path: string) =>
  lstat(path).then(
    (info) => (info.isDirectory() ? "folder" : info.isFile() ? "file" : "other"),
    () => null,
  );

/** Files that say nothing about the content of a folder. */
const NO_CONTENT = new Set([".stignore", ".DS_Store"]);

/**
 * True when the folder went away. The engine makes the path of each folder again at its start, so
 * an empty folder with no engine marker counts too (`known`: the engine had this folder before).
 */
export async function folderIsGone(path: string, known: boolean): Promise<boolean> {
  if ((await typeOf(path)) !== "folder") return true;
  if (!known || (await typeOf(join(path, ".stfolder"))) !== null) return false;
  return (await readdir(path)).every((name) => NO_CONTENT.has(name));
}

/** Removes the engine files that AW made in a folder: the marker and an ignore list of AW. */
export async function removeEngineFiles(path: string): Promise<void> {
  if ((await typeOf(path)) !== "folder") return;
  const list = join(path, ".stignore");
  if ((await typeOf(list)) === "file") {
    const text = await readFile(list, "utf8").catch(() => "");
    if (text.startsWith(IGNORE_HEADER)) await rm(list, { force: true });
  }
  const marker = join(path, ".stfolder");
  if ((await typeOf(marker)) !== "folder") return;
  const names = await readdir(marker).catch(() => ["unknown"]);
  if (names.every((name) => /^syncthing-folder-[0-9a-f]+\.txt$/.test(name))) {
    await rm(marker, { recursive: true, force: true });
  }
}

/** The state of a linked folder on this computer, from the engine status. */
export function linkedState(input: {
  gone: boolean;
  paused: boolean;
  /** This computer linked the folder, so it does not wait for files of another computer. */
  origin: boolean;
  status: EngineFolderStatus | null;
}): LinkedFolderState {
  if (input.gone) return "missing";
  if (input.paused) return "paused";
  const { status } = input;
  if (!status) return "syncing";
  if (status.state === "error" || (status.error ?? "") !== "" || (status.pullErrors ?? 0) > 0)
    return "error";
  // Before the first index of the other computer, 0 files are needed and none exist.
  if (!input.origin && status.globalFiles === 0) return "syncing";
  const busy = !["idle", "scanning", "scan-waiting"].includes(status.state);
  return status.needTotalItems > 0 || busy ? "syncing" : "synced";
}

// ---- Conflict copies ----------------------------------------------------------------------------

/** Moves a file, also to another disk. The target is never replaced. */
async function moveAside(from: string, to: string): Promise<void> {
  await mkdir(dirname(to), { recursive: true, mode: 0o700 });
  await rename(from, to).catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== "EXDEV") throw error;
    await copyFile(from, to);
    await rm(from);
  });
}

/** `docs/plan.md` as an old version of the engine: `docs/plan~20261231-101500.md`. */
export function versionPath(path: string, stamp: string): string {
  const { dir, name, ext } = posix.parse(path);
  return posix.join(dir, `${name}~${stamp}${ext}`);
}

/** The path for the old version of a file, in `<AW_HOME>/sync-versions/<folder id>`. */
export function asidePath(versions: string, path: string, clock: Clock): string {
  const stamp = new Date(clock.now())
    .toISOString()
    .slice(0, 19)
    .replaceAll(/[-:]/g, "")
    .replace("T", "-");
  return join(versions, ...versionPath(path, stamp).split("/"));
}

export interface LinkedResolveContext {
  root: string;
  /** The folder for old versions: `<AW_HOME>/sync-versions/<folder id>`. */
  versions: string;
  clock: Clock;
  byShortId: (short: string) => Author | null;
  /** The computers that share the folder, this one included. */
  devices: Author[];
  originalModifiedBy: (path: string) => Promise<string | null>;
  elected: () => boolean;
}

/**
 * Resolves one conflict copy of a linked folder. With 2 computers, the version of the computer with
 * the higher priority stays. Else the author of the copy is not known, and the newer version stays.
 * The other version goes to the old versions. A copy of an unknown device is not of AW: it stays.
 */
export async function resolveLinkedCopy(
  copyPath: string,
  ctx: LinkedResolveContext,
): Promise<ResolveOutcome> {
  const parsed = parseConflictCopy(copyPath);
  if (!parsed)
    return { copy: copyPath, original: copyPath, action: "gone", reason: "not a copy name" };
  const base = { copy: parsed.copy, original: parsed.original };
  const winner = ctx.byShortId(parsed.winner);
  if (!winner)
    return { ...base, action: "left_unknown_path", reason: "no device of AW made this copy" };
  if (!ctx.elected()) {
    return {
      ...base,
      action: "left_not_elected",
      reason: "a device with a higher priority is online",
    };
  }
  const abs = (path: string) => join(ctx.root, ...path.split("/"));
  try {
    await refuseLinkedFolders(ctx.root, parsed.copy);
    await refuseLinkedFolders(ctx.root, parsed.original);
  } catch (error) {
    if (!(error instanceof NotRegularFileError)) throw error;
    return { ...base, action: "left_not_regular", reason: "a link in the path" };
  }
  const [copy, original] = [await typeOf(abs(parsed.copy)), await typeOf(abs(parsed.original))];
  if (copy === null) return { ...base, action: "gone", reason: "the copy is gone" };
  if (copy !== "file" || (original !== null && original !== "file"))
    return { ...base, action: "left_not_regular", reason: "a link or not a regular file" };
  if (original === null) {
    await rename(abs(parsed.copy), abs(parsed.original));
    return { ...base, action: "restored_copy", reason: "the original is gone" };
  }
  const copyAuthor =
    ctx.devices.length === 2 ? (ctx.devices.find((d) => d.device !== winner.device) ?? null) : null;
  const short = await ctx.originalModifiedBy(parsed.original);
  const decision = decideShared({
    copyAuthor,
    originalAuthor: short ? ctx.byShortId(short) : null,
  });
  const aside = asidePath(ctx.versions, parsed.original, ctx.clock);
  if (decision.keep === "copy") {
    await mkdir(dirname(aside), { recursive: true, mode: 0o700 });
    // The original stays in place until the copy replaces it in one step.
    await copyFile(abs(parsed.original), aside);
    await rename(abs(parsed.copy), abs(parsed.original));
    return { ...base, action: "restored_copy", reason: decision.reason };
  }
  await moveAside(abs(parsed.copy), aside);
  return { ...base, action: "kept_original", reason: decision.reason };
}

// ---- Copies of ignored files --------------------------------------------------------------------

/** The most paths that AW asks the engine for. */
const MAX_PROBES = 20_000;

export interface CopyContext {
  root: string;
  ignores: (path: string) => boolean;
  skipsFolder: (path: string) => boolean;
  /** The index entry of the engine for a path. */
  entry: (path: string) => Promise<{ local: EngineFileInfo | null; availability: string[] }>;
}

/**
 * The files that synced before and that a rule ignores now: ignored, on disk, unchanged since the
 * sync, and another computer has the same version in its index. A folder that never synced
 * (`node_modules`) has no index entry, so the walk does not open it. (`old/` ignores the paths in
 * `old`, not `old`.) An ignored entry of another computer does not prove that the file is there.
 */
export async function ignoredCopies(ctx: CopyContext): Promise<LinkedCopies> {
  const copies: string[] = [];
  let waits = false;
  const queue = new PQueue({ concurrency: 8 });
  let probes = 0;
  /** The index entry of a path that synced before, or null. */
  const probe = async (path: string) => {
    probes += 1;
    if (probes > MAX_PROBES) return null;
    const { local, availability } = await ctx.entry(path);
    if (!local || local.deleted === true) return null;
    return {
      ignored: local.ignored === true,
      modified: Date.parse(local.modified ?? ""),
      elsewhere: availability.length > 0,
    };
  };
  const folder = async (path: string, inIgnored: boolean): Promise<void> => {
    const entries = await readdir(join(ctx.root, path), { withFileTypes: true }).catch(() => []);
    const next: Promise<void>[] = [];
    for (const item of entries) {
      const child = path === "" ? item.name : `${path}/${item.name}`;
      if (path === "" && (item.name === ".stfolder" || item.name === ".stignore")) continue;
      if (item.isDirectory()) {
        const ignored = inIgnored || ctx.skipsFolder(child);
        if (ignored && (await queue.add(() => probe(child))) === null) continue;
        next.push(folder(child, ignored));
      } else if (item.isFile() && (inIgnored || ctx.ignores(child))) {
        next.push(
          queue.add(async () => {
            const found = await probe(child);
            if (!found?.ignored) return;
            const info = await lstat(join(ctx.root, child)).catch(() => null);
            // A file that changed after the sync is a file of this computer, not a copy.
            if (!info?.isFile() || Math.abs(info.mtimeMs - found.modified) >= 1) return;
            if (found.elsewhere) copies.push(child);
            else waits = true;
          }),
        );
      }
    }
    await Promise.all(next);
  };
  await folder("", false);
  return { paths: copies.sort(), waits };
}

/**
 * Moves the copies to the old versions, as the engine does for a delete of another computer: a copy
 * can be the only version. Deletes each empty folder that the engine ignores too: the delete of
 * another folder would go to each computer.
 */
export async function deleteCopies(
  root: string,
  copies: string[],
  ignores: (path: string) => boolean,
  aside: (path: string) => string,
): Promise<void> {
  const folders = new Set<string>();
  for (const path of copies) {
    await refuseLinkedFolders(root, path);
    await moveAside(join(root, ...path.split("/")), aside(path));
    for (let at = posix.dirname(path); at !== "."; at = posix.dirname(at)) folders.add(at);
  }
  // The deepest folder first. `rmdir` removes only an empty folder.
  for (const path of [...folders].sort((a, b) => b.length - a.length)) {
    if (ignores(path)) await rmdir(join(root, ...path.split("/"))).catch(() => undefined);
  }
}
