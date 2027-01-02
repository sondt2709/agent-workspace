// The pure rules of the section "Agent session" (openspec agent-session-link): the agents, the
// session hosts and the options that the plugins of a device describe in its health, the form of
// New task, the Inbox card and Start session from the last choices of the project, the body of a
// start, the link rows of a session, and the Activity card of a task with no or a stopped session.
import type { SessionChoices, SessionHostsReply, Task } from "../../shared/channels.ts";
import { sessionStopText } from "../../shared/pause-text.ts";
import { details, pauseLabel } from "./model.ts";
import type { PermissionMode, WorkIn } from "./session-options-model.ts";

/** One option of an agent plugin (`describe().options`). */
export interface PluginOption {
  key: string;
  label: string;
  kind: "boolean" | "choice";
  choices?: { value: string; label: string }[];
  default: string | boolean;
}

/** One link field of a plugin (`describe().link`): the key of the ref and its label. */
export interface LinkField {
  key: string;
  label: string;
}

export interface AgentDescription {
  name: string;
  label: string;
  options: PluginOption[];
  link: LinkField[];
}

export interface HostDescription {
  name: string;
  label: string;
  link: LinkField[];
}

type HostsEntry = SessionHostsReply["devices"][number] & {
  agents?: AgentDescription[] | null;
  hosts?: HostDescription[] | null;
};

function entryOf(hosts: SessionHostsReply | undefined, device: string): HostsEntry | undefined {
  return hosts?.devices.find((d) => d.device === device);
}

/** The session hosts that a start can ask for (`session_host` of `task.assigned`). */
export type SessionHostName = "tmux" | "orca";
const HOST_NAMES: ReadonlySet<string> = new Set(["tmux", "orca"]);

/** The choices of "Runs in": both hosts for each device (openspec orca-always-in-runs-in). */
export const RUNS_IN: readonly { value: SessionHostName; label: string }[] = [
  { value: "tmux", label: "tmux" },
  { value: "orca", label: "Orca" },
];

/** What a device offers: its agents and hosts, and `stale` when they come from another device. */
export interface DeviceOffer {
  agents: AgentDescription[];
  hosts: HostDescription[];
  /** True: the device has no health, so the lists come from another device ("No recent update"). */
  stale: boolean;
}

/**
 * The agents and the hosts of `device`, from its health. A device with no health uses the health
 * of the first device of the project that has one (the rule of contracts/fixtures/session-choices).
 * With no health at all (an older awd), the default agent of the project in tmux.
 */
export function deviceOffer(
  hosts: SessionHostsReply | undefined,
  device: string,
  projectDevices: readonly string[],
  defaultAgent: string,
): DeviceOffer {
  const own = entryOf(hosts, device);
  const healthy = (e: HostsEntry | undefined) => !!e && Array.isArray(e.agents);
  const source = healthy(own)
    ? own
    : projectDevices.map((d) => entryOf(hosts, d)).find((e) => healthy(e));
  if (!source) {
    return {
      agents: [{ name: defaultAgent, label: defaultAgent, options: [], link: [] }],
      hosts: [{ name: "tmux", label: "tmux", link: [] }],
      stale: false,
    };
  }
  const agents = source.agents ?? [];
  const list = (source.hosts ?? []).filter((h) => HOST_NAMES.has(h.name));
  return {
    agents:
      agents.length > 0
        ? agents
        : [{ name: defaultAgent, label: defaultAgent, options: [], link: [] }],
    hosts: list.length > 0 ? list : [{ name: "tmux", label: "tmux", link: [] }],
    stale: source !== own,
  };
}

/**
 * Why a new session of `device` cannot run in Orca, or null. This device gives its Orca state of now
 * with the reason. Another device gives only the hosts of its last health.
 */
export function orcaProblem(
  hosts: SessionHostsReply | undefined,
  device: string,
  projectDevices: readonly string[],
): string | null {
  const live = device === hosts?.device ? entryOf(hosts, device)?.orca : null;
  if (live) {
    if (live.available) return null;
    return `Orca is not available on ${device}${live.reason ? `: ${live.reason}` : "."}`;
  }
  const reported = deviceOffer(hosts, device, projectDevices, "").hosts;
  return reported.some((h) => h.name === "orca") ? null : `Orca is not available on ${device}.`;
}

/** The values of the section. `mode: "project"` sends no permission mode (the project default). */
export interface AgentSessionForm {
  /** "Start a session now" (true) or "Do not start a session" (false). */
  start: boolean;
  agent: string;
  device: string;
  host: string;
  mode: "project" | PermissionMode;
  workIn: WorkIn;
  /** The absolute folder of "Other folder…", else "". */
  folder: string;
  switchBranch: boolean;
  agentOptions: Record<string, string | boolean>;
}

/** The choices when awd cannot give them (an older awd): the defaults of the rule. */
export const DEFAULT_CHOICES: SessionChoices = {
  start: true,
  agent: null,
  device: null,
  session_host: null,
  session_options: {
    permission_mode: "skip",
    work_in: "worktree",
    folder: null,
    switch_branch: true,
    agent_options: {},
  },
  test_server: null,
  credentials: [],
};

/** The form from the last choices of the project. */
export function formFromChoices(choices: SessionChoices): AgentSessionForm {
  const o = choices.session_options;
  return {
    start: choices.start,
    agent: choices.agent ?? "",
    device: choices.device ?? "",
    host: choices.session_host ?? "",
    mode: o.permission_mode ?? "project",
    workIn: o.work_in,
    folder: o.folder ?? "",
    switchBranch: o.switch_branch,
    agentOptions: { ...o.agent_options },
  };
}

/** The value of one option: a valid value of the form, else the default of the plugin. */
function optionValue(option: PluginOption, value: string | boolean | undefined) {
  if (option.kind === "boolean") return typeof value === "boolean" ? value : option.default;
  const valid = (option.choices ?? []).some((c) => c.value === value);
  return typeof value === "string" && valid ? value : option.default;
}

/** The form with each value that is not valid any more replaced, and what the device offers. */
export interface ResolvedSession {
  form: AgentSessionForm;
  offer: DeviceOffer;
  /** The description of the selected agent. */
  agent: AgentDescription;
}

/**
 * Replaces each value that the project or the device does not have: a device that is not in the
 * project (the first device), an agent or a host that the device cannot use (the first one),
 * an option of another agent. A blocked "Separate worktree" becomes "Project checkout".
 */
export function resolveForm(
  form: AgentSessionForm,
  input: {
    hosts: SessionHostsReply | undefined;
    devices: readonly string[];
    defaultAgent: string;
    worktreeBlocked: (device: string) => boolean;
    /** The check of a selected Orca runs: Orca stays selected until its result. */
    checkingOrca?: boolean;
  },
): ResolvedSession {
  const device = input.devices.includes(form.device) ? form.device : (input.devices[0] ?? "");
  const offer = deviceOffer(input.hosts, device, input.devices, input.defaultAgent);
  const agent = offer.agents.find((a) => a.name === form.agent) ?? offer.agents[0]!;
  const usable =
    form.host === "orca"
      ? input.checkingOrca === true || orcaProblem(input.hosts, device, input.devices) === null
      : offer.hosts.some((h) => h.name === form.host);
  const host = usable ? form.host : offer.hosts[0]!.name;
  const agentOptions =
    agent.options.length === 0
      ? { ...form.agentOptions }
      : Object.fromEntries(
          agent.options.map((o) => [o.key, optionValue(o, form.agentOptions[o.key])]),
        );
  const workIn =
    form.workIn === "worktree" && input.worktreeBlocked(device) ? "checkout" : form.workIn;
  return {
    form: { ...form, device, agent: agent.name, host, agentOptions, workIn },
    offer,
    agent,
  };
}

/** The problem that blocks the start, or null. */
export function sessionProblem(form: Pick<AgentSessionForm, "device" | "workIn" | "folder">) {
  if (!form.device) return "The project has no device.";
  if (form.workIn !== "folder") return null;
  if (form.folder.trim() === "") return "Choose the folder of the session.";
  if (!form.folder.startsWith("/")) return "Use an absolute folder, for example /work/billing-api.";
  return null;
}

/** The session options of the form, with each key: the session gets these values. */
export function sessionOptionsOf(form: AgentSessionForm) {
  return {
    permission_mode: form.mode === "project" ? null : form.mode,
    work_in: form.workIn,
    folder: form.workIn === "folder" ? form.folder.trim() : null,
    switch_branch: form.workIn === "checkout" ? form.switchBranch : true,
    agent_options: { ...form.agentOptions },
  };
}

/**
 * The body of a start: `startSession`, or the start fields of `createTask`. `hostKnown` false (the
 * host list failed): no `session_host`, so awd uses the checkout binding.
 */
export function startBody(form: AgentSessionForm, hostKnown = true) {
  return {
    assignee: `${form.agent}@${form.device}`,
    ...(hostKnown && HOST_NAMES.has(form.host)
      ? { session_host: form.host as SessionHostName }
      : {}),
    session_options: sessionOptionsOf(form),
  };
}

/** One row of a session link: the label of the plugin field, else the key. */
export interface LinkRow {
  key: string;
  label: string;
  value: string;
}

/**
 * The link rows of a session: the fields of the host, then of the agent, in the order of their
 * description. A key with no description shows with the key as its label.
 */
export function linkRows(
  refs: { agent_ref?: Record<string, string> | null; host_ref?: Record<string, string> | null },
  agent: Pick<AgentDescription, "link"> | undefined,
  host: Pick<HostDescription, "link"> | undefined,
): LinkRow[] {
  const rows = (ref: Record<string, string> | null | undefined, fields: LinkField[]) => {
    if (!ref) return [];
    const known = fields
      .filter((f) => typeof ref[f.key] === "string" && ref[f.key] !== "")
      .map((f) => ({ key: f.key, label: f.label, value: ref[f.key]! }));
    const rest = Object.entries(ref)
      .filter(([k, v]) => v !== "" && !fields.some((f) => f.key === k))
      .map(([key, value]) => ({ key, label: key, value }));
    return [...known, ...rest];
  };
  return [...rows(refs.host_ref, host?.link ?? []), ...rows(refs.agent_ref, agent?.link ?? [])];
}

/** The text of the cause of a stop: the end reason of the session. */
export const stopCause = sessionStopText;

/** The end reasons that wait for a person: the card "Session stopped". */
const STOPPED: ReadonlySet<string> = new Set(["crashed", "stopped", "device_restart"]);

/** The Activity card of the agent session of a task, or null. */
export type SessionCard =
  | { kind: "none" }
  | {
      kind: "stopped";
      device: string;
      cause: string;
      /** The current session, for "Resume session"; null with no session. */
      session: string | null;
      /** The reset time of a usage limit (ISO), else null. */
      resetsAt: string | null;
      /** The pause is an expired login: the card shows "Sign in". */
      signIn: boolean;
      /** False when the device of the session was revoked: only a new session continues. */
      resumable: boolean;
    }
  | null;

/**
 * "No agent session" for an open task with no session that waits for no start (no assignee, or a
 * start that failed); "Session stopped on <device>: <cause>" when the current session stopped or
 * crashed, or a pause needs the person (a usage limit too, with its reset time).
 */
export function sessionCard(task: Task): SessionCard {
  if (task.stage === "done" || task.archived) return null;
  const d = details(task);
  const session = d.session;
  const pause = d.paused;
  if (pause && (pause.needs_human || pause.cause.startsWith("usage_limit"))) {
    return {
      kind: "stopped",
      device: session?.device ?? task.owner ?? "",
      cause: pauseLabel(pause),
      session: session?.session ?? null,
      resetsAt: pause.cause.startsWith("usage_limit") ? pause.resumes_at : null,
      signIn: pause.cause === "login_expired",
      resumable: pause.cause !== "device_revoked",
    };
  }
  if (session && session.state === "ended" && STOPPED.has(session.reason ?? "")) {
    return {
      kind: "stopped",
      device: session.device,
      cause: stopCause(session.reason),
      session: session.session,
      resetsAt: null,
      signIn: false,
      resumable: true,
    };
  }
  if (session) return null;
  const failure = (task as Task & { start_failure?: { retrying: boolean } | null }).start_failure;
  if (task.assignee === null || (failure && !failure.retrying)) return { kind: "none" };
  return null;
}

/** The agent of the current session of a task: the agent part of the assignee. */
export function sessionAgent(task: Task, defaultAgent: string): string {
  return task.assignee?.split("@")[0] || defaultAgent;
}
