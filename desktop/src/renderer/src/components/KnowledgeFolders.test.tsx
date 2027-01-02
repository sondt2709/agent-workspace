// The linked folders of the Knowledge page (openspec knowledge-linked-folders, desktop-knowledge).
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { KnowledgeFile, LinkedFolder, LinkedFolderPreview } from "../../../shared/channels.ts";
import { FakeCallError, installBridge, PROJECT, renderApp, type Handlers } from "../testing.tsx";
import { KnowledgePage } from "./Knowledge.tsx";

afterEach(cleanup);

const CARD = "shared/team-notes.md";

function folder(extra: Partial<LinkedFolder> = {}): LinkedFolder {
  return {
    id: "f1",
    card: CARD,
    scope: "shared",
    project: null,
    name: "team-notes",
    description: "How the team works",
    start: "README.md",
    folder: "/data/team-notes",
    origin: true,
    state: "synced",
    error: null,
    need_items: 0,
    need_bytes: 0,
    ignored_copies: 0,
    ignored_paths: [],
    rules: [],
    computers: [{ device: "ubuntu-01", state: "syncing", ignored_copies: 0, ignored_paths: [] }],
    ...extra,
  };
}

const PREVIEW: LinkedFolderPreview = {
  path: "/data/team-notes",
  name: "team-notes",
  files: 1200,
  bytes: 3 * 1024 ** 3,
  folders: [{ path: "docs", files: 900, bytes: 2 * 1024 ** 3, rule: "/docs/" }],
  key_files: { count: 22, paths: [".env"] },
  rules: [{ file: ".gitignore", line: 3, rule: "[[:x:]]", reason: "AW does not know this class" }],
  ignore: { text: "", hash: null },
  computers: ["ubuntu-01"],
};
/** The preview after the rule for `docs`. */
const SMALL: LinkedFolderPreview = { ...PREVIEW, files: 300, bytes: 1024 ** 3, folders: [] };

const cardFile = {
  path: CARD,
  scope: "shared",
  project: null,
  size: 10,
  hash: "a".repeat(64),
  rule: false,
  learned: false,
  title: "team-notes",
  front_matter: { apply: "relevant", locked: false },
  front_matter_error: null,
  last_change: null,
} as unknown as KnowledgeFile;

function page(options: {
  folders: LinkedFolder[];
  handlers?: Handlers;
  scope?: "shared" | "project";
  path?: string;
}) {
  const state = { folders: options.folders };
  const bridge = installBridge({
    kbList: (args: { scope: string }) =>
      args.scope === "shared" && state.folders.length > 0 ? [cardFile] : [],
    kbSuggestions: () => [],
    kbDigest: () => ({ date: "2026-12-31", learned: [], changes: [], pending: [], text: "" }),
    kbFolders: () => ({ folders: state.folders, problems: [] }),
    projects: () => [PROJECT],
    chooseFolder: () => ({ path: "/data/team-notes", name: "team-notes", git: false }),
    ...options.handlers,
  });
  const scope = options.scope ?? "shared";
  const base = scope === "shared" ? "/w/ws/knowledge" : "/w/ws/p/billing-api/knowledge";
  const { client } = renderApp(<KnowledgePage scope={scope} />, {
    route: scope === "shared" ? "/w/:ws/knowledge" : "/w/:ws/p/:project/knowledge",
    url: options.path ? `${base}?path=${encodeURIComponent(options.path)}` : base,
  });
  const args = (method: string) =>
    bridge.mock.calls.filter(([m]) => m === method).map(([, value]) => value);
  return { state, args, client };
}

const enabled = (dialog: HTMLElement, name: string) =>
  !within(dialog).getByRole("button", { name }).hasAttribute("disabled");

describe("Add folder", () => {
  it("shows the preview before it links, then opens the folder", async () => {
    const user = userEvent.setup();
    const { state, args } = page({
      folders: [],
      handlers: {
        previewFolder: () => PREVIEW,
        linkFolder: () => {
          state.folders = [folder()];
          return folder();
        },
      },
    });
    await user.click(await screen.findByRole("button", { name: "Add folder" }));
    const dialog = await screen.findByRole("dialog", { name: "Add folder" });
    expect(within(dialog).getByRole("button", { name: "Add" }).hasAttribute("disabled")).toBe(true);
    await user.click(within(dialog).getByRole("button", { name: "Choose…" }));
    const preview = await within(dialog).findByRole("group", { name: "Preview" });
    expect(preview.textContent).toContain("1,200 files · 3.0 GB");
    expect(preview.textContent).toContain("docs · 900 files · 2.0 GB");
    expect(preview.textContent).toContain("22 files · not synced");
    expect(preview.textContent).toContain("and 21 more");
    expect(preview.textContent).toContain("ubuntu-01");
    expect(dialog.textContent).toContain(".gitignore:3");
    expect(args("linkFolder")).toEqual([]);

    await user.type(within(dialog).getByLabelText("Description"), "How the team works");
    await user.type(within(dialog).getByLabelText("Start file"), "README.md");
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(args("linkFolder")).toEqual([
      {
        ws: "ws",
        body: {
          path: "/data/team-notes",
          name: "team-notes",
          description: "How the team works",
          start: "README.md",
          project: null,
        },
      },
    ]);
    expect(await screen.findByRole("heading", { name: "team-notes" })).toBeTruthy();
  });

  it("shows why AW refuses a folder, and starts with the project of the page", async () => {
    const user = userEvent.setup();
    let refuse = true;
    const { args } = page({
      folders: [],
      scope: "project",
      handlers: {
        previewFolder: () => {
          if (refuse) throw new FakeCallError("conflict", "code syncs through git");
          return PREVIEW;
        },
        linkFolder: () => folder(),
      },
    });
    await user.click(await screen.findByRole("button", { name: "Add folder" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Choose…" }));
    expect(await within(dialog).findByText(/code syncs through git/)).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Add" }).hasAttribute("disabled")).toBe(true);
    refuse = false;
    await user.click(within(dialog).getByRole("button", { name: "Choose…" }));
    await user.click(await within(dialog).findByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(args("linkFolder")).toMatchObject([{ body: { project: "billing-api" } }]),
    );
  });
});

describe("Ignored files", () => {
  const HASH = "b".repeat(64);
  const field = (dialog: HTMLElement) =>
    within(dialog).getByRole<HTMLTextAreaElement>("textbox", { name: "Ignored files" });

  async function openAdd(previewFolder: (args: { ignore?: string }) => unknown) {
    const user = userEvent.setup();
    const result = page({
      folders: [],
      handlers: { previewFolder, linkFolder: () => folder() },
    });
    await user.click(await screen.findByRole("button", { name: "Add folder" }));
    const dialog = await screen.findByRole("dialog", { name: "Add folder" });
    await user.click(within(dialog).getByRole("button", { name: "Choose…" }));
    await within(dialog).findByRole("group", { name: "Preview" });
    return { user, dialog, ...result };
  }

  it("ignores a large folder with one click, and links with the rule", async () => {
    const existing = { ...PREVIEW, ignore: { text: "*.mp4", hash: HASH } };
    const { user, dialog, args } = await openAdd(({ ignore }) =>
      ignore === undefined ? existing : { ...SMALL, ignore: existing.ignore },
    );
    expect(field(dialog).value).toBe("*.mp4");
    await user.click(within(dialog).getByRole("button", { name: "Ignore docs" }));
    expect(await within(dialog).findByText("300 files · 1.0 GB")).toBeTruthy();
    expect(field(dialog).value).toBe("*.mp4\n/docs/\n");
    expect(within(dialog).queryByRole("button", { name: "Ignore docs" })).toBeNull();
    expect(args("previewFolder")).toEqual([
      { ws: "ws", path: "/data/team-notes" },
      { ws: "ws", path: "/data/team-notes", ignore: "*.mp4\n/docs/\n" },
    ]);
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(args("linkFolder")).toMatchObject([
        { body: { ignore: { text: "*.mp4\n/docs/\n", base: HASH } } },
      ]),
    );
  });

  it("does not add the folder before the preview shows the typed rules", async () => {
    let answer: (value: unknown) => void = () => undefined;
    const { user, dialog, args } = await openAdd(({ ignore }) =>
      ignore === undefined ? PREVIEW : new Promise((resolve) => (answer = resolve)),
    );
    expect(enabled(dialog, "Add")).toBe(true);
    await user.type(field(dialog), "docs/");
    expect(enabled(dialog, "Add")).toBe(false);
    // One request after the last key, not one for each key.
    await waitFor(() => expect(args("previewFolder")).toHaveLength(2));
    expect(args("previewFolder")[1]).toMatchObject({ ignore: "docs/" });
    expect(enabled(dialog, "Add")).toBe(false);
    await act(async () => {
      answer(SMALL);
      await Promise.resolve();
    });
    await waitFor(() => expect(enabled(dialog, "Add")).toBe(true));
    expect(dialog.textContent).toContain("300 files · 1.0 GB");
    // The text of the file again: nothing to write.
    await user.clear(field(dialog));
    await waitFor(() => expect(args("previewFolder")).toHaveLength(3));
    await act(async () => {
      answer(PREVIEW);
      await Promise.resolve();
    });
    await waitFor(() => expect(enabled(dialog, "Add")).toBe(true));
    await user.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(args("linkFolder")).toHaveLength(1));
    expect(JSON.stringify(args("linkFolder"))).not.toContain("ignore");
  });

  it("changes the rules of a linked folder, and keeps the dialog open after an error", async () => {
    const user = userEvent.setup();
    let fail = true;
    const { args } = page({
      folders: [folder()],
      path: CARD,
      handlers: {
        previewLinkedFolder: ({ ignore }: { ignore?: string }) =>
          ignore === undefined ? PREVIEW : SMALL,
        editFolder: () => {
          if (fail) throw new FakeCallError("conflict", ".awignore changed after you opened it");
          return folder();
        },
      },
    });
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit" });
    await user.click(await within(dialog).findByRole("button", { name: "Ignore docs" }));
    await waitFor(() => expect(enabled(dialog, "Save")).toBe(true));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText(/changed after you opened it/)).toBeTruthy();
    fail = false;
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(args("editFolder")[1]).toEqual({
      ws: "ws",
      folder: "f1",
      body: { ignore: { text: "/docs/\n", base: null } },
    });
  });
});

describe("FolderView", () => {
  it("opens from the list, where it has the folder icon and its name", async () => {
    const user = userEvent.setup();
    page({ folders: [folder({ name: "Team notes" })] });
    expect(await screen.findByTitle("Linked folder")).toBeTruthy();
    await user.click(screen.getByText("Team notes"));
    expect(await screen.findByText("/data/team-notes")).toBeTruthy();
  });

  it("shows the path here and the state on each computer", async () => {
    page({ folders: [folder({ need_items: 0 })], path: CARD });
    expect(await screen.findByText("/data/team-notes")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Used by" }).textContent).toContain("All projects");
    const computers = screen.getByRole("group", { name: "Computers" });
    expect(computers.textContent).toContain("This computerSynced");
    expect(computers.textContent).toContain("ubuntu-01Syncing");
    expect(screen.queryByRole("button", { name: "Delete copies" })).toBeNull();
  });

  it("names the copies of ignored files and deletes them only after the confirmation", async () => {
    const user = userEvent.setup();
    const { args } = page({
      folders: [
        folder({
          computers: [
            {
              device: "ubuntu-01",
              state: "synced",
              ignored_copies: 2,
              ignored_paths: ["old/a.log", "old/b.log"],
            },
          ],
        }),
      ],
      path: CARD,
      handlers: { cleanFolder: () => folder() },
    });
    expect(await screen.findByText("old/a.log")).toBeTruthy();
    expect(screen.getByText("old/b.log")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Delete copies" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete copies?" });
    expect(dialog.textContent).toContain("The computer that linked the folder keeps its files");
    expect(dialog.textContent).toContain("ubuntu-01 · 2 files");
    expect(args("cleanFolder")).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Delete copies" }));
    await waitFor(() => expect(args("cleanFolder")).toEqual([{ ws: "ws", folder: "f1" }]));
  });

  it("edits the description and the start file, and sends only the changed fields", async () => {
    const user = userEvent.setup();
    let fail = true;
    const { state, args } = page({
      folders: [folder({ description: null, start: null })],
      path: CARD,
      handlers: {
        previewLinkedFolder: () => SMALL,
        editFolder: () => {
          if (fail)
            throw new FakeCallError("invalid_input", "The start file x is not in the folder");
          state.folders = [folder({ description: "Runbooks" })];
          return state.folders[0];
        },
      },
    });
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit" });
    const field = (name: string) => within(dialog).getByLabelText<HTMLInputElement>(name);
    const save = within(dialog).getByRole("button", { name: "Save" });
    expect(field("Name").value).toBe("team-notes");
    expect(save.hasAttribute("disabled")).toBe(true);
    await user.clear(field("Name"));
    expect(save.hasAttribute("disabled")).toBe(true);
    await user.type(field("Name"), "team-notes");
    await user.type(field("Description"), "Runbooks ");
    await user.type(field("Start file"), "README.md");
    await user.click(save);
    expect(await within(dialog).findByText(/is not in the folder/)).toBeTruthy();
    expect(field("Description").value).toBe("Runbooks ");
    fail = false;
    await user.click(save);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(args("editFolder")[1]).toEqual({
      ws: "ws",
      folder: "f1",
      body: { description: "Runbooks", start: "README.md" },
    });
    expect(await screen.findByText("Runbooks")).toBeTruthy();
  });

  it("keeps the view open when the card moves to a project", async () => {
    const user = userEvent.setup();
    const card = "projects/billing-api/team-notes.md";
    const moved = folder({ card, scope: "project", project: "billing-api" });
    // awd answers the next list later than the edit.
    let answer: () => void = () => undefined;
    const later = new Promise<void>((resolve) => (answer = resolve));
    let edited = false;
    const { args } = page({
      folders: [folder()],
      path: CARD,
      handlers: {
        previewLinkedFolder: () => SMALL,
        kbFolders: async () => {
          if (edited) await later;
          return { folders: [edited ? moved : folder()], problems: [] };
        },
        editFolder: () => {
          edited = true;
          return moved;
        },
      },
    });
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit" });
    await user.click(within(dialog).getByRole("combobox", { name: "Used by" }));
    await user.click(await screen.findByRole("option", { name: PROJECT.name }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(args("editFolder")).toEqual([
      { ws: "ws", folder: "f1", body: { project: "billing-api" } },
    ]);
    expect(await screen.findByRole("heading", { name: "team-notes" })).toBeTruthy();
    expect(screen.getByText(PROJECT.name)).toBeTruthy();
    answer();
    await waitFor(() => expect(args("kbFolders").length).toBeGreaterThan(1));
    // The card never opens as a file.
    expect(args("kbRead")).toEqual([]);
  });

  it("shows a missing folder and changes its path", async () => {
    const user = userEvent.setup();
    const { args } = page({
      folders: [folder({ state: "missing" })],
      path: CARD,
      handlers: {
        chooseFolder: () => ({ path: "/data/new", name: "new", git: false }),
        previewLinkedFolder: () => SMALL,
        editFolder: () => folder({ folder: "/data/new" }),
      },
    });
    expect(await screen.findByText("Folder missing")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit" });
    // AW cannot read a missing folder, and the person can still change the other fields.
    expect(args("previewLinkedFolder")).toEqual([]);
    await user.type(within(dialog).getByLabelText("Description"), "!");
    expect(enabled(dialog, "Save")).toBe(true);
    await user.click(within(dialog).getByRole("button", { name: "Choose…" }));
    await waitFor(() =>
      expect(within(dialog).getByLabelText<HTMLInputElement>("Folder").value).toBe("/data/new"),
    );
    await waitFor(() =>
      expect(within(dialog).queryByRole("group", { name: "Preview" })).toBeTruthy(),
    );
    expect(args("previewLinkedFolder")).toEqual([{ ws: "ws", folder: "f1", path: "/data/new" }]);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args("editFolder")).toEqual([
        {
          ws: "ws",
          folder: "f1",
          body: { description: "How the team works!", path: "/data/new" },
        },
      ]),
    );
  });

  it("does not save a new path before its preview, and starts a stopped folder again", async () => {
    const user = userEvent.setup();
    let refuse = true;
    const { args } = page({
      folders: [folder({ state: "error", error: "stopped" })],
      path: CARD,
      handlers: {
        previewLinkedFolder: ({ path }: { path?: string }) => {
          if (path && refuse) throw new FakeCallError("conflict", "is in the workspace folder");
          return SMALL;
        },
        editFolder: () => folder(),
      },
    });
    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit" });
    await within(dialog).findByRole("group", { name: "Preview" });
    expect(enabled(dialog, "Save")).toBe(false);
    await user.click(within(dialog).getByRole("button", { name: "Choose…" }));
    expect(await within(dialog).findByText("is in the workspace folder")).toBeTruthy();
    expect(enabled(dialog, "Save")).toBe(false);
    refuse = false;
    await user.click(within(dialog).getByRole("button", { name: "Choose…" }));
    await waitFor(() => expect(enabled(dialog, "Save")).toBe(true));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args("editFolder")).toMatchObject([{ body: { path: "/data/team-notes" } }]),
    );
  });

  it("unlinks only after the confirmation, and keeps the dialog open after an error", async () => {
    const user = userEvent.setup();
    let fail = true;
    const { args, state } = page({
      folders: [folder()],
      path: CARD,
      handlers: {
        unlinkFolder: () => {
          if (fail) throw new FakeCallError("not_ready", "The workspace is not ready");
          state.folders = [];
          return folder({ state: "off" });
        },
      },
    });
    await user.click(await screen.findByRole("button", { name: "Unlink" }));
    const dialog = await screen.findByRole("dialog", { name: "Unlink the folder?" });
    expect(dialog.textContent).toContain("Each computer keeps its files");
    expect(args("unlinkFolder")).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Unlink" }));
    expect(await within(dialog).findByText(/The workspace is not ready/)).toBeTruthy();
    fail = false;
    await user.click(within(dialog).getByRole("button", { name: "Unlink" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByText("No knowledge files yet.")).toBeTruthy();
    // The page did not open the deleted card as a file.
    expect(args("kbRead")).toEqual([]);
  });

  // The unlink of another computer: the list of folders arrives before the list of files.
  it("does not open the card as a file when the folder is gone, until the person selects it", async () => {
    const user = userEvent.setup();
    const { state, args, client } = page({
      folders: [folder()],
      path: CARD,
      handlers: { kbList: (a: { scope: string }) => (a.scope === "shared" ? [cardFile] : []) },
    });
    await screen.findByRole("button", { name: "Unlink" });
    state.folders = [];
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(screen.queryByRole("button", { name: "Unlink" })).toBeNull());
    expect(args("kbRead")).toEqual([]);
    await user.click(await screen.findByRole("button", { name: /team-notes/ }));
    await waitFor(() => expect(args("kbRead")).toEqual([{ ws: "ws", path: CARD }]));
  });

  it("follows a link and an unlink of another computer", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { state } = page({ folders: [] });
      await screen.findByText("No knowledge files yet.");
      state.folders = [folder()];
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(await screen.findByRole("button", { name: /^Linked folder/ })).toBeTruthy();
      state.folders = [];
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      await waitFor(() => expect(screen.queryByRole("button", { name: /team-notes/ })).toBeNull());
    } finally {
      vi.useRealTimers();
    }
  });
});
