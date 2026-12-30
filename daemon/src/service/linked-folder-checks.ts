// The folders that AW refuses to link (openspec knowledge-linked-folders, design decision 9). Code
// goes through git, a folder has one sync tool, and AW never syncs its own folders in a folder.
import { IGNORE_HEADER } from "@aw/core";
import { constants } from "node:fs";
import { access, lstat, mkdir, readdir, readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { invalid, ServiceError } from "./errors.ts";
import { isInside, MAX_SUFFIX, realOf, workspaceAt } from "./workspace-folder.ts";

export interface LinkCheckContext {
  /** The state folder (AW_HOME). */
  home: string;
  /** The home folder of the user. */
  userHome: string;
  /** The registered workspace folders and the folders of open joins. */
  workspaces: string[];
  /** The other linked folders of this device. */
  linked: string[];
}

const typeOf = (path: string) =>
  lstat(path).then(
    (info) =>
      info.isSymbolicLink()
        ? "link"
        : info.isDirectory()
          ? "folder"
          : info.isFile()
            ? "file"
            : "other",
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
      throw new ServiceError("refused", `AW cannot read ${path}: ${error.message}`);
    },
  );

const refuse = (message: string) => new ServiceError("conflict", message);

/** Throws when AW cannot link the folder. Returns its path, normalized. */
export async function checkLinkedFolder(given: string, context: LinkCheckContext): Promise<string> {
  if (!isAbsolute(given)) throw invalid(`Give an absolute path, not ${given}`);
  const path = resolve(given);
  const type = await typeOf(path);
  if (type === null) throw invalid(`The folder ${path} does not exist`);
  if (type === "link") {
    const target = await realpath(path).catch(() => null);
    throw refuse(
      `${path} is a symbolic link: give the real folder${target === null ? "" : ` ${target}`}`,
    );
  }
  if (type !== "folder") throw invalid(`${path} is not a folder`);
  const open = constants.R_OK | constants.W_OK | constants.X_OK;
  const allowed = await access(path, open).then(
    () => true,
    () => false,
  );
  if (!allowed) throw new ServiceError("refused", `AW cannot read and write in ${path}`);

  const real = await realOf(path);
  const around = async (other: string) => {
    const place = await realOf(other);
    return isInside(real, place) || isInside(place, real);
  };
  if (isInside(await realOf(context.userHome), real)) {
    throw refuse(`${path} is your home folder or holds it: choose a folder in it`);
  }
  if (await around(context.home)) {
    throw refuse(`${path} is in the AW state folder ${context.home} or holds it`);
  }
  for (const root of context.workspaces) {
    if (await around(root)) throw refuse(`${path} is in the workspace folder ${root} or holds it`);
  }
  for (const other of context.linked) {
    if (await around(other)) throw refuse(`${path} is in the linked folder ${other} or holds it`);
  }
  // A workspace folder that this device did not register.
  for (let at = real; ; at = dirname(at)) {
    if ((await workspaceAt(at).catch(() => null)) !== null)
      throw refuse(`${path} is in the workspace folder ${at}`);
    if (dirname(at) === at) break;
  }

  const git = await typeOf(join(path, ".git"));
  if (git === "file" || git === "link") {
    throw refuse(`${path} is a git worktree: code syncs through git. Choose a folder with notes`);
  }
  if (git === "folder") {
    const config = await readFile(join(path, ".git", "config"), "utf8").catch(() => "");
    if (/^\s*\[remote\s/m.test(config)) {
      throw refuse(
        `${path} is a git repository with a remote: code syncs through git. Choose a folder with notes`,
      );
    }
  }
  const list = await readFile(join(path, ".stignore"), "utf8").catch(() => null);
  const ours = list?.startsWith(IGNORE_HEADER) === true;
  if (!ours && (list !== null || (await typeOf(join(path, ".stfolder"))) !== null)) {
    throw refuse(`${path} syncs with another Syncthing: 2 sync tools in one folder lose changes`);
  }
  return path;
}

/**
 * Makes the folder of a linked folder that another computer linked: `<workspace folder>-linked/<name>`,
 * or `<name>-aw1` to `-aw99` when that folder has files. A folder in `used` belongs to another card.
 */
export async function makeDefaultFolder(
  root: string,
  name: string,
  used: readonly string[],
): Promise<string> {
  const parent = `${root}-linked`;
  await mkdir(parent, { recursive: true });
  for (let n = 0; n <= MAX_SUFFIX; n += 1) {
    const path = join(parent, n === 0 ? name : `${name}-aw${n}`);
    if (used.includes(path)) continue;
    const type = await typeOf(path);
    if (type === null) {
      await mkdir(path);
      return path;
    }
    if (type !== "folder") continue;
    if ((await readdir(path)).every((entry) => entry === ".DS_Store")) return path;
  }
  throw refuse(`${join(parent, name)} and its names up to -aw${MAX_SUFFIX} are in use`);
}
