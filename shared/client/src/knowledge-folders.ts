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
    /** The largest subfolders, at most 5, each with the rule that ignores it. */
    folders: z.array(
      z.looseObject({
        path: z.string(),
        files: z.int(),
        bytes: z.int(),
        rule: z.string().nullable(),
      }),
    ),
    /** The key files that stay out: the number and at most 20 paths. */
    key_files: z.looseObject({ count: z.int(), paths: z.array(z.string()) }),
    rules: z.array(ignoreWarning),
    /** The file `.awignore` as it is now: an empty text and no hash when it does not exist. */
    ignore: z.looseObject({ text: z.string(), hash: z.string().nullable() }),
    /** The other computers that get the files. */
    computers: z.array(z.string()),
  })
  .meta({ id: "LinkedFolderPreview" });

export const linkedFolderParams = z.object({
  ws: z.string().min(1),
  id: z.string().min(1).max(200),
});
export const folderPathBody = z.object({ path: z.string().min(1).max(4096) });
const ignoreText = z.string().max(256 * 1024);
/** A text in place of the text of `.awignore`. */
export const folderRulesBody = z.object({ ignore: ignoreText.optional() });
export const folderPreviewBody = folderPathBody.extend(folderRulesBody.shape);
/** `path` is a new path for the linked folder. */
export const linkedPreviewBody = folderPreviewBody.partial();
export const folderIgnoreBody = z.object({
  text: ignoreText,
  /** The hash of the text that the person changed. Null: the file did not exist. */
  base: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable(),
});
export const folderLinkBody = folderPathBody.extend({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).default(""),
  /** The file that an agent reads first, relative to the folder. */
  start: z.string().trim().max(500).nullable().optional(),
  project: z.string().min(1).nullable().optional(),
  /** The new text of `.awignore`. */
  ignore: folderIgnoreBody.optional(),
});

/** The fields to change. A field that is not there stays. */
export const folderEditBody = z
  .object({
    name: folderLinkBody.shape.name.optional(),
    description: z.string().trim().max(500).optional(),
    start: folderLinkBody.shape.start.describe("Null removes the start file"),
    project: folderLinkBody.shape.project.describe("Null selects all projects"),
    path: folderPathBody.shape.path.optional().describe("The path on this computer"),
    ignore: folderIgnoreBody.optional().describe("The new text of `.awignore`"),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "Give at least one field",
  });

export type LinkedFolder = z.infer<typeof linkedFolderView>;
export type LinkedFolderList = z.infer<typeof linkedFolderList>;
export type LinkedFolderPreview = z.infer<typeof folderPreviewView>;
export type LinkedFolderComputer = z.infer<typeof computerView>;
export type FolderLinkInput = z.input<typeof folderLinkBody>;
export type FolderEditInput = z.input<typeof folderEditBody>;
export type FolderIgnoreInput = z.input<typeof folderIgnoreBody>;
