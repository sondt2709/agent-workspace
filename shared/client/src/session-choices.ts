// The last session choices of a project (openspec agent-session-link, design decision 7): what
// New task, the Inbox card "Create task" and Start session preselect. A pure rule: awd runs it for
// the route `getSessionChoices`; the phone runs the same cases in android/control
// (contracts/fixtures/session-choices/cases.json is the contract).
import { compareEventOrder, effectiveAgentOptions } from "@aw/schema";
import type { SessionChoices } from "./types.ts";

/** One `task.created` or `task.assigned` event of the project, as the log has it. */
export interface SessionChoiceEvent {
  type: string;
  hlc: string;
  dev: string;
  by: string;
  data: Record<string, unknown>;
}

/** The input of `lastSessionChoices`: the shape of the fixture cases. */
export interface SessionChoicesInput {
  project: { slug: string; devices: string[] };
  /** The agent and host names of the health of each device; a device with no health is absent. */
  devices: Record<string, { agents: string[]; hosts: string[] }>;
  test_servers: string[];
  credentials: string[];
  events: SessionChoiceEvent[];
}

type Options = SessionChoices["session_options"];

const DEFAULT_OPTIONS: Options = {
  permission_mode: "skip",
  work_in: "worktree",
  folder: null,
  switch_branch: true,
  agent_options: {},
};

const isPerson = (by: string) => by.startsWith("human@");

const newest = (events: SessionChoiceEvent[]): SessionChoiceEvent | undefined =>
  events.reduce<SessionChoiceEvent | undefined>(
    (best, e) => (best === undefined || compareEventOrder(e, best) > 0 ? e : best),
    undefined,
  );

const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

/**
 * The session options of an event, always with the 5 keys: a missing key is its default, and
 * permission_mode null is the project default. An event with no session options gets the defaults.
 */
function optionsOf(value: unknown): Options {
  if (!value || typeof value !== "object") return { ...DEFAULT_OPTIONS };
  const o = value as Record<string, unknown>;
  const mode = o.permission_mode;
  const workIn = o.work_in;
  return {
    permission_mode: mode === "default" || mode === "accept_edits" || mode === "skip" ? mode : null,
    work_in: workIn === "checkout" || workIn === "folder" ? workIn : "worktree",
    folder: text(o.folder),
    switch_branch: typeof o.switch_branch === "boolean" ? o.switch_branch : true,
    agent_options: effectiveAgentOptions({
      agent_teams: o.agent_teams === true,
      agent_options: (o.agent_options ?? {}) as Record<string, string | boolean>,
    }),
  };
}

/** The agent and the device of `agent@device`. */
function splitAssignee(assignee: string): { agent: string; device: string } | null {
  const at = assignee.indexOf("@");
  if (at <= 0 || at === assignee.length - 1) return null;
  return { agent: assignee.slice(0, at), device: assignee.slice(at + 1) };
}

/**
 * The last choices of a person in the project. Only events by `human@<device>` count, and the
 * newest is the greatest HLC. A value that is not valid any more falls back to the default.
 */
export function lastSessionChoices(input: SessionChoicesInput): SessionChoices {
  const events = input.events.filter(
    (e) => isPerson(e.by) && (e.type === "task.created" || e.type === "task.assigned"),
  );
  const created = newest(events.filter((e) => e.type === "task.created"));
  const started = newest(events.filter((e) => text(e.data.assignee) !== null));

  const testServer = text(created?.data.test_server);
  const credentials = Array.isArray(created?.data.credentials)
    ? (created.data.credentials as unknown[]).filter(
        (c): c is string => typeof c === "string" && input.credentials.includes(c),
      )
    : [];

  const devices = input.project.devices;
  const firstHealth = devices.map((d) => input.devices[d]).find((h) => h !== undefined);
  const healthOf = (device: string) => input.devices[device] ?? firstHealth;

  let agent: string | null = null;
  let device: string | null = null;
  let host: string | null = null;
  const chosen = started ? splitAssignee(text(started.data.assignee) ?? "") : null;
  if (devices.length > 0) {
    if (chosen && devices.includes(chosen.device)) {
      device = chosen.device;
      agent = chosen.agent;
      host = text(started?.data.session_host);
    } else {
      // No choice, or a device that left the project: the first device with its first agent and
      // host, because the earlier agent and host were for another device.
      device = devices[0]!;
    }
    const health = healthOf(device);
    if (health) {
      if (agent === null || !health.agents.includes(agent)) agent = health.agents[0] ?? null;
      if (host === null || !health.hosts.includes(host)) host = health.hosts[0] ?? null;
    }
  }

  return {
    start: created ? text(created.data.assignee) !== null : true,
    agent,
    device,
    session_host: host,
    session_options: started ? optionsOf(started.data.session_options) : { ...DEFAULT_OPTIONS },
    test_server: testServer !== null && input.test_servers.includes(testServer) ? testServer : null,
    credentials,
  };
}
