// The session options of a task (openspec session-options): the permission mode, agent teams and
// where the session works. The pure rules of the task header and Properties; the rules of the
// dialogs are in agent-session-model.ts.
import type { Project, Task } from "../../shared/channels.ts";

export type PermissionMode = "default" | "accept_edits" | "skip";
export type WorkIn = "worktree" | "checkout" | "folder";

export const MODE_LABEL: Record<PermissionMode, string> = {
  default: "Default",
  accept_edits: "Accept edits",
  skip: "Skip permissions",
};

/** The help line of each mode in the project Settings and Settings → New projects. */
export const MODE_HELP: Record<PermissionMode, string> = {
  default: "The agent asks you before each command and each edit that has no rule.",
  accept_edits: "The agent edits files in its folder with no question. Commands still ask you.",
  skip: "The agent runs each command with no gate. Only you can set this; subtasks never get it.",
};

export const WORK_IN_LABEL: Record<WorkIn, string> = {
  worktree: "Separate worktree",
  checkout: "Project checkout",
  folder: "Other folder…",
};

export const CHECKOUT_WARNING = "This changes the branch and the files of your checkout.";
/** "Project checkout" with "Switch to the task branch" off. */
export const KEEP_BRANCH_WARNING =
  "The session works on the branch that is checked out, and changes the files of your checkout. AW makes no branch.";
/** The hint of a disabled "Separate worktree". */
export const NO_COMMIT_HINT =
  "This checkout has no commit yet. Make a first commit to use a separate worktree.";

/**
 * True when the health of `device` says that its checkout of `project` has no commit: then
 * "Separate worktree" is disabled. False when not known (openspec project-checkout-no-worktree).
 */
export function worktreeBlocked(
  hosts:
    | {
        devices: {
          device: string;
          checkouts: { project: string; has_commit?: boolean | null }[];
        }[];
      }
    | undefined,
  device: string,
  project: string | null,
): boolean {
  if (!device || !project) return false;
  const entry = hosts?.devices.find((d) => d.device === device);
  return entry?.checkouts.find((c) => c.project === project)?.has_commit === false;
}

/**
 * The warning of "Skip permissions" (check soc-1): the AW guard blocks the plain person commands,
 * but an agent that hides a command can still act as the person in AW (SECURITY.md).
 */
export const SKIP_WARNING =
  "The agent runs each command as you, with no gate. A hidden command can still act as you in AW: use it only for a task you trust.";

/** The session options of a task, as a person set them, or null. */
export interface TaskOptions {
  permission_mode: PermissionMode | null;
  agent_teams: boolean;
  /** The options of the agent plugin (openspec agent-session-link). */
  agent_options?: Record<string, string | boolean>;
  work_in: WorkIn;
  folder: string | null;
  switch_branch?: boolean;
}

/** The session of the task view with the fields of `session.started` (openspec session-options). */
export interface SessionFields {
  session: string;
  device: string;
  state: "running" | "ended";
  cwd: string | null;
  branch: string | null;
  permission_mode: PermissionMode | null;
  agent_teams: boolean | null;
  work_in: WorkIn | null;
}

function fields(task: Task) {
  const t = task as Task & {
    session_options?: TaskOptions | null;
    created_by?: string | null;
    session?: Partial<SessionFields> | null;
  };
  return {
    options: t.session_options ?? null,
    createdBy: t.created_by ?? null,
    session: t.session ?? null,
  };
}

/**
 * The project default mode (`project.yaml` `permission_mode`). A project with no value has the
 * product default `skip`; with no project, `default`.
 */
export function projectMode(project: Pick<Project, "permission_mode"> | undefined): PermissionMode {
  if (!project) return "default";
  const mode = project.permission_mode;
  return mode === "accept_edits" || mode === "default" ? mode : "skip";
}

/** Agent teams: `agent_options.agent_teams`, else the older `agent_teams`. */
function teamsOf(options: TaskOptions | null): boolean {
  const own = options?.agent_options?.agent_teams;
  return typeof own === "boolean" ? own : (options?.agent_teams ?? false);
}

/**
 * The options of the next session of the task: the task values, else the defaults. A project
 * `skip` counts only for a task that a person created (the rule of `effectiveSessionOptions`).
 */
export function nextOptions(task: Task, project: PermissionMode) {
  const { options, createdBy } = fields(task);
  const fallback = project === "skip" && !createdBy?.startsWith("human@") ? "default" : project;
  return {
    permission_mode: options?.permission_mode ?? fallback,
    agent_teams: teamsOf(options),
    work_in: options?.work_in ?? "worktree",
    folder: options?.work_in === "folder" ? options.folder : null,
    switch_branch: options?.switch_branch ?? true,
  };
}

/** The values that the task shows: the running session, else the next session. */
export interface ShownOptions {
  /** True: the values of a running session; false: the next session. */
  running: boolean;
  mode: PermissionMode;
  teams: boolean;
  /** The folder of the running or last session, or null. */
  path: string | null;
  branch: string | null;
  /** The device of that session, or null. */
  device: string | null;
  workIn: WorkIn;
  /** The folder of `work_in: folder` of the next session. */
  nextFolder: string | null;
  /** "Switch to the task branch" of the next session in the checkout. */
  nextSwitchBranch: boolean;
}

export function shownOptions(task: Task, project: PermissionMode): ShownOptions {
  const { session } = fields(task);
  const next = nextOptions(task, project);
  const running = session?.state === "running";
  return {
    running,
    mode: running ? (session.permission_mode ?? "default") : next.permission_mode,
    teams: running ? (session.agent_teams ?? false) : next.agent_teams,
    path: session?.cwd ?? null,
    branch: session?.cwd ? (session.branch ?? null) : null,
    device: session?.device ?? null,
    workIn: running ? (session.work_in ?? "worktree") : next.work_in,
    nextFolder: next.folder,
    nextSwitchBranch: next.switch_branch,
  };
}

/** The "Works in" line: the folder and the branch of the session, else where the next one works. */
export function worksInText(shown: ShownOptions, key: string | null): string {
  if (shown.path) {
    const where = `${shown.path}${shown.branch ? ` · branch ${shown.branch}` : " · no branch"}`;
    return shown.running ? where : `${where} (last session)`;
  }
  if (shown.workIn === "folder") return shown.nextFolder ?? "Other folder";
  if (shown.workIn === "checkout") {
    return shown.nextSwitchBranch
      ? "The project checkout (next session)"
      : "The project checkout on its own branch (next session)";
  }
  return `A separate worktree aw-${key ?? "<key>"} (next session)`;
}
