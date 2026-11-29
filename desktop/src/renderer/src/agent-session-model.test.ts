// The rules of the section "Agent session" (openspec agent-session-link): the agents and hosts
// from the device health, the form from the last choices, the start body, the link rows and the
// Activity card.
import { describe, expect, it } from "vitest";
import type { SessionHostsReply } from "../../shared/channels.ts";
import {
  DEFAULT_CHOICES,
  deviceOffer,
  formFromChoices,
  linkRows,
  resolveForm,
  sessionCard,
  sessionProblem,
  startBody,
  type AgentDescription,
} from "./agent-session-model.ts";
import { CLAUDE, makeTask, ORCA } from "./testing.tsx";

const TMUX = { name: "tmux", label: "tmux", link: [{ key: "window", label: "tmux window" }] };

function hostsReply(
  devices: Record<string, { agents: AgentDescription[] | null; hosts: (typeof TMUX)[] | null }>,
): SessionHostsReply {
  return {
    device: "macbook-pro",
    devices: Object.entries(devices).map(([device, health]) => ({
      device,
      may_run: true,
      use_orca: false,
      checkouts: [],
      orca: null,
      ...health,
    })),
  };
}

const TWO = hostsReply({
  "macbook-pro": { agents: [CLAUDE], hosts: [TMUX, ORCA] },
  "ubuntu-01": { agents: [CLAUDE], hosts: [TMUX] },
});
const DEVICES = ["macbook-pro", "ubuntu-01"];

describe("deviceOffer", () => {
  it("gives the agents and hosts of the health of the device", () => {
    expect(deviceOffer(TWO, "macbook-pro", DEVICES, "claude").hosts.map((h) => h.name)).toEqual([
      "tmux",
      "orca",
    ]);
    const ubuntu = deviceOffer(TWO, "ubuntu-01", DEVICES, "claude");
    expect(ubuntu.hosts.map((h) => h.name)).toEqual(["tmux"]);
    expect(ubuntu.agents.map((a) => a.label)).toEqual(["Claude Code"]);
    expect(ubuntu.stale).toBe(false);
  });

  it("uses the first device of the project with health for a device with none, as stale", () => {
    const reply = hostsReply({
      "macbook-pro": { agents: [CLAUDE], hosts: [TMUX, ORCA] },
      "ubuntu-01": { agents: null, hosts: null },
    });
    const offer = deviceOffer(reply, "ubuntu-01", DEVICES, "claude");
    expect(offer.stale).toBe(true);
    expect(offer.agents[0]?.label).toBe("Claude Code");
  });

  it("gives the default agent in tmux with no health at all", () => {
    const offer = deviceOffer(undefined, "ubuntu-01", DEVICES, "claude");
    expect(offer.agents.map((a) => a.name)).toEqual(["claude"]);
    expect(offer.hosts.map((h) => h.name)).toEqual(["tmux"]);
    expect(offer.stale).toBe(false);
  });
});

const resolve = (form = formFromChoices(DEFAULT_CHOICES), blocked = false) =>
  resolveForm(form, {
    hosts: TWO,
    devices: DEVICES,
    defaultAgent: "claude",
    worktreeBlocked: () => blocked,
  });

describe("resolveForm", () => {
  it("fills the defaults: the first device, its first agent and host, the option defaults", () => {
    const { form } = resolve();
    expect(form).toMatchObject({
      start: true,
      agent: "claude",
      device: "macbook-pro",
      host: "tmux",
      mode: "skip",
      workIn: "worktree",
      agentOptions: { model: "default", agent_teams: false },
    });
  });

  it("drops a host that the device does not report and an option value that is not a choice", () => {
    const { form } = resolve({
      ...formFromChoices(DEFAULT_CHOICES),
      device: "ubuntu-01",
      host: "orca",
      agentOptions: { model: "gpt", agent_teams: true, other: "x" },
    });
    expect(form.host).toBe("tmux");
    expect(form.agentOptions).toEqual({ model: "default", agent_teams: true });
  });

  it("replaces a device that left the project with the first device", () => {
    expect(resolve({ ...formFromChoices(DEFAULT_CHOICES), device: "old-mini" }).form.device).toBe(
      "macbook-pro",
    );
  });

  it("selects Project checkout when the checkout has no commit", () => {
    expect(resolve(undefined, true).form.workIn).toBe("checkout");
  });
});

describe("startBody", () => {
  it("sends the assignee, the host and each session option", () => {
    const { form } = resolve({
      ...formFromChoices(DEFAULT_CHOICES),
      host: "orca",
      mode: "project",
      agentOptions: { model: "sonnet", agent_teams: true },
    });
    expect(startBody(form)).toEqual({
      assignee: "claude@macbook-pro",
      session_host: "orca",
      session_options: {
        permission_mode: null,
        work_in: "worktree",
        folder: null,
        switch_branch: true,
        agent_options: { model: "sonnet", agent_teams: true },
      },
    });
  });

  it("sends no host when the host list is not known", () => {
    expect(startBody(resolve().form, false)).not.toHaveProperty("session_host");
  });

  it("blocks Other folder with no absolute folder", () => {
    const form = { ...resolve().form, workIn: "folder" as const, folder: "work" };
    expect(sessionProblem(form)).toBe("Use an absolute folder, for example /work/billing-api.");
    expect(sessionProblem({ ...form, folder: "/work" })).toBeNull();
  });
});

describe("linkRows", () => {
  it("shows the host fields, then the agent fields, with the labels of the plugins", () => {
    const rows = linkRows(
      {
        host_ref: { worktree: "wt-1", terminal: "term-1", orca_session: "os-1" },
        agent_ref: { session_id: "s-1", name: "aw-AW-2" },
      },
      CLAUDE,
      ORCA,
    );
    expect(rows.map((r) => r.label)).toEqual([
      "Orca worktree",
      "Orca terminal",
      "Orca session",
      "Claude session",
      "Name",
    ]);
  });

  it("shows a key with no label as the key", () => {
    expect(linkRows({ host_ref: { pane: "%3" } }, undefined, TMUX)).toEqual([
      { key: "pane", label: "pane", value: "%3" },
    ]);
  });
});

describe("sessionCard", () => {
  const session = (reason: string | null, state: "running" | "ended" = "ended") =>
    ({
      session: "0193a000-0000-7000-8000-0000000000s1",
      device: "macbook-pro",
      state,
      reason,
    }) as never;

  it("gives No agent session for a task with no assignee and no session", () => {
    expect(sessionCard(makeTask({ assignee: null }))).toEqual({ kind: "none" });
  });

  it("gives nothing while an assigned task waits for its claim", () => {
    expect(sessionCard(makeTask())).toBeNull();
  });

  it("gives Session stopped with the cause for a crashed session", () => {
    const task = makeTask({ session: session("crashed") });
    expect(sessionCard(task)).toMatchObject({
      kind: "stopped",
      device: "macbook-pro",
      cause: "the agent exited",
      session: "0193a000-0000-7000-8000-0000000000s1",
    });
  });

  it("gives the reset time of a usage limit", () => {
    const task = makeTask({
      session: session(null, "running"),
      paused: {
        cause: "usage_limit",
        since: "2026-11-29T10:00:00Z",
        resumes_at: "2026-11-29T15:00:00Z",
        next_step: "",
        needs_human: false,
      },
    });
    expect(sessionCard(task)).toMatchObject({
      kind: "stopped",
      cause: "usage limit",
      resetsAt: "2026-11-29T15:00:00Z",
    });
  });

  it("gives nothing for a replaced session or a done task", () => {
    expect(sessionCard(makeTask({ session: session("replaced") }))).toBeNull();
    expect(sessionCard(makeTask({ assignee: null, stage: "done" }))).toBeNull();
  });
});
