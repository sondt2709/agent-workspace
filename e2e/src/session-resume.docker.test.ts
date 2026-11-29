// Only a person resumes a session (openspec agent-session-link) on 2 awd containers: the agent on
// macbook-pro is killed, and macbook-pro ends the session as crashed with its cause and starts no
// window by itself. The person resumes it from ubuntu-01 (`aw session resume`, the event
// session.resume_requested in the log of ubuntu-01). macbook-pro reads it through the sync and opens
// the same conversation with --resume. Run it with "task e2e". Each step writes one
// "EVIDENCE {json}" line to stdout.
import type { Task, ThreadReply } from "@aw/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  aw,
  awJson,
  compose,
  copyBetween,
  exec,
  waitFor,
  WORKSPACE,
  type Device,
} from "./compose.ts";

const A: Device = "macbook-pro";
const B: Device = "ubuntu-01";
const PROJECT_SLUG = "demo-api";
const CHECKOUT = "/aw/demo";
const GIT_USER = ["-c", "user.name=Agent", "-c", "user.email=agent@example.com"];
/**
 * The process of the agent: the fake agent of the image (AW_CLAUDE of e2e/docker/Dockerfile) names
 * its process "claude", as the real CLI does, so the command line starts with it.
 */
const AGENT = "^claude";

function evidence(step: string, data: Record<string, unknown>): void {
  process.stdout.write(`EVIDENCE ${JSON.stringify({ step, ...data })}\n`);
}

const status = (device: Device) =>
  awJson<{ engine: string; sync_id: string | null; peers: { connected: boolean }[] }>(device, [
    "sync",
    "status",
  ]);
const thread = (device: Device, task: string) =>
  awJson<ThreadReply>(device, ["thread", task, "--limit", "1000"]);
const data = (row: { event: { data: unknown } }) => row.event.data as Record<string, unknown>;
const agentPids = async (device: Device) => {
  const found = await exec(device, ["pgrep", "-f", AGENT]);
  return found.stdout.split("\n").filter((line) => line.trim() !== "");
};

beforeAll(async () => {
  await compose(["down", "-v", "--remove-orphans"]);
  const up = await compose(["up", "-d", "--build"]);
  if (up.code !== 0) throw new Error(`docker compose up failed: ${up.stderr}`);
  for (const device of [A, B]) {
    await waitFor(
      async () => (await status(device)).engine === "running",
      60_000,
      `engine on ${device}`,
    );
  }
}, 900_000);

afterAll(async () => {
  await compose(["down", "-v", "--remove-orphans"]);
});

describe("a person resumes a crashed session from another device", () => {
  let task: Task;
  let session = "";

  it("1. pairs the 2 devices and binds a checkout on macbook-pro", async () => {
    expect((await aw(A, ["workspace", "init", WORKSPACE, "--name", "demo"])).code).toBe(0);
    expect((await aw(A, ["project", "add", PROJECT_SLUG])).code).toBe(0);
    await exec(B, ["mkdir", "-p", `${WORKSPACE}/tasks`]);
    await copyBetween(A, B, WORKSPACE, ["tasks/workspace.yaml", "tasks/schemas"]);
    expect((await aw(B, ["workspace", "init", WORKSPACE])).code).toBe(0);
    const [idA, idB] = [(await status(A)).sync_id!, (await status(B)).sync_id!];
    const peer = (device: Device, id: string, name: Device, role: string) =>
      aw(device, [
        "sync",
        "peer",
        "add",
        id,
        `tcp://${name}:22300`,
        "--name",
        name,
        "--role",
        role,
      ]);
    expect((await peer(A, idB, B, "remote")).code).toBe(0);
    expect((await peer(B, idA, A, "local")).code).toBe(0);
    await waitFor(async () => (await status(A)).peers[0]?.connected, 30_000, "A connected to B");
    expect((await exec(A, ["git", "init", "-q", "-b", "main", CHECKOUT])).code).toBe(0);
    await exec(A, [
      "git",
      "-C",
      CHECKOUT,
      ...GIT_USER,
      "commit",
      "-q",
      "--allow-empty",
      "-m",
      "init",
    ]);
    const bound = await aw(A, ["binding", "set", PROJECT_SLUG, CHECKOUT]);
    expect(bound.code, bound.stderr).toBe(0);
  }, 180_000);

  it("2. a person starts a session on macbook-pro, and the agent answers", async () => {
    const reply = await awJson<{ task: Task }>(A, [
      "task",
      "create",
      "--project",
      PROJECT_SLUG,
      "--title",
      "Fix the flaky export test",
      "--start",
      "--agent",
      `claude@${A}`,
      "--first-message",
      "reply ready",
    ]);
    task = reply.task;
    const ready = await waitFor(
      async () =>
        (await thread(A, task.id)).events.find(
          (r) => r.type === "message.agent" && data(r).text === "ready",
        ),
      90_000,
      "the first answer of the agent on A",
    );
    const started = (await thread(A, task.id)).events.find((r) => r.type === "session.started")!;
    session = String(data(started).session);
    expect(data(started).agent_ref).toMatchObject({ session_id: session, name: task.key });
    evidence("started", { task: task.key, session, answer: data(ready).text });
  }, 120_000);

  it("3. the agent is killed: the session ends as crashed, and awd resumes nothing", async () => {
    expect(await agentPids(A)).not.toEqual([]);
    expect((await exec(A, ["pkill", "-KILL", "-f", AGENT])).code).toBe(0);
    const ended = await waitFor(
      async () =>
        (await thread(B, task.id)).events.find(
          (r) => r.type === "session.ended" && data(r).session === session,
        ),
      60_000,
      "session.ended on B",
    );
    expect(data(ended).reason).toBe("crashed");
    const comment = (await thread(B, task.id)).events.find(
      (r) => r.type === "comment.added" && String(data(r).text).startsWith("Session stopped on"),
    );
    expect(String(comment && data(comment).text)).toContain(`Session stopped on ${A}`);
    // No automatic action: 20 s later there is no resume and no agent process.
    await new Promise((resolve) => setTimeout(resolve, 20_000));
    const rows = (await thread(A, task.id)).events;
    expect(rows.some((r) => r.type === "session.resumed")).toBe(false);
    expect(await agentPids(A)).toEqual([]);
    evidence("crashed", {
      reason: data(ended).reason,
      comment: comment ? data(comment).text : null,
      resumed_after_20s: false,
    });
  }, 120_000);

  it("4. the person resumes it from ubuntu-01, and macbook-pro opens the same conversation", async () => {
    // The task and its stop reach ubuntu-01 through the sync first.
    await waitFor(
      async () =>
        (await thread(B, task.id)).events.some(
          (r) => r.type === "session.ended" && data(r).session === session,
        ),
      60_000,
      "the stopped session on B",
    );
    const asked = await aw(B, ["session", "resume", task.id]);
    expect(asked.code, asked.stderr).toBe(0);
    const resumed = await waitFor(
      async () =>
        (await thread(A, task.id)).events.find(
          (r) => r.type === "session.resumed" && data(r).session === session,
        ),
      90_000,
      "session.resumed on A",
    );
    const request = (await thread(A, task.id)).events.find(
      (r) => r.type === "session.resume_requested",
    )!;
    expect(request.event.dev).toBe(B);
    expect(String(request.event.by)).toBe(`human@${B}`);
    await waitFor(async () => (await agentPids(A)).length > 0, 30_000, "the agent runs on A again");
    // The launch file of the session names --resume with the same id (aw-launch reads it).
    const launch = await exec(A, ["sh", "-c", `cat /aw/state/sessions/${session}/launch.json`]);
    expect(launch.stdout).toContain(`"--resume"`);
    expect(launch.stdout).toContain(session);
    evidence("resumed", {
      request_from: request.event.dev,
      resumed_by: resumed.event.dev,
      same_session: data(resumed).session === session,
      agent_running: true,
    });
  }, 150_000);
});
