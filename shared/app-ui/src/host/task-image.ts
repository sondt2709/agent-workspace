// The thumbnails of the thread and the Inbox chat (openspec image-attachments, design D7): main
// reads one image of a message from the workspace folder and gives it to the renderer as a `data:`
// URL. Read only. Only `artifacts/<device>/<name>` of a task folder or of `tasks/inbox/`, only the
// 4 image types by their magic bytes, at most 2.5 MiB, and no symbolic link.
import { MAX_ATTACHMENT_BYTES } from "@aw/client/attachments";
import { lstat, readFile, realpath } from "node:fs/promises";
import { join, sep } from "node:path";
import { ATTACHMENT_PATH, sniffImageType } from "../bridge/attachments.ts";
import { OpenFileError, relativeParts, selectWorkspace } from "./files.ts";

/** The owner folder of an image: a task id (`tasks/<id>/`) or `inbox` (`tasks/inbox/`). */
export const IMAGE_OWNER = /^(inbox|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

export interface TaskImageDeps {
  /** The workspaces of awd: the folder of the workspace. */
  workspaces(): Promise<{ id: string; name: string | null; path: string }[]>;
}

const missing = (error: unknown) =>
  (error as NodeJS.ErrnoException | null)?.code === "ENOENT" ||
  (error as NodeJS.ErrnoException | null)?.code === "ENOTDIR";

/**
 * The checked absolute path of the image `path` of `owner` in the workspace folder `root`, or null
 * when the file is not on this device yet. Else OpenFileError.
 */
export async function taskImagePath(
  root: string,
  owner: string,
  path: string,
): Promise<string | null> {
  if (!IMAGE_OWNER.test(owner)) throw new OpenFileError(`${owner} is not a task or the Inbox`);
  const parts = relativeParts(path);
  if (!ATTACHMENT_PATH.test(path)) {
    throw new OpenFileError(`${path} is not an image of a message`);
  }
  let folder: string;
  try {
    folder = await realpath(join(root, "tasks", owner));
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
  const file = join(folder, ...parts);
  let info;
  try {
    info = await lstat(file);
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
  if (info.isSymbolicLink()) throw new OpenFileError(`${path} is a link, not a file`);
  if (!info.isFile()) throw new OpenFileError(`${path} is not a file`);
  if (info.size > MAX_ATTACHMENT_BYTES) throw new OpenFileError(`${path} is larger than 2.5 MiB`);
  const real = await realpath(file);
  if (real !== file || !real.startsWith(folder + sep)) {
    throw new OpenFileError(`${path} is in a linked folder`);
  }
  return real;
}

/** The image as a `data:` URL, or null when the file did not sync to this device yet. */
export async function taskImage(
  deps: TaskImageDeps,
  ws: string,
  owner: string,
  path: string,
): Promise<string | null> {
  const workspace = selectWorkspace(await deps.workspaces(), ws);
  const file = await taskImagePath(workspace.path, owner, path);
  if (file === null) return null;
  const bytes = await readFile(file);
  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    throw new OpenFileError(`${path} is larger than 2.5 MiB`);
  }
  const type = sniffImageType(bytes);
  if (type === null) throw new OpenFileError(`${path} is not a PNG, JPEG, WebP or GIF image`);
  return `data:${type};base64,${bytes.toString("base64")}`;
}
