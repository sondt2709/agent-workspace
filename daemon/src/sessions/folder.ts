// The folder that a person chose for a session: a task that works in another folder, or an Inbox
// topic with Full access.
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, relative } from "node:path";

/** True when `path` is `root` or a path inside it (no file system call). */
export function within(path: string, root: string): boolean {
  const rel = relative(root, path);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/**
 * Throws when the folder does not exist, is in the AW state folder or in a workspace folder, or
 * holds one of them (openspec session-options).
 */
export async function checkFolder(
  folder: string,
  o: { device: string; home: string; workspaces: readonly string[] },
): Promise<void> {
  const info = await stat(folder).catch(() => null);
  if (!info?.isDirectory()) {
    throw new Error(
      `The folder ${folder} does not exist on ${o.device}. Choose a folder of ${o.device}, or another "Work in"`,
    );
  }
  const real = await realpath(folder).catch(() => folder);
  const homeReal = await realpath(o.home).catch(() => o.home);
  for (const root of [o.home, homeReal, ...o.workspaces]) {
    if (within(folder, root) || within(real, root)) {
      throw new Error(
        `A session cannot work in ${folder}: it is in ${root}, which only awd changes. Choose a folder outside it`,
      );
    }
    // A folder that holds AW_HOME or a workspace folder (the user home, for example) gives the
    // agent the keys and the event logs by a relative path.
    const rootReal = await realpath(root).catch(() => root);
    if (within(root, folder) || within(rootReal, real)) {
      throw new Error(
        `A session cannot work in ${folder}: it holds ${root}, which only awd changes. Choose a folder inside a project, not one that holds ${root}`,
      );
    }
  }
}
