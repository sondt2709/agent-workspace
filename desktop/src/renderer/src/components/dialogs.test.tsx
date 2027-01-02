import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { SessionChoices } from "../../../shared/channels.ts";
import { keys } from "../queries.ts";
import {
  CHOICES,
  installBridge,
  makeTask,
  PROJECT,
  renderApp,
  sessionHosts,
  TMUX,
  type Handlers,
} from "../testing.tsx";
import { StartSessionDialog } from "./AgentSession.tsx";
import { createTaskBody, DialogsProvider, NewTaskDialog, useDialogs } from "./dialogs.tsx";

afterEach(cleanup);

describe("createTaskBody", () => {
  it("makes the title from the first message and leaves out empty fields", () => {
    expect(
      createTaskBody({
        first_message: "/my-team:implement Add a CSV export\nKeep the order.",
        project: "billing-api",
        title: "  ",
        test_server: "",
        credentials: [" staging-db", "github-token", "staging-db"],
        parent: "",
      }),
    ).toEqual({
      project: "billing-api",
      title: "/my-team:implement Add a CSV export",
      first_message: "/my-team:implement Add a CSV export\nKeep the order.",
      credentials: ["staging-db", "github-token"],
    });
  });
});

describe("NewTaskDialog project (desktop-shell review 11)", () => {
  it("selects the first project when the projects load after the dialog opens", async () => {
    const call = installBridge({
      createTask: () => ({ applied: true, task: makeTask({ id: "new-id" }) }),
    });
    renderApp(<NewTaskDialog ws="ws-1" project={null} onClose={() => undefined} />);
    await userEvent.type(screen.getByLabelText("First message"), "Add a CSV export");
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() =>
      expect(call.mock.calls.find(([m]) => m === "createTask")?.[1]).toMatchObject({
        body: { project: "billing-api" },
      }),
    );
  });
});

describe("NewTaskDialog first message (desktop-shell review 10)", () => {
  it("sends the first message as the person wrote it", async () => {
    const call = installBridge({
      createTask: () => ({ applied: true, task: makeTask({ id: "new-id" }) }),
    });
    renderApp(<NewTaskDialog ws="ws-1" project="billing-api" onClose={() => undefined} />);
    await userEvent.type(screen.getByLabelText("First message"), "  Fix the build  ");
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() =>
      expect(call.mock.calls.find(([m]) => m === "createTask")?.[1]).toMatchObject({
        body: { first_message: "  Fix the build  ", title: "Fix the build" },
      }),
    );
  });
});

describe("NewTaskDialog", () => {
  it("lists no archived project (gap-setup M3)", async () => {
    installBridge({
      projects: () => [
        { ...PROJECT, slug: "old-api", name: "Old API", archived: true },
        { ...PROJECT, slug: "billing-api" },
      ],
    });
    renderApp(<NewTaskDialog ws="ws-1" project="old-api" onClose={() => undefined} />);
    await userEvent.click(await screen.findByRole("combobox", { name: "Project" }));
    expect(await screen.findByRole("option", { name: /billing-api|Billing API/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /old-api|Old API/ })).toBeNull();
  });

  it("refuses a first message shorter than 3 characters", async () => {
    const call = installBridge();
    renderApp(<NewTaskDialog ws="ws-1" project="billing-api" onClose={() => undefined} />);
    await userEvent.type(screen.getByLabelText("First message"), "hi");
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));
    // The error under the field; the footer has no status line (CLAUDE.md UI rule).
    await waitFor(() =>
      expect(screen.getAllByText("Write a first message of 3 or more characters.")).toHaveLength(1),
    );
    expect(call.mock.calls.some(([m]) => m === "createTask")).toBe(false);
  });
});

const created = (call: ReturnType<typeof installBridge>) =>
  call.mock.calls.find(([m]) => m === "createTask")?.[1] as
    { ws: string; body: Record<string, unknown> } | undefined;

/** New task of billing-api with the last choices `choices` and the health of both computers. */
function newTask(choices: Partial<SessionChoices> = {}, more: Handlers = {}) {
  const call = installBridge({
    createTask: () => ({ applied: true, task: makeTask({ id: "new-id" }) }),
    sessionChoices: () => ({ ...CHOICES, ...choices }),
    sessionHosts: () => sessionHosts(),
    ...more,
  });
  const view = renderApp(
    <NewTaskDialog ws="ws-1" project="billing-api" onClose={() => undefined} />,
  );
  const section = () => within(screen.getByRole("region", { name: "Agent session" }));
  return { call, section, ...view };
}

/** A part of the screen: `screen` or `within(element)`. */
type Area = Pick<typeof screen, "getByRole">;

const createButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Create task" });

const combo = (area: Area, name: string) => area.getByRole("combobox", { name }).textContent;

async function pick(area: Area, name: string, option: string) {
  await userEvent.click(area.getByRole("combobox", { name }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

describe("New task with the section Agent session (agent-session-link)", () => {
  it("starts a session of the first task of a project: claude@macbook-pro, tmux, skip", async () => {
    const { call, section, router } = newTask();
    await waitFor(() => expect(combo(section(), "Device")).toBe("macbook-pro"));
    expect(
      section().getByRole<HTMLInputElement>("radio", { name: "Start a session now" }).checked,
    ).toBe(true);
    expect(combo(section(), "Agent")).toBe("Claude Code");
    expect(combo(section(), "Permissions")).toBe("Skip permissions");
    expect(section().getByText(/The agent runs each command as you, with no gate/)).toBeTruthy();
    await userEvent.type(screen.getByLabelText("First message"), "Add a CSV export");
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() =>
      expect(created(call)).toEqual({
        ws: "ws-1",
        body: {
          project: "billing-api",
          title: "Add a CSV export",
          first_message: "Add a CSV export",
          assignee: "claude@macbook-pro",
          session_host: "tmux",
          session_options: {
            permission_mode: "skip",
            work_in: "worktree",
            folder: null,
            switch_branch: true,
            agent_options: { model: "default", agent_teams: false },
          },
        },
      }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe("/w/ws-1/tasks/new-id"));
  });

  it("sends no assignee for Do not start a session, and the button stays Create task", async () => {
    const { call, section } = newTask();
    await waitFor(() => expect(combo(section(), "Device")).toBe("macbook-pro"));
    await userEvent.click(section().getByRole("radio", { name: "Do not start a session" }));
    expect(section().queryByRole("combobox", { name: "Device" })).toBeNull();
    await userEvent.type(screen.getByLabelText("First message"), "Add a CSV export");
    const button = screen.getByRole("button", { name: "Create task" });
    await userEvent.click(button);
    await waitFor(() => expect(created(call)).toBeDefined());
    expect(created(call)!.body).not.toHaveProperty("assignee");
    expect(created(call)!.body).not.toHaveProperty("session_options");
    expect(button.textContent).toBe("Create task");
  });

  it("selects the last choices: Do not start a session, Orca and the test server", async () => {
    const { section } = newTask({ start: false, session_host: "orca", test_server: "k3d" });
    await waitFor(() =>
      expect(
        section().getByRole<HTMLInputElement>("radio", { name: "Do not start a session" }).checked,
      ).toBe(true),
    );
    await waitFor(() =>
      expect(combo(within(screen.getByRole("region", { name: "Task" })), "Test server")).toBe(
        "k3d",
      ),
    );
    await userEvent.click(section().getByRole("radio", { name: "Start a session now" }));
    expect(section().getByRole<HTMLInputElement>("radio", { name: "Orca" }).checked).toBe(true);
  });

  // openspec orca-always-in-runs-in, spec desktop-app "Check of a selected Orca".
  const radio = (area: Area, name: string) => area.getByRole<HTMLInputElement>("radio", { name });
  const ready = (area: () => Area, device: string) =>
    waitFor(() => expect(combo(area(), "Device")).toBe(device));
  const liveOrca = (available: boolean, reason: string | null) =>
    sessionHosts({
      "macbook-pro": {
        use_orca: false,
        hosts: [TMUX],
        orca: { available, version: "1.4.257", reason },
      },
    });

  it("shows tmux and Orca in Runs in for each device", async () => {
    const { section } = newTask({ device: "ubuntu-01" });
    await ready(section, "ubuntu-01");
    expect(radio(section(), "tmux").checked).toBe(true);
    expect(radio(section(), "Orca").disabled).toBe(false);
  });

  it("keeps a selected Orca that is available now, also when it is not the default host", async () => {
    const { call, section } = newTask({}, { sessionHosts: () => liveOrca(true, null) });
    await ready(section, "macbook-pro");
    await userEvent.click(radio(section(), "Orca"));
    await userEvent.type(screen.getByLabelText("First message"), "Add a CSV export");
    expect(radio(section(), "Orca").checked).toBe(true);
    expect(section().queryByText(/Orca is not available/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(created(call)?.body).toMatchObject({ session_host: "orca" }));
  });

  it("goes back to tmux with the cause when Orca stopped after the dialog opened", async () => {
    let up = true;
    const { section } = newTask(
      {},
      { sessionHosts: () => liveOrca(up, up ? null : "Orca is not running") },
    );
    await ready(section, "macbook-pro");
    up = false;
    await userEvent.click(radio(section(), "Orca"));
    expect(
      await section().findByText("Orca is not available on macbook-pro: Orca is not running"),
    ).toBeTruthy();
    expect(radio(section(), "tmux").checked).toBe(true);
    // A new selection checks again.
    up = true;
    await userEvent.click(radio(section(), "Orca"));
    await waitFor(() => expect(section().queryByText(/Orca is not available/)).toBeNull());
    expect(radio(section(), "Orca").checked).toBe(true);
  });

  it("keeps a checked Orca when a later update says that it is not available", async () => {
    let up = true;
    const { section, client } = newTask({}, { sessionHosts: () => liveOrca(up, null) });
    await ready(section, "macbook-pro");
    await userEvent.click(radio(section(), "Orca"));
    await waitFor(() => expect(createButton().disabled).toBe(false));
    up = false;
    await act(async () => {
      await client.refetchQueries({ queryKey: keys.sessionHosts("ws-1") });
      // The query client tells the form in a later timer.
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(radio(section(), "Orca").checked).toBe(true);
    expect(section().queryByText(/Orca is not available/)).toBeNull();
  });

  it("goes back to tmux when the newly selected device has no Orca", async () => {
    const { section } = newTask({ session_host: "orca" });
    await waitFor(() => expect(radio(section(), "Orca").checked).toBe(true));
    await pick(section(), "Device", "ubuntu-01");
    expect(await section().findByText("Orca is not available on ubuntu-01.")).toBeTruthy();
    expect(radio(section(), "tmux").checked).toBe(true);
    // Back on a device with Orca: the cause goes, and tmux stays selected.
    await pick(section(), "Device", "macbook-pro");
    expect(section().queryByText(/Orca is not available/)).toBeNull();
    expect(radio(section(), "tmux").checked).toBe(true);
  });

  it("waits with Create task for the check, and a newer selection cancels it", async () => {
    let calls = 0;
    let finish: (reply: ReturnType<typeof sessionHosts>) => void = () => undefined;
    const { section } = newTask(
      {},
      {
        sessionHosts: () =>
          ++calls === 1
            ? liveOrca(true, null)
            : new Promise<ReturnType<typeof sessionHosts>>((resolve) => (finish = resolve)),
      },
    );
    await ready(section, "macbook-pro");
    const button = createButton();
    await waitFor(() => expect(button.disabled).toBe(false));
    await userEvent.click(radio(section(), "Orca"));
    expect(radio(section(), "Orca").checked).toBe(true);
    expect(button.disabled).toBe(true);
    await userEvent.click(radio(section(), "tmux"));
    expect(button.disabled).toBe(false);
    finish(liveOrca(false, "Orca is not running"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(radio(section(), "tmux").checked).toBe(true);
    expect(section().queryByText(/Orca is not available/)).toBeNull();
  });

  it("sends the options of the agent plugin: Model and Agent teams", async () => {
    const { call, section } = newTask({
      session_options: { ...CHOICES.session_options, agent_options: { model: "sonnet" } },
    });
    await waitFor(() => expect(combo(section(), "Model")).toBe("sonnet"));
    await pick(section(), "Model", "opus");
    await userEvent.click(section().getByLabelText("Agent teams"));
    await userEvent.type(screen.getByLabelText("First message"), "Add a CSV export");
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() =>
      expect(created(call)?.body).toMatchObject({
        session_options: { agent_options: { model: "opus", agent_teams: true } },
      }),
    );
  });

  it("disables Separate worktree for a checkout with no commit, and selects Project checkout", async () => {
    const { section } = newTask(
      {},
      {
        sessionHosts: () =>
          sessionHosts({
            "macbook-pro": {
              checkouts: [{ project: "billing-api", session_host: null, has_commit: false }],
            },
          }),
      },
    );
    await waitFor(() =>
      expect(
        section().getByRole<HTMLInputElement>("radio", { name: "Separate worktree" }).disabled,
      ).toBe(true),
    );
    expect(
      section().getByRole<HTMLInputElement>("radio", { name: "Project checkout" }).checked,
    ).toBe(true);
    expect(section().getByText(/This checkout has no commit yet\./)).toBeTruthy();
    expect(
      section().getByText(/This changes the branch and the files of your checkout/),
    ).toBeTruthy();
  });

  it("blocks Create task for Other folder with no absolute folder", async () => {
    const { call, section } = newTask();
    await waitFor(() => expect(combo(section(), "Device")).toBe("macbook-pro"));
    await userEvent.click(section().getByRole("radio", { name: "Other folder…" }));
    await userEvent.type(screen.getByLabelText("First message"), "Add a CSV export");
    const button = screen.getByRole<HTMLButtonElement>("button", { name: "Create task" });
    expect(button.disabled).toBe(true);
    await userEvent.type(section().getByRole("textbox", { name: "Folder" }), "/work/billing-api");
    expect(button.disabled).toBe(false);
    await userEvent.click(button);
    await waitFor(() =>
      expect(created(call)?.body).toMatchObject({
        session_options: { work_in: "folder", folder: "/work/billing-api" },
      }),
    );
  });

  it("says No recent update for a device with no health", async () => {
    const { section } = newTask(
      { device: "ubuntu-01" },
      {
        sessionHosts: () => sessionHosts({ "ubuntu-01": { agents: null, hosts: null } }),
      },
    );
    expect(await section().findByText("No recent update from ubuntu-01")).toBeTruthy();
    expect(combo(section(), "Agent")).toBe("Claude Code");
  });

  it("has no explanation text in the dialog title and no footer status line", async () => {
    newTask();
    const dialog = await screen.findByRole("dialog", { name: "New task" });
    expect(within(dialog).queryByText(/next free key/)).toBeNull();
    expect(within(dialog).queryByText(/starts on .* when the device gets the task/)).toBeNull();
    expect(within(dialog).queryByText(/AW never assigns/)).toBeNull();
  });
});

describe("Start session (agent-session-link)", () => {
  const task = makeTask({ id: "0193a000-0000-7000-8000-0000000000aa", assignee: null });

  it("starts a session of the task with the last choices of the project", async () => {
    const call = installBridge({
      sessionChoices: () => ({
        ...CHOICES,
        device: "ubuntu-01",
        session_options: { ...CHOICES.session_options, permission_mode: "accept_edits" },
      }),
      sessionHosts: () => sessionHosts(),
      startSession: () => ({ applied: true }),
    });
    let closed = false;
    renderApp(<StartSessionDialog ws="ws-1" task={task} onClose={() => (closed = true)} />);
    const dialog = within(await screen.findByRole("dialog", { name: /Start session/ }));
    await waitFor(() => expect(combo(dialog, "Device")).toBe("ubuntu-01"));
    expect(combo(dialog, "Permissions")).toBe("Accept edits");
    await userEvent.click(dialog.getByRole("button", { name: "Start session" }));
    await waitFor(() =>
      expect(call.mock.calls.find(([m]) => m === "startSession")?.[1]).toEqual({
        ws: "ws-1",
        task: task.id,
        assignee: "claude@ubuntu-01",
        session_host: "tmux",
        session_options: {
          permission_mode: "accept_edits",
          work_in: "worktree",
          folder: null,
          switch_branch: true,
          agent_options: { model: "default", agent_teams: false },
        },
      }),
    );
    await waitFor(() => expect(closed).toBe(true));
  });

  it("sends no session_host when the host list fails (fix list 0-11)", async () => {
    const call = installBridge({
      sessionChoices: () => CHOICES,
      startSession: () => ({ applied: true }),
    });
    renderApp(<StartSessionDialog ws="ws-1" task={task} onClose={() => undefined} />);
    const button = await screen.findByRole<HTMLButtonElement>("button", { name: "Start session" });
    await waitFor(() => expect(button.disabled).toBe(false));
    await userEvent.click(button);
    await waitFor(() =>
      expect(call.mock.calls.find(([m]) => m === "startSession")?.[1]).toMatchObject({
        assignee: "claude@macbook-pro",
      }),
    );
    expect(call.mock.calls.find(([m]) => m === "startSession")?.[1]).not.toHaveProperty(
      "session_host",
    );
  });
});

type Opens = (dialogs: ReturnType<typeof useDialogs>) => void;

function Opener({ open }: { open: Opens }) {
  const dialogs = useDialogs();
  return <button onClick={() => open(dialogs)}>open</button>;
}

/** The app shell in short: a navigation (a notification click) changes the current workspace. */
function SwitchingShell({ open }: { open: Opens }) {
  const [ws, setWs] = useState("ws-1");
  return (
    <DialogsProvider ws={ws}>
      <Opener open={open} />
      <button onClick={() => setWs("ws-2")}>switch</button>
    </DialogsProvider>
  );
}

function switchWorkspace() {
  // The open dialog hides the rest of the page from the accessibility tree.
  fireEvent.click(screen.getByRole("button", { name: "switch", hidden: true }));
}

describe("DialogsProvider workspace (fc1-d1)", () => {
  it("creates the task in the workspace where New task opened", async () => {
    const call = installBridge({
      createTask: () => ({ applied: true, task: makeTask({ id: "new-id" }) }),
    });
    renderApp(<SwitchingShell open={(d) => d.newTask("billing-api")} />);
    await userEvent.click(screen.getByRole("button", { name: "open" }));
    await userEvent.type(await screen.findByLabelText("First message"), "Add a CSV export");
    switchWorkspace();
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() =>
      expect(call.mock.calls.find(([m]) => m === "createTask")?.[1]).toMatchObject({
        ws: "ws-1",
      }),
    );
  });

  it("adds the project to the workspace where Add a project opened", async () => {
    const call = installBridge({
      workspaces: () => [
        { id: "ws-1", name: "Personal", path: "/Users/example/AW/Personal" },
        { id: "ws-2", name: "Lab", path: "/Users/example/AW/Lab" },
      ],
      chooseFolder: () => ({
        path: "/Users/example/dev/example-org/billing-api",
        name: "billing-api",
        git: true,
      }),
      addProject: () => ({ ...PROJECT, slug: "billing-api", name: "billing-api" }),
    });
    renderApp(<SwitchingShell open={(d) => d.addProject()} />);
    await userEvent.click(screen.getByRole("button", { name: "open" }));
    expect(await screen.findByRole("dialog", { name: "Add a project to Personal" })).toBeTruthy();
    switchWorkspace();
    await userEvent.click(screen.getByRole("button", { name: "Choose…" }));
    await userEvent.click(await screen.findByRole("button", { name: "Add project" }));
    await waitFor(() =>
      expect(call.mock.calls.find(([m]) => m === "addProject")?.[1]).toMatchObject({
        ws: "ws-1",
      }),
    );
  });

  it("starts the session in the workspace where Start session opened", async () => {
    const task = makeTask({ assignee: null });
    const call = installBridge({
      tasks: () => [task],
      sessionChoices: () => CHOICES,
      startSession: () => ({ applied: true }),
      sessionHosts: () => sessionHosts(),
    });
    renderApp(<SwitchingShell open={(d) => d.startSession(task)} />);
    await userEvent.click(screen.getByRole("button", { name: "open" }));
    const start = await screen.findByRole("button", { name: "Start session" });
    await waitFor(() => expect((start as HTMLButtonElement).disabled).toBe(false));
    switchWorkspace();
    const again = screen.getByRole("button", { name: "Start session" });
    await waitFor(() => expect((again as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(again);
    await waitFor(() =>
      expect(call.mock.calls.find(([m]) => m === "startSession")?.[1]).toMatchObject({
        ws: "ws-1",
      }),
    );
  });
});
