// The contract of the linked folders (openspec knowledge-linked-folders): the replies and the
// bodies of `/v1/workspaces/:ws/knowledge/folders`, for awd and its clients.
import { linkedFolderState } from "@aw/schema";
import { z } from "zod";

const ignoreWarning = z.looseObject({
  file: z.enum([".gitignore", ".awignore"]),
  line: z.int(),
  rule: z.string(),
  reason: z.string(),
});

/** A linked folder on one other computer, from its `health.yaml`. */
const computerView = z.looseObject({
  device: z.string(),
  /** Null when the computer did not write a state for this folder. */
  state: linkedFolderState.nullable(),
  ignored_copies: z.int(),
  ignored_paths: z.array(z.string()),
});

export const linkedFolderView = z
  .looseObject({
    id: z.string(),
    /** The knowledge path of the card. */
    card: z.string(),
    scope: z.enum(["shared", "project"]),
    project: z.string().nullable(),
    name: z.string(),
    description: z.string().nullable(),
    start: z.string().nullable(),
    /** The path on this computer, or null. */
    folder: z.string().nullable(),
    /** This computer linked the folder. */
    origin: z.boolean(),
    state: linkedFolderState,
    error: z.string().nullable(),
    need_items: z.int(),
    need_bytes: z.int(),
    ignored_copies: z.int(),
    ignored_paths: z.array(z.string()),
    /** The rules of the ignore files that AW does not use as written. */
    rules: z.array(ignoreWarning),
    computers: z.array(computerView),
  })
  .meta({ id: "LinkedFolder" });

export const linkedFolderList = z
  .looseObject({
    folders: z.array(linkedFolderView),
    /** The cards that AW does not use. */
    problems: z.array(z.looseObject({ path: z.string(), message: z.string() })),
  })
  .meta({ id: "LinkedFolderList" });

export const folderPreviewView = z
  .looseObject({
    path: z.string(),
    /** The name of the folder, for the field "Name". */
    name: z.string(),
    files: z.int(),
    bytes: z.int(),
    /** The largest subfolders, at most 5. */
    folders: z.array(z.looseObject({ path: z.string(), files: z.int(), bytes: z.int() })),
    /** The key files that stay out: the number and at most 20 paths. */
    key_files: z.looseObject({ count: z.int(), paths: z.array(z.string()) }),
    rules: z.array(ignoreWarning),
    /** The other computers that get the files. */
    computers: z.array(z.string()),
  })
  .meta({ id: "LinkedFolderPreview" });

export const linkedFolderParams = z.object({
  ws: z.string().min(1),
  id: z.string().min(1).max(200),
});
export const folderPathBody = z.object({ path: z.string().min(1).max(4096) });
export const folderLinkBody = folderPathBody.extend({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).default(""),
  /** The file that an agent reads first, relative to the folder. */
  start: z.string().trim().max(500).nullable().optional(),
  project: z.string().min(1).nullable().optional(),
});

export type LinkedFolder = z.infer<typeof linkedFolderView>;
export type LinkedFolderList = z.infer<typeof linkedFolderList>;
export type LinkedFolderPreview = z.infer<typeof folderPreviewView>;
export type LinkedFolderComputer = z.infer<typeof computerView>;
export type FolderLinkInput = z.input<typeof folderLinkBody>;
