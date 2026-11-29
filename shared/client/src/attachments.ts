// The image limits of a message for the renderer and the local API bodies (openspec
// image-attachments). This module imports no runtime code of @aw/schema: the desktop renderer
// imports it, and @aw/schema reads file URLs at load. A test checks the values against @aw/schema.
import { z } from "zod";

/** The largest image of a message, in bytes: 2.5 MiB. */
export const MAX_ATTACHMENT_BYTES = 2_621_440;
/** The most images of one message. */
export const MAX_ATTACHMENTS = 5;
/** The image types of an attachment. */
export const ATTACHMENT_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export type AttachmentType = (typeof ATTACHMENT_TYPES)[number];

/** One image record of an event: the path in the owner folder, the size, the sha256, the type. */
export interface AttachmentRecord {
  path: string;
  size: number;
  sha256: string;
  type: AttachmentType;
}

/** The upload ids of the images of a message. */
export const attachmentIds = z
  .array(z.uuidv7())
  .max(MAX_ATTACHMENTS)
  .describe("The ids of POST /v1/workspaces/{ws}/attachments. awd moves each image to the task.");
