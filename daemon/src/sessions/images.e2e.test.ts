// End-to-end test of the images of a phone message (openspec image-attachments, design D5) with
// awd, a real tmux on a private socket, aw-launch and the fake claude: the log of the phone syncs
// before its image, so awd waits; when the image arrives with its sha256, the agent gets the text
// with one `[AW image <path>]` line, and message.human keeps the image record.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { otherDevice } from "../testing.ts";
import { sessionPaths } from "./records.ts";
import { startSessionDaemon, TEST_TMUX, type SessionTestDaemon } from "./testing.ts";

let awd: SessionTestDaemon | null = null;

afterEach(async () => {
  await awd?.close();
  awd = null;
});

const data = (row: { event: unknown }) => (row.event as { data: Record<string, unknown> }).data;
const text = (row: { event: unknown }) => {
  const value = data(row).text;
  return typeof value === "string" ? value : "";
};

const PHOTO = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4096, 3)]);

describe.skipIf(!TEST_TMUX)("images of a message", () => {
  it("waits for the image of a phone message, then delivers the text with its image line", async () => {
    awd = await startSessionDaemon();
    const task = await awd.createTask("reply ready");
    await awd.waitRow(task.id, (r) => r.type === "message.agent" && text(r) === "ready");
    const session = awd.session(task.id);
    const image = {
      path: "artifacts/pixel-9/photo.jpg",
      size: PHOTO.length,
      sha256: createHash("sha256").update(PHOTO).digest("hex"),
      type: "image/jpeg",
    };
    const id = "01a2038e-7f00-7000-8000-0000000000c1";
    await awd.eventFrom("pixel-9", task.id, "message.sent", {
      id,
      text: "Fix this layout",
      to_session: session,
      attachments: [image],
    });
    // The image is not here yet: no delivery after some checks.
    await awd.waitChecks(session, 6);
    const before = await awd.rows(task.id);
    expect(before.some((r) => r.type === "message.human" && data(r).delivery_id === id)).toBe(
      false,
    );
    // The image syncs from the phone.
    const phone = otherDevice(awd.folder, "pixel-9", { role: "mobile" });
    await phone.writeFile(`tasks/${task.id}/${image.path}`, PHOTO);
    const human = await awd.waitRow(
      task.id,
      (r) => r.type === "message.human" && data(r).delivery_id === id,
      30_000,
    );
    const path = join(awd.folder, "tasks", task.id, "artifacts", "pixel-9", "photo.jpg");
    expect(text(human)).toBe(`[AW message ${id} from pixel-9] Fix this layout\n[AW image ${path}]`);
    expect(data(human)).toMatchObject({ attachments: [image] });
    // The agent reads the image with no prompt: the settings allow reads in the task images.
    const settings = JSON.parse(
      await readFile(sessionPaths(awd.home, session).settings, "utf8"),
    ) as {
      permissions: { allow: string[] };
    };
    expect(settings.permissions.allow).toContain(
      `Read(/${join(awd.folder, "tasks", task.id, "artifacts")}/**)`,
    );
  }, 90_000);
});
