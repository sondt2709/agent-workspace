// The page "folder missing", Change folder and Move folder (openspec workspace-move).
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { WorkspaceSummary } from "../../../shared/channels.ts";
import { FakeCallError, installBridge, renderApp } from "../testing.tsx";
import { AppShell } from "./AppShell.tsx";
import { SettingsPage } from "./Settings.tsx";

afterEach(cleanup);

const WS: WorkspaceSummary = {
  id: "ws-1",
  name: "Personal",
  path: "/Users/example/AW/Personal",
  ready: true,
  error: null,
  tasks: 0,
  open_gates: 0,
  issues: 0,
  notices: [],
  last_hlc: null,
  folder_problem: null,
};

const MISSING: WorkspaceSummary = {
  ...WS,
  ready: false,
  error: "The folder /Users/example/AW/Personal does not exist",
  folder_problem: {
    code: "missing",
    message: "The folder /Users/example/AW/Personal does not exist",
  },
};

const shell = () => renderApp(<AppShell />, { route: "/w/:ws/*", url: "/w/ws-1/inbox" });

describe("folder missing page", () => {
  it("shows the path and the cause, and Change folder registers the new folder", async () => {
    let current = MISSING;
    const call = installBridge({
      workspaces: () => [current],
      chooseFolder: () => ({ path: "/Users/example/Work/Personal" }),
      setWorkspaceFolder: (args: unknown) => {
        current = { ...WS, path: (args as { path: string }).path };
        return { workspace: current, message: "uses the folder now", folder_note: null };
      },
    });
    shell();
    expect(
      await screen.findByRole("heading", { name: "The folder of Personal is missing" }),
    ).toBeTruthy();
    expect(screen.getByText(MISSING.folder_problem!.message)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Change folder…" }));
    await userEvent.click(screen.getByRole("button", { name: "Choose…" }));
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>("Folder").value).toBe(
        "/Users/example/Work/Personal",
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Use this folder" }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("setWorkspaceFolder", {
        ws: "ws-1",
        path: "/Users/example/Work/Personal",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("heading", { name: /is missing/ })).toBeNull());
  });

  it("shows the error of Change folder, and opens Remove from this device", async () => {
    installBridge({
      workspaces: () => [MISSING],
      setWorkspaceFolder: () => {
        throw new FakeCallError("conflict", "The folder /tmp/x has the workspace Other, not ws-1");
      },
    });
    shell();
    await userEvent.click(await screen.findByRole("button", { name: "Change folder…" }));
    await userEvent.type(screen.getByLabelText("Folder"), "/tmp/x");
    await userEvent.click(screen.getByRole("button", { name: "Use this folder" }));
    expect(await screen.findByText(/has the workspace Other/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove from this device…" }));
    expect(await screen.findByRole("dialog", { name: /Remove Personal/ })).toBeTruthy();
  });

  it("marks the workspace in the switcher", async () => {
    installBridge({ workspaces: () => [MISSING] });
    shell();
    await screen.findByRole("heading", { name: /is missing/ });
    await userEvent.click(screen.getAllByRole("button", { name: "Switch workspace" })[0]!);
    expect(await screen.findByLabelText("The folder is missing")).toBeTruthy();
  });
});

describe("Workspaces on this computer in Settings", () => {
  const row = async (name: string) =>
    within(await screen.findByRole("region", { name: "Workspaces on this computer" })).findByRole(
      "group",
      { name },
    );

  it("moves the folder into a location with Move…, and shows the new folder", async () => {
    const call = installBridge({
      workspaces: () => [WS],
      moveWorkspace: () => ({
        workspace: { ...WS, path: "/Users/example/Work/Personal" },
        message: "Moved",
        folder_note: null,
      }),
    });
    renderApp(<SettingsPage />);
    await userEvent.click(within(await row("Personal")).getByRole("button", { name: "Move…" }));
    await userEvent.type(screen.getByLabelText("Location"), "/Users/example/Work");
    await userEvent.click(screen.getByRole("button", { name: "Move" }));
    expect(await screen.findByText("Moved to /Users/example/Work/Personal")).toBeTruthy();
    expect(call).toHaveBeenCalledWith("moveWorkspace", {
      ws: "ws-1",
      parent: "/Users/example/Work",
    });
  });

  it("lists the running sessions, and stops them and moves with one button", async () => {
    let refused = false;
    const call = installBridge({
      workspaces: () => [WS],
      moveWorkspace: (args: unknown) => {
        if (!(args as { stop_sessions?: boolean }).stop_sessions) {
          refused = true;
          throw new FakeCallError(
            "conflict",
            "Sessions of the workspace run on this device: AW-3, AW-5. Stop them to move the folder.",
            409,
            {
              sessions: [
                { id: "s-1", task: "t-3", key: "AW-3", title: "Fix the login page" },
                { id: "s-2", task: "t-5", key: "AW-5", title: "Add the export" },
              ],
            },
          );
        }
        return {
          workspace: { ...WS, path: "/Users/example/Work/Personal" },
          message: "Moved",
          folder_note: null,
        };
      },
    });
    renderApp(<SettingsPage />);
    await userEvent.click(within(await row("Personal")).getByRole("button", { name: "Move…" }));
    await userEvent.type(screen.getByLabelText("Location"), "/Users/example/Work");
    await userEvent.click(screen.getByRole("button", { name: "Move" }));
    const list = await screen.findByRole("region", { name: "Running sessions" });
    expect(refused).toBe(true);
    expect(within(list).getByText("AW-3")).toBeTruthy();
    expect(within(list).getByText("Fix the login page")).toBeTruthy();
    expect(within(list).getByText("AW-5")).toBeTruthy();
    // No CLI text in the app, and no Move button while the sessions run.
    expect(screen.queryByText(/aw session stop/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Move" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Stop sessions and move" }));
    expect(await screen.findByText("Moved to /Users/example/Work/Personal")).toBeTruthy();
    expect(call).toHaveBeenCalledWith("moveWorkspace", {
      ws: "ws-1",
      parent: "/Users/example/Work",
      stop_sessions: true,
    });
  });

  it("offers Change folder… in place of Move… for a missing folder", async () => {
    const call = installBridge({
      workspaces: () => [MISSING],
      setWorkspaceFolder: () => ({ workspace: WS, message: "ok", folder_note: null }),
    });
    renderApp(<SettingsPage />);
    const missing = await row("Personal");
    expect(within(missing).getByLabelText("The folder is missing")).toBeTruthy();
    expect(within(missing).queryByRole("button", { name: "Move…" })).toBeNull();
    await userEvent.click(within(missing).getByRole("button", { name: "Change folder…" }));
    await userEvent.type(screen.getByLabelText("Folder"), "/Users/example/Work/Personal");
    await userEvent.click(screen.getByRole("button", { name: "Use this folder" }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("setWorkspaceFolder", {
        ws: "ws-1",
        path: "/Users/example/Work/Personal",
      }),
    );
  });

  it("has no Move folder in the workspace switcher", async () => {
    installBridge({ workspaces: () => [WS] });
    shell();
    await userEvent.click((await screen.findAllByRole("button", { name: "Switch workspace" }))[0]!);
    await screen.findByRole("menuitem", { name: "Rename…" });
    expect(screen.queryByRole("menuitem", { name: /Move/ })).toBeNull();
  });
});
