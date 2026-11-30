import { attachmentType, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS } from "@aw/schema";
import { describe, expect, it } from "vitest";
import * as limits from "./attachments.ts";

describe("image limits of the client", () => {
  it("are the limits of @aw/schema", () => {
    expect(limits.MAX_ATTACHMENT_BYTES).toBe(MAX_ATTACHMENT_BYTES);
    expect(limits.MAX_ATTACHMENTS).toBe(MAX_ATTACHMENTS);
    expect([...limits.ATTACHMENT_TYPES]).toEqual(attachmentType.options);
  });
});
