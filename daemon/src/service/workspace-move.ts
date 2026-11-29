// The file move of "Move folder" and its journal (openspec workspace-move). A move on the same
// disk is one rename. A move to another disk copies the folder to `<target>.aw-moving` with the
// file times kept, checks the copy, renames it to the target, and removes the old folder. The
// journal `<AW_HOME>/moves/<workspace id>.json` lets the next start of awd finish or roll back a
// move that stopped. The write journal of the engine (`<AW_HOME>/journal/`) is another folder.
import { writeFileAtomic } from "@aw/core";
import { cp, lstat, mkdir, readdir, readFile, rename, rm, rmdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { checkWorkspaceFolder } from "./workspace-folder.ts";

/** The steps of a move, in order. Each step is in the journal before awd does it. */
export type MoveStep = "moving" | "copied" | "moved";

export interface MoveJournal {
  kind: "aw-move";
  v: 1;
  id: string;
  from: string;
  to: string;
  step: MoveStep;
}

/** The functions of the file system that a test replaces (a rename that gives EXDEV). */
export interface MoveFs {
  rename: (from: string, to: string) => Promise<void>;
  /** The copy to another disk (default `fs.cp`): a test makes it fail in the middle. */
  cp?: typeof cp;
}

const realFs: MoveFs = { rename };

export const movesDir = (home: string) => join(home, "moves");
export const journalFile = (home: string, id: string) => join(movesDir(home), `${id}.json`);
/** The folder of a copy to another disk before it is complete. */
export const copyFolder = (to: string) => `${to}.aw-moving`;

export async function writeJournal(home: string, journal: MoveJournal): Promise<void> {
  await mkdir(movesDir(home), { recursive: true, mode: 0o700 });
  await writeFileAtomic(journalFile(home, journal.id), `${JSON.stringify(journal)}\n`, {
    mode: 0o600,
  });
}

export async function removeJournal(home: string, id: string): Promise<void> {
  await rm(journalFile(home, id), { force: true });
}

/** The journals of the moves that did not end. A file that is not valid is skipped. */
export async function readJournals(home: string): Promise<MoveJournal[]> {
  const names = await readdir(movesDir(home)).catch(() => [] as string[]);
  const list: MoveJournal[] = [];
  for (const name of names.filter((n) => n.endsWith(".json"))) {
    try {
      const value = JSON.parse(await readFile(join(movesDir(home), name), "utf8")) as MoveJournal;
      if (value.kind === "aw-move" && typeof value.id === "string") list.push(value);
    } catch {
      // A partial journal: the atomic write makes it rare. The folder check opens the workspace.
    }
  }
  return list;
}

/** Each file, folder and link below `root`, with the size of each file. */
async function tree(root: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const rel of await readdir(root, { recursive: true })) {
    const info = await lstat(join(root, rel));
    const type = info.isDirectory() ? "dir" : info.isSymbolicLink() ? "link" : "file";
    out.set(rel, type === "file" ? `file:${info.size}` : type);
  }
  return out;
}

/** Throws when the copy does not have each entry of the source with the same type and size. */
async function checkCopy(from: string, copy: string): Promise<void> {
  const [source, target] = await Promise.all([tree(from), tree(copy)]);
  for (const [rel, kind] of source) {
    if (target.get(rel) !== kind) {
      throw new Error(
        `The copy of ${join(from, rel)} is not complete (${target.get(rel) ?? "missing"})`,
      );
    }
  }
}

/** Removes the target when it is an empty folder (or only `.DS_Store`): a rename needs the name. */
async function clearEmptyTarget(to: string): Promise<void> {
  const names = await readdir(to).catch(() => null);
  if (names === null) return;
  if (names.some((n) => n !== ".DS_Store")) throw new Error(`The folder ${to} is not empty`);
  await rm(join(to, ".DS_Store"), { force: true });
  await rmdir(to);
}

/**
 * Moves the workspace folder `from` to `to`, and writes each step in the journal first. The
 * caller paused the engine folders and closed the workspace. A failed copy removes the partial
 * copy and keeps `from`.
 */
export async function moveFolder(
  home: string,
  journal: Omit<MoveJournal, "step" | "kind" | "v">,
  fs: MoveFs = realFs,
): Promise<{ crossDevice: boolean }> {
  const { from, to } = journal;
  const step = (s: MoveStep) => writeJournal(home, { kind: "aw-move", v: 1, ...journal, step: s });
  await step("moving");
  await clearEmptyTarget(to);
  try {
    await fs.rename(from, to);
    await step("moved");
    return { crossDevice: false };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
  }
  const copy = copyFolder(to);
  await rm(copy, { recursive: true, force: true });
  try {
    await (fs.cp ?? cp)(from, copy, {
      recursive: true,
      preserveTimestamps: true,
      errorOnExist: true,
      force: false,
      verbatimSymlinks: true,
    });
    await checkCopy(from, copy);
  } catch (error) {
    await rm(copy, { recursive: true, force: true });
    throw error;
  }
  await step("copied");
  await fs.rename(copy, to);
  await step("moved");
  await removeOld(from, journal.id);
  return { crossDevice: true };
}

/** Removes the old folder of a copy, only when it is still the folder of this workspace. */
async function removeOld(from: string, id: string): Promise<void> {
  if ((await checkWorkspaceFolder(from, id).catch(() => null)) !== null) return;
  await rm(from, { recursive: true, force: true });
}

/** What the recovery at the start of awd did with a journal. */
export type Recovery = { result: "finished"; to: string } | { result: "rolled_back"; from: string };

/**
 * Finishes or rolls back a move that stopped (openspec workspace-move). Before "copied", the old
 * folder stays when it is valid. From "copied", the copy is complete: awd renames it into place
 * and removes the old folder. It removes the journal at the end.
 */
export async function recoverMove(home: string, journal: MoveJournal): Promise<Recovery> {
  const { id, from, to } = journal;
  const valid = async (path: string) =>
    (await checkWorkspaceFolder(path, id).catch(() => null)) === null;
  let recovery: Recovery;
  if (journal.step === "moving") {
    if (await valid(from)) {
      await rm(copyFolder(to), { recursive: true, force: true });
      recovery = { result: "rolled_back", from };
    } else {
      // The rename of the same disk ended before the journal had "moved".
      recovery = (await valid(to)) ? { result: "finished", to } : { result: "rolled_back", from };
    }
  } else {
    if (journal.step === "copied" && !(await valid(to)) && (await valid(copyFolder(to)))) {
      await rename(copyFolder(to), to);
    }
    if (await valid(to)) {
      if (relative(from, to) !== "") await removeOld(from, id);
      recovery = { result: "finished", to };
    } else recovery = { result: "rolled_back", from };
  }
  await removeJournal(home, id);
  return recovery;
}
