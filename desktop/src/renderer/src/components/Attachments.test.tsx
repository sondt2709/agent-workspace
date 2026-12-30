// Images in the message boxes and the thread (openspec image-attachments, specs desktop-app
// "Attach images on the desktop" and image-attachments "Thumbnails and the image viewer").
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { InboxCard } from "../../../shared/channels.ts";
import {
  cardsByState,
  eventRow,
  installBridge,
  makeTask,
  PROJECT,
  renderApp,
} from "../testing.tsx";
import { CardDialog } from "./CardDialog.tsx";
import { DialogsProvider, NewTaskDialog } from "./dialogs.tsx";
import { TaskDetail } from "./TaskDetail.tsx";
import { Composer, Thread } from "./Thread.tsx";

afterEach(cleanup);

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (name = "screen.png") => new File([new Uint8Array(PNG)], name, { type: "image/png" });
const DATA_URL = "data:image/png;base64,iVBORw0KGgo=";
const UPLOAD = "0193a000-0000-7000-8000-0000000000b1";
const TASK_ID = "0193a000-0000-7000-8000-0000000000aa";

const RUNNING = makeTask({
  session: {
    session: "01a2038e-8100-7000-8000-000000000001",
    device: "ubuntu-01",
    host: "tmux",
    state: "running",
    reason: null,
  },
});

function showComposer() {
  const call = installBridge({
    uploadAttachment: () => ({
      upload: UPLOAD,
      size: 8,
      sha256: "a".repeat(64),
      type: "image/png",
    }),
    sendMessage: () => ({ applied: true }),
  });
  renderApp(<Composer ws="ws-1" task={RUNNING} />);
  return call;
}

const chips = () => screen.queryAllByRole("button", { name: "Remove image" });

/** A drag event with files, as the browser gives it. */
const fileTransfer = (files: File[]) => ({ dataTransfer: { types: ["Files"], files } });

describe("AttachmentBox in the task message box", () => {
  it("takes an image from Attach, uploads it and sends the message with no text", async () => {
    const call = showComposer();
    const send = screen.getByRole("button", { name: "Send" });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    await userEvent.upload(screen.getByTestId("attach-input"), png());
    expect(await screen.findByRole("group", { name: "screen.png" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Attach" })).toBeTruthy();
    await waitFor(() => expect((send as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(send);
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("sendMessage", {
        ws: "ws-1",
        task: RUNNING.id,
        text: "",
        attachments: [UPLOAD],
      }),
    );
    const upload = call.mock.calls.find(([m]) => m === "uploadAttachment")![1] as {
      name: string;
      type: string;
      bytes: Uint8Array;
    };
    expect(upload.name).toBe("screen.png");
    expect(upload.type).toBe("image/png");
    expect(Array.from(upload.bytes)).toEqual(PNG);
    await waitFor(() => expect(chips()).toHaveLength(0));
  });

  it("shows an outline while a file is dragged over, and takes the dropped image", async () => {
    showComposer();
    const box = screen.getByTestId("attachment-box");
    fireEvent.dragEnter(box, fileTransfer([png()]));
    expect(box.getAttribute("data-drag-over")).toBe("true");
    fireEvent.drop(box, fileTransfer([png()]));
    expect(box.getAttribute("data-drag-over")).toBeNull();
    expect(await screen.findByRole("group", { name: "screen.png" })).toBeTruthy();
  });

  it("takes a pasted image and keeps a paste of text as text", async () => {
    showComposer();
    const field = screen.getByRole("textbox", { name: /Message to/ });
    fireEvent.paste(field, {
      clipboardData: {
        items: [{ kind: "file", type: "image/png", getAsFile: () => png("image.png") }],
      },
    });
    expect(await screen.findByRole("group", { name: "image.png" })).toBeTruthy();
    fireEvent.paste(field, {
      clipboardData: { items: [{ kind: "string", type: "text/plain", getAsFile: () => null }] },
    });
    expect(chips()).toHaveLength(1);
  });

  it("removes an image with its remove button", async () => {
    showComposer();
    await userEvent.upload(screen.getByTestId("attach-input"), [png("a.png"), png("b.png")]);
    await screen.findByRole("group", { name: "b.png" });
    await userEvent.click(
      within(screen.getByRole("group", { name: "a.png" })).getByRole("button", {
        name: "Remove image",
      }),
    );
    expect(screen.queryByRole("group", { name: "a.png" })).toBeNull();
    expect(chips()).toHaveLength(1);
  });

  it("refuses a sixth image with At most 5 images", async () => {
    showComposer();
    const box = screen.getByTestId("attachment-box");
    fireEvent.drop(box, fileTransfer([1, 2, 3, 4, 5, 6].map((n) => png(`${n}.png`))));
    expect(await screen.findByText("At most 5 images")).toBeTruthy();
    expect(chips()).toHaveLength(5);
    expect(screen.queryByRole("group", { name: "6.png" })).toBeNull();
  });

  it("refuses a file that is not an image", async () => {
    showComposer();
    const pdf = new File(["%PDF-1.7"], "notes.pdf", { type: "application/pdf" });
    fireEvent.drop(screen.getByTestId("attachment-box"), fileTransfer([pdf]));
    expect(await screen.findByText("Only PNG, JPEG, WebP or GIF images")).toBeTruthy();
    expect(chips()).toHaveLength(0);
  });
});

describe("AttachmentBox in New task and the Inbox ask", () => {
  it("creates a task with the images of the first message", async () => {
    const call = installBridge({
      uploadAttachment: () => ({ upload: UPLOAD }),
      createTask: () => ({ applied: true, task: makeTask({ id: TASK_ID }) }),
    });
    renderApp(<NewTaskDialog ws="ws-1" project="billing-api" onClose={() => undefined} />);
    const dialog = await screen.findByRole("dialog", { name: "New task" });
    await userEvent.type(within(dialog).getByRole("textbox", { name: "First message" }), "Fix it");
    await userEvent.upload(within(dialog).getByTestId("attach-input"), png());
    await within(dialog).findByRole("group", { name: "screen.png" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(call.mock.calls.some(([m]) => m === "createTask")).toBe(true));
    const create = call.mock.calls.find(([m]) => m === "createTask")![1] as {
      body: { first_message: string; attachments?: string[] };
    };
    expect(create.body.first_message).toBe("Fix it");
    expect(create.body.attachments).toEqual([UPLOAD]);
  });

  it("asks the agent with an image, and shows the image of an ask in the chat", async () => {
    const card = {
      card: "c1",
      source: "mattermost",
      conversation: { id: "dm", name: "@lan.pham", kind: "direct" },
      thread: null,
      project: null,
      category: "question",
      urgency: "normal",
      title: "Which Node version runs on staging?",
      summary: "",
      task: null,
      answer: null,
      messages: [],
      last_message_at: "2026-11-23T09:57:00.000Z",
      read: true,
      done: false,
      added: { event: "e", dev: "ubuntu-01", hlc: "2026-11-23T09:00:00.000Z#0000" },
      updated_hlc: "2026-11-23T09:00:00.000Z#0000",
      chat: [
        {
          kind: "ask",
          id: "a0",
          text: "What is this?",
          by: "human@macbook-pro",
          hlc: "2026-11-23T09:01:00.000Z#0000",
          answered: true,
          attachments: [
            {
              path: "artifacts/macbook-pro/old.png",
              size: 8,
              sha256: "a".repeat(64),
              type: "image/png",
            },
          ],
        },
      ],
      replies: [],
      tasks: [],
    } as unknown as InboxCard;
    const call = installBridge({
      inboxCards: cardsByState(() => [card]),
      inboxCard: () => card,
      sources: () => [],
      projects: () => [PROJECT],
      taskImage: () => DATA_URL,
      uploadAttachment: () => ({ upload: UPLOAD }),
      askCard: () => ({ ask: "a1", card }),
    });
    renderApp(
      <CardDialog
        ws="ws-1"
        cardId="c1"
        rows={[card]}
        onSelect={() => undefined}
        onClose={() => undefined}
      />,
    );
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByRole("button", { name: "Open old.png" })).toBeTruthy();
    expect(call).toHaveBeenCalledWith("taskImage", {
      ws: "ws-1",
      owner: "inbox",
      path: "artifacts/macbook-pro/old.png",
    });
    await userEvent.type(
      within(dialog).getByRole("textbox", { name: "Ask the agent" }),
      "And this?",
    );
    await userEvent.upload(within(dialog).getByTestId("attach-input"), png());
    await within(dialog).findByRole("group", { name: "screen.png" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Send the question" }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("askCard", {
        ws: "ws-1",
        card: "c1",
        text: "And this?",
        attachments: [UPLOAD],
      }),
    );
  });
});

const image = (name: string) => ({
  path: `artifacts/macbook-pro/${name}`,
  size: 8,
  sha256: "a".repeat(64),
  type: "image/png",
});

function withTask(row: ReturnType<typeof eventRow>) {
  return { ...row, task: TASK_ID };
}

describe("AttachmentThumbs and ImageViewer in the thread", () => {
  it("shows the image of a sent message once, and opens it large until Esc", async () => {
    const sent = withTask(
      eventRow(
        "message.sent",
        { id: "m1", text: "Fix this layout", attachments: [image("screen.png")] },
        1,
      ),
    );
    const human = withTask(
      eventRow(
        "message.human",
        {
          text: "Fix this layout",
          source: "aw",
          delivery_id: "m1",
          attachments: [image("screen.png")],
        },
        2,
      ),
    );
    const call = installBridge({
      thread: () => ({
        task: { id: TASK_ID, key: "AW-3", title: null },
        events: [sent, human],
        next: null,
        prev: null,
        ancestors: [],
      }),
      taskImage: () => DATA_URL,
    });
    renderApp(<Thread ws="ws-1" task={makeTask({ id: TASK_ID })} />);
    const thumb = await screen.findByRole("button", { name: "Open screen.png" });
    expect(screen.getAllByRole("button", { name: "Open screen.png" })).toHaveLength(1);
    expect(call).toHaveBeenCalledWith("taskImage", {
      ws: "ws-1",
      owner: TASK_ID,
      path: "artifacts/macbook-pro/screen.png",
    });
    const img = within(thumb).getByRole("img", { name: "screen.png" });
    expect(img.getAttribute("src")).toBe(DATA_URL);
    await userEvent.click(thumb);
    const viewer = await screen.findByRole("dialog", { name: "screen.png" });
    expect(within(viewer).getByRole("img", { name: "screen.png" }).getAttribute("src")).toBe(
      DATA_URL,
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    thumb.focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "screen.png" })).toBeTruthy();
  });

  it("shows Waiting for the image while the file did not sync", async () => {
    const created = withTask(
      eventRow("task.created", { first_message: "Look", attachments: [image("photo.png")] }, 1),
    );
    installBridge({
      thread: () => ({
        task: { id: TASK_ID, key: "AW-3", title: null },
        events: [created],
        next: null,
        prev: null,
        ancestors: [],
      }),
      taskImage: () => null,
    });
    renderApp(<Thread ws="ws-1" task={makeTask({ id: TASK_ID })} />);
    expect(await screen.findByText("Waiting for the image")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open photo.png" })).toBeNull();
  });
});

describe("The images of the first message in the Activity tab", () => {
  it("shows them under the Description, also when task.created is older than the newest page", async () => {
    const created = withTask(
      eventRow(
        "task.created",
        { first_message: "Fix this layout", attachments: [image("first.png")] },
        1,
      ),
    );
    const later = withTask(eventRow("message.agent", { text: "I read it." }, 2));
    const task = makeTask({ id: TASK_ID, first_message: "Fix this layout" });
    const page = (events: unknown[]) => ({
      task: { id: TASK_ID, key: "AW-3", title: null },
      events,
      next: null,
      prev: null,
      ancestors: [],
    });
    const call = installBridge({
      task: () => task,
      tasks: () => [task],
      // The newest page has no task.created: only the query of its type returns it.
      thread: (args: { query?: { types?: string } }) =>
        page(args.query?.types === "task.created" ? [created] : [later]),
      taskImage: () => DATA_URL,
    });
    renderApp(
      <DialogsProvider ws="ws-1">
        <TaskDetail ws="ws-1" taskId={TASK_ID} />
      </DialogsProvider>,
    );
    const description = await screen.findByRole("region", { name: "Description" });
    expect(await within(description).findByRole("button", { name: "Open first.png" })).toBeTruthy();
    expect(call).toHaveBeenCalledWith("taskImage", {
      ws: "ws-1",
      owner: TASK_ID,
      path: "artifacts/macbook-pro/first.png",
    });
  });
});
