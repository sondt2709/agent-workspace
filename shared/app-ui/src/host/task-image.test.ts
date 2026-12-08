// The image of a message for a thumbnail (openspec image-attachments): only an image file in
// `artifacts/` of a task or of the Inbox, by its magic bytes, at most 2.5 MiB, never a link.
import { MAX_ATTACHMENT_BYTES } from "@aw/client/attachments";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sniffImageType } from "../bridge/attachments.ts";
import { dispatchCall, type CallClient, type CallDeps } from "./calls.ts";
import { OpenFileError } from "./files.ts";
import { taskImage, taskImagePath } from "./task-image.ts";

const TASK = "01a20800-0000-7000-8000-000000000001";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "aw-task-image-"));
  const dir = join(root, "tasks", TASK, "artifacts", "macbook-pro");
  await mkdir(dir, { recursive: true });
  await mkdir(join(root, "tasks", "inbox", "artifacts", "pixel-9"), { recursive: true });
  await writeFile(join(dir, "screen.png"), PNG);
  await writeFile(join(dir, "notes.png"), "not an image");
  await writeFile(join(dir, "big.png"), Buffer.alloc(MAX_ATTACHMENT_BYTES + 1));
  await writeFile(join(root, "tasks", "inbox", "artifacts", "pixel-9", "photo.jpg"), PNG);
  await writeFile(join(root, "secret.png"), PNG);
  await symlink(join(root, "secret.png"), join(dir, "link.png"));
  await mkdir(join(root, "elsewhere"), { recursive: true });
  await writeFile(join(root, "elsewhere", "x.png"), PNG);
  await symlink(join(root, "elsewhere"), join(root, "tasks", TASK, "artifacts", "ubuntu-01"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const deps = () => ({
  workspaces: () => Promise.resolve([{ id: "ws-1", name: "Personal", path: root }]),
});

describe("taskImage", () => {
  it("gives an image of a task as a data URL with the type of its magic bytes", async () => {
    const url = await taskImage(deps(), "ws-1", TASK, "artifacts/macbook-pro/screen.png");
    expect(url).toBe(`data:image/png;base64,${PNG.toString("base64")}`);
  });

  it("gives an image of the Inbox folder", async () => {
    const url = await taskImage(deps(), "Personal", "inbox", "artifacts/pixel-9/photo.jpg");
    expect(url).toMatch(/^data:image\/png;base64,/);
  });

  it("gives null for a file that did not sync yet", async () => {
    await expect(
      taskImage(deps(), "ws-1", TASK, "artifacts/pixel-9/later.png"),
    ).resolves.toBeNull();
    await expect(
      taskImagePath(root, "01a20800-0000-7000-8000-00000000ffff", "artifacts/pixel-9/a.png"),
    ).resolves.toBeNull();
  });

  it.each([
    ["log/macbook-pro.jsonl"],
    ["task.yaml"],
    ["artifacts/screen.png"],
    ["artifacts/macbook-pro/../../task.yaml"],
    ["artifacts/macbook-pro/./screen.png"],
    ["/etc/passwd"],
    ["artifacts/MacBook/screen.png"],
    ["artifacts/macbook-pro/a/screen.png"],
    ["artifacts/macbook-pro/.hidden"],
  ])("refuses the path %s", async (path) => {
    await expect(taskImage(deps(), "ws-1", TASK, path)).rejects.toBeInstanceOf(OpenFileError);
  });

  it.each([["AW-12"], ["../tasks"], ["inbox/.."], [""]])("refuses the owner %s", async (owner) => {
    await expect(
      taskImage(deps(), "ws-1", owner, "artifacts/macbook-pro/screen.png"),
    ).rejects.toBeInstanceOf(OpenFileError);
  });

  it("refuses a link, a linked folder, a file that is not an image and a file over 2.5 MiB", async () => {
    for (const path of [
      "artifacts/macbook-pro/link.png",
      "artifacts/ubuntu-01/x.png",
      "artifacts/macbook-pro/notes.png",
      "artifacts/macbook-pro/big.png",
    ]) {
      await expect(taskImage(deps(), "ws-1", TASK, path)).rejects.toBeInstanceOf(OpenFileError);
    }
  });
});

describe("sniffImageType", () => {
  it("reads the 4 image types and nothing else", () => {
    expect(sniffImageType(PNG)).toBe("image/png");
    expect(sniffImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(Buffer.from("GIF89a"))).toBe("image/gif");
    expect(sniffImageType(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffImageType(Buffer.from("RIFF\0\0\0\0WAVEfmt "))).toBeNull();
    expect(sniffImageType(Buffer.from("%PDF-1.7"))).toBeNull();
  });
});

describe("dispatchCall: image attachments", () => {
  function callDeps(client: Partial<CallClient>, inbox: Record<string, unknown> = {}): CallDeps {
    return { client, inbox } as unknown as CallDeps;
  }
  const upload = "0193a000-0000-7000-8000-000000000001";

  it("posts the bytes of an image to awd", async () => {
    const uploadAttachment = vi.fn(() => Promise.resolve({ upload }));
    const result = await dispatchCall(
      {
        method: "uploadAttachment",
        args: { ws: "ws-1", name: "screen.png", type: "image/png", bytes: new Uint8Array(PNG) },
      },
      callDeps({ uploadAttachment } as never),
    );
    expect(result).toEqual({ ok: true, value: { upload } });
    expect(uploadAttachment).toHaveBeenCalledWith(
      "ws-1",
      new Uint8Array(PNG),
      "image/png",
      "screen.png",
    );
  });

  it("refuses an upload with another type, no bytes or more than 2.5 MiB", async () => {
    const uploadAttachment = vi.fn();
    for (const args of [
      { ws: "ws-1", name: "a.pdf", type: "application/pdf", bytes: new Uint8Array(PNG) },
      { ws: "ws-1", name: "a.png", type: "image/png", bytes: new Uint8Array(0) },
      { ws: "ws-1", name: "a.png", type: "image/png", bytes: "iVBORw0KGgo=" },
      {
        ws: "ws-1",
        name: "a.png",
        type: "image/png",
        bytes: new Uint8Array(MAX_ATTACHMENT_BYTES + 1),
      },
    ]) {
      const result = await dispatchCall(
        { method: "uploadAttachment", args },
        callDeps({ uploadAttachment }),
      );
      expect(result).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    }
    expect(uploadAttachment).not.toHaveBeenCalled();
  });

  it("sends a message with images and no text, and refuses an empty message", async () => {
    const sendMessage = vi.fn(() => Promise.resolve({ applied: true }));
    const ok = await dispatchCall(
      {
        method: "sendMessage",
        args: { ws: "ws-1", task: "AW-3", text: "", attachments: [upload] },
      },
      callDeps({ sendMessage } as never),
    );
    expect(ok.ok).toBe(true);
    expect(sendMessage).toHaveBeenCalledWith("ws-1", "AW-3", "", [upload]);
    const empty = await dispatchCall(
      { method: "sendMessage", args: { ws: "ws-1", task: "AW-3", text: "  " } },
      callDeps({ sendMessage } as never),
    );
    expect(empty.ok).toBe(false);
    const six = await dispatchCall(
      {
        method: "sendMessage",
        args: { ws: "ws-1", task: "AW-3", text: "x", attachments: Array(6).fill(upload) },
      },
      callDeps({ sendMessage } as never),
    );
    expect(six.ok).toBe(false);
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it("passes the upload ids of a new task and of an Inbox ask", async () => {
    const createTask = vi.fn(() => Promise.resolve({ applied: true }));
    const ask = vi.fn(() => Promise.resolve({ ask: "a1" }));
    const body = {
      project: "billing-api",
      title: "Fix",
      first_message: "Fix this",
      attachments: [upload],
    };
    await dispatchCall(
      { method: "createTask", args: { ws: "ws-1", body } },
      callDeps({ createTask } as never),
    );
    expect(createTask).toHaveBeenCalledWith("ws-1", body);
    await dispatchCall(
      {
        method: "askCard",
        args: { ws: "ws-1", card: "c1", text: "What is it?", attachments: [upload] },
      },
      callDeps({}, { ask }),
    );
    expect(ask).toHaveBeenCalledWith("ws-1", "c1", "What is it?", [upload]);
  });

  it("reads an image of a task through the workspace folder of awd", async () => {
    const workspaces = vi.fn(deps().workspaces);
    const result = await dispatchCall(
      {
        method: "taskImage",
        args: { ws: "ws-1", owner: TASK, path: "artifacts/macbook-pro/screen.png" },
      },
      callDeps({ workspaces } as never),
    );
    expect(result).toEqual({
      ok: true,
      value: `data:image/png;base64,${PNG.toString("base64")}`,
    });
    const refused = await dispatchCall(
      { method: "taskImage", args: { ws: "ws-1", owner: TASK, path: "task.yaml" } },
      callDeps({ workspaces } as never),
    );
    expect(refused).toMatchObject({ ok: false, error: { code: "refused" } });
  });
});
