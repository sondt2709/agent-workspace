import { describe, expect, it } from "vitest";
import {
  nextOptions,
  shownOptions,
  worksInText,
  worktreeBlocked,
} from "./session-options-model.ts";
import { makeTask } from "./testing.tsx";

const withOptions = (extra: Record<string, unknown>) => makeTask({ key: "AW-1", ...extra });

describe("session options model", () => {
  it("reads Agent teams from agent_options, else from the older agent_teams", () => {
    const options = { permission_mode: null, work_in: "worktree", folder: null };
    const own = withOptions({
      session_options: { ...options, agent_teams: false, agent_options: { agent_teams: true } },
    });
    expect(nextOptions(own, "default").agent_teams).toBe(true);
    const old = withOptions({ session_options: { ...options, agent_teams: true } });
    expect(nextOptions(old, "default").agent_teams).toBe(true);
  });

  it("disables Separate worktree for a checkout with no commit on that device", () => {
    const hosts = {
      devices: [
        {
          device: "macbook-pro",
          checkouts: [
            { project: "my-notes", has_commit: false },
            { project: "billing-api", has_commit: true },
            { project: "docs", has_commit: null },
          ],
        },
      ],
    };
    expect(worktreeBlocked(hosts, "macbook-pro", "my-notes")).toBe(true);
    expect(worktreeBlocked(hosts, "macbook-pro", "billing-api")).toBe(false);
    expect(worktreeBlocked(hosts, "macbook-pro", "docs")).toBe(false);
    expect(worktreeBlocked(hosts, "ubuntu-01", "my-notes")).toBe(false);
    expect(worktreeBlocked(undefined, "macbook-pro", "my-notes")).toBe(false);
  });

  it("never shows the project skip for a task of an agent", () => {
    const agent = withOptions({ created_by: "claude@macbook-pro" });
    expect(nextOptions(agent, "skip").permission_mode).toBe("default");
    const person = withOptions({ created_by: "human@pixel-9" });
    expect(nextOptions(person, "skip").permission_mode).toBe("skip");
  });

  it("shows the running session values, else the next session", () => {
    const running = withOptions({
      session_options: null,
      session: {
        session: "s1",
        device: "macbook-pro",
        state: "running",
        cwd: "/home/user/.aw/worktrees/aw-AW-1",
        branch: "aw/AW-1",
        permission_mode: "skip",
        agent_teams: false,
        work_in: "worktree",
      },
    });
    const shown = shownOptions(running, "default");
    expect(shown).toMatchObject({ running: true, mode: "skip" });
    expect(worksInText(shown, "AW-1")).toBe("/home/user/.aw/worktrees/aw-AW-1 · branch aw/AW-1");
    const next = shownOptions(withOptions({}), "accept_edits");
    expect(next).toMatchObject({ running: false, mode: "accept_edits", path: null });
    expect(worksInText(next, "AW-1")).toBe("A separate worktree aw-AW-1 (next session)");
  });
});
