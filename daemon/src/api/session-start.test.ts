// Route tests of Start session, Resume session and the last session choices (openspec
// agent-session-link, spec agent-session-control). The test daemon runs no sessions: the tests
// check the person events that the routes write.
import { AwApiError } from "@aw/client";
import { DesktopClient } from "@aw/client/desktop";
import { SetupClient } from "@aw/client/setup";
import { eventV1 } from "@aw/schema";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { healthDocument } from "../continuity/health.ts";
import { otherDevice, startTestDaemon, type TestDaemon } from "../testing.ts";

let d: TestDaemon;
beforeEach(async () => {
  d = await startTestDaemon({ workspace: true });
});
afterEach(async () => {
  await d.close();
});

async function apiError(promise: Promise<unknown>): Promise<AwApiError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AwApiError);
  return error as AwApiError;
}

const create = (extra: Record<string, unknown> = {}) =>
  d.client.createTask("-", {
    project: "billing-api",
    title: "Fix the flaky invoice test",
    first_message: "The invoice test fails 1 time in 5 on CI.",
    ...extra,
  });

async function logLines(task: string, device = "macbook-pro") {
  const text = await readFile(join(d.folder, "tasks", task, "log", `${device}.jsonl`), "utf8");
  return text
    .trimEnd()
    .split("\n")
    .map((line) => eventV1.parse(JSON.parse(line)));
}

async function writeHealth(device: string, agents: string[], hosts: string[]) {
  const files =
    device === "macbook-pro" ? d.server.daemon.workspace().files : otherDevice(d.folder, device);
  await files.writeDocument(`tasks/devices/${device}/health.yaml`, {
    ...healthDocument({
      device,
      updated: "2026-11-29T08:00:00.000Z#0000",
      bootTime: "2026-11-29T07:00:00.000Z",
      versions: {},
      sessions: [],
      usage: null,
      loginExpiresAt: null,
      disk: 10,
    }),
    agents: agents.map((name) => ({
      name,
      label: name === "claude" ? "Claude Code" : name,
      options: [{ key: "agent_teams", label: "Agent teams", kind: "boolean", default: false }],
      link: [{ key: "session_id", label: "Session id" }],
    })),
    hosts: hosts.map((name) => ({ name, label: name, link: [] })),
  });
}

describe("start session", () => {
  it("writes a person task.assigned with the host and the session options", async () => {
    const { task } = await create();
    const reply = await d.client.startSession("-", "AW-1", {
      assignee: "claude@ubuntu-01",
      session_host: "orca",
      session_options: { permission_mode: "skip", agent_options: { model: "sonnet" } },
    });
    expect(reply.applied).toBe(true);
    expect(reply.task.assignee).toBe("claude@ubuntu-01");
    const assigned = (await logLines(task.id)).find((e) => e.type === "task.assigned");
    expect(assigned).toMatchObject({
      by: "human@macbook-pro",
      data: {
        assignee: "claude@ubuntu-01",
        session_host: "orca",
        session_options: { permission_mode: "skip", agent_options: { model: "sonnet" } },
      },
    });
  });

  it("gives 400 for an assignee that is not agent@device", async () => {
    await create();
    const error = await apiError(d.client.startSession("-", "AW-1", { assignee: "nobody" }));
    expect(error.status).toBe(400);
  });

  it("has no assign route any more", async () => {
    const { task } = await create();
    const error = await apiError(
      d.client.request("POST", `/v1/workspaces/-/tasks/${task.id}/assign`, z.unknown(), {
        body: { assignee: "claude@ubuntu-01" },
      }),
    );
    expect(error.status).toBe(404);
  });
});

describe("resume session", () => {
  async function started(task: string) {
    const ws = d.server.daemon.workspace();
    const session = ws.files.newId();
    await ws.files.writeEvent(`tasks/${task}/log/macbook-pro.jsonl`, "session.started", {
      session,
      host: "tmux",
      cwd: "/work/billing-api",
    });
    await ws.files.writeEvent(`tasks/${task}/log/macbook-pro.jsonl`, "session.ended", {
      session,
      reason: "crashed",
    });
    await ws.refresh();
    return session;
  }

  it("writes a person session.resume_requested for the current session", async () => {
    const { task } = await create();
    const session = await started(task.id);
    const reply = await d.client.resumeSession("-", "AW-1", session);
    expect(reply.applied).toBe(true);
    const request = (await logLines(task.id)).find((e) => e.type === "session.resume_requested");
    expect(request).toMatchObject({ by: "human@macbook-pro", data: { session } });
  });

  it("gives 404 for an unknown session and 409 for an older session", async () => {
    const { task } = await create();
    const older = await started(task.id);
    await started(task.id);
    const unknown = d.server.daemon.workspace().files.newId();
    expect((await apiError(d.client.resumeSession("-", "AW-1", unknown))).status).toBe(404);
    const conflict = await apiError(d.client.resumeSession("-", "AW-1", older));
    expect(conflict.status).toBe(409);
    expect(conflict.code).toBe("conflict");
    expect((await logLines(task.id)).some((e) => e.type === "session.resume_requested")).toBe(
      false,
    );
  });
});

describe("session choices", () => {
  it("gives the defaults of a project with no task of a person", async () => {
    await writeHealth("macbook-pro", ["claude"], ["tmux", "orca"]);
    await d.server.daemon.workspace().refresh();
    expect(await d.client.sessionChoices("-", "billing-api")).toEqual({
      start: true,
      agent: "claude",
      device: "macbook-pro",
      session_host: "tmux",
      session_options: {
        permission_mode: "skip",
        work_in: "worktree",
        folder: null,
        switch_branch: true,
        agent_options: {},
      },
      test_server: null,
      credentials: [],
    });
  });

  it("gives the last choices of a person in the project", async () => {
    await new SetupClient(d.client).editProject("-", "billing-api", {
      devices: ["macbook-pro", "ubuntu-01"],
      test_servers: ["staging-1"],
    });
    await writeHealth("macbook-pro", ["claude"], ["tmux", "orca"]);
    await writeHealth("ubuntu-01", ["claude"], ["tmux"]);
    await d.server.daemon.workspace().refresh();
    await create({
      assignee: "claude@macbook-pro",
      session_host: "orca",
      session_options: { permission_mode: "accept_edits", work_in: "checkout" },
      test_server: "staging-1",
    });
    // Start session on another task of the project: the newest agent fields.
    await create();
    await d.client.startSession("-", "AW-2", {
      assignee: "claude@ubuntu-01",
      session_options: { permission_mode: "default", agent_options: { agent_teams: true } },
    });
    // An agent task.created never counts.
    await d.server.daemon
      .workspace()
      .createTask(
        { project: "billing-api", title: "Sub", first_message: "m", test_server: "staging-1" },
        "claude@macbook-pro",
      );
    const choices = await d.client.sessionChoices("-", "billing-api");
    expect(choices).toEqual({
      start: false,
      agent: "claude",
      device: "ubuntu-01",
      session_host: "tmux",
      session_options: {
        permission_mode: "default",
        work_in: "worktree",
        folder: null,
        switch_branch: true,
        agent_options: { agent_teams: true },
      },
      test_server: null,
      credentials: [],
    });
  });

  it("gives 404 for an unknown project", async () => {
    expect((await apiError(d.client.sessionChoices("-", "nothing"))).status).toBe(404);
  });
});

describe("agent task_create", () => {
  it("never writes an assignee for an agent actor", async () => {
    const reply = await d.server.daemon.workspace().createTask(
      {
        project: "billing-api",
        title: "Sub",
        first_message: "m",
        assignee: "claude@macbook-pro",
        session_host: "orca",
        session_options: { permission_mode: "skip" },
      },
      "claude@macbook-pro",
    );
    expect(reply.task.assignee).toBeNull();
    const created = (await logLines(reply.task.id)).find((e) => e.type === "task.created");
    expect(created?.data).toMatchObject({ assignee: null });
    expect(created?.data).not.toHaveProperty("session_host");
    expect(created?.data).not.toHaveProperty("session_options");
  });
});

describe("session hosts", () => {
  it("gives the agents and hosts of the health of each device, null with no health", async () => {
    const ubuntu = otherDevice(d.folder, "ubuntu-01");
    await ubuntu.writeDocument("tasks/devices/ubuntu-01/bindings.yaml", {
      kind: "bindings",
      schema: 1,
      device: "ubuntu-01",
      may_run: true,
      use_orca: false,
      checkouts: [],
    });
    await writeHealth("macbook-pro", ["claude"], ["tmux", "orca"]);
    await d.server.daemon.workspace().refresh();
    const reply = await new DesktopClient(d.client).sessionHosts("-");
    const mac = reply.devices.find((e) => e.device === "macbook-pro");
    expect(mac?.agents?.map((a) => a.name)).toEqual(["claude"]);
    expect(mac?.agents?.[0]?.options[0]).toMatchObject({ key: "agent_teams", kind: "boolean" });
    expect(mac?.hosts?.map((h) => h.name)).toEqual(["tmux", "orca"]);
    const other = reply.devices.find((e) => e.device === "ubuntu-01");
    expect(other).toMatchObject({ agents: null, hosts: null });
  });
});
