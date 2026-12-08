// The image attachments of a message (openspec image-attachments): the path rule, the magic bytes
// and the records of an event. The limits and the types come from `@aw/client/attachments`; awd
// checks them again.
import {
  ATTACHMENT_TYPES,
  type AttachmentRecord,
  type AttachmentType,
} from "@aw/client/attachments";

/** The path of an attachment in its owner folder: `artifacts/<device>/<name>`. */
export const ATTACHMENT_PATH =
  /^artifacts\/[a-z0-9]+(?:-[a-z0-9]+)*\/[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

export function isAttachmentType(type: string): type is AttachmentType {
  return (ATTACHMENT_TYPES as readonly string[]).includes(type);
}

/** The image type of the first bytes of a file, or null for another format. */
export function sniffImageType(bytes: Uint8Array): AttachmentType | null {
  const starts = (sig: readonly number[], at = 0) =>
    bytes.length >= at + sig.length && sig.every((b, i) => bytes[at + i] === b);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

/** The valid image records of an event field; other values are left out. */
export function attachmentsOf(value: unknown): AttachmentRecord[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (a): a is AttachmentRecord =>
      typeof a === "object" &&
      a !== null &&
      typeof (a as AttachmentRecord).path === "string" &&
      ATTACHMENT_PATH.test((a as AttachmentRecord).path) &&
      typeof (a as AttachmentRecord).type === "string" &&
      isAttachmentType((a as AttachmentRecord).type),
  );
}
