// The stop and resume rules of a session whose pane is dead or gone (docs/phase-1.md 9.7.3, openspec
// agent-session-link). awd never resumes by itself: a dead pane stops the session with its cause,
// and only a person resume request opens it again. Pure functions, so the unit tests cover each rule
// with no tmux.

/** The exit status of aw-launch when awd did not answer /readyz in time. */
export const LAUNCH_NOT_READY_STATUS = 3;
/** The wait before AW opens a window again after the exit status 3. */
export const LAUNCH_WAIT_RETRY_MS = 30_000;
/** The exit-3 openings in a row of one start; after them the exit stops the session. */
export const MAX_LAUNCH_WAITS = 20;

export interface PaneEndInput {
  now: number;
  /** The exit status of the dead pane, or null when the window is gone. */
  status: number | null;
  /** The exit-3 openings in a row. */
  launchWaits: number;
  /** The clock time of the last window open, if known. */
  openedAt: number | undefined;
}

/**
 * What awd does with a pane that ended:
 * - `wait`: aw-launch exited with 3 (awd was not ready), and the 30 s wait is not over;
 * - `reopen`: the same open again after that wait (it is part of the start or resume of a person);
 * - `stopped`: the session stops with its cause, and waits for the person.
 */
export function paneEndPlan(input: PaneEndInput): "wait" | "reopen" | "stopped" {
  if (input.status !== LAUNCH_NOT_READY_STATUS || input.launchWaits >= MAX_LAUNCH_WAITS) {
    return "stopped";
  }
  if (input.openedAt !== undefined && input.now - input.openedAt < LAUNCH_WAIT_RETRY_MS) {
    return "wait";
  }
  return "reopen";
}

/** The cause of a stop with no person action, for the comment and the push. */
export function stopCause(input: {
  /** True when the host still shows the dead pane. */
  pane: boolean;
  /** The wall time in ms when the pane opened, if known. */
  opened: number | undefined;
  /** The boot time of the computer in ms (0: not known). */
  bootMs: number;
}): string {
  if (input.pane) return "the agent exited";
  if (input.opened !== undefined && input.bootMs > 0 && input.opened < input.bootMs) {
    return "the device restarted";
  }
  return "the window closed";
}

export interface ResumeModeInput {
  /** True when a prompt reached the agent (the first input or later). */
  firstSeen: boolean;
  /** True after the first SessionStart of the session. */
  started: boolean;
  /** The answer of the adapter: true, false, or undefined when it cannot tell. */
  conversation: boolean | undefined;
}

export type ResumeMode =
  /** `--resume` with the continue message, or with the first input when no prompt reached it. */
  | { action: "resume"; message: "continue" | "first" }
  /** `--session-id` with the first input; `lost` adds the note about the lost conversation. */
  | { action: "fresh"; lost: boolean };

/** How a person resume opens the session again. */
export function resumeMode(input: ResumeModeInput): ResumeMode {
  // A prompt reached the agent, but its transcript is gone: start the conversation again with a
  // note (review item 3).
  if (input.firstSeen && input.conversation === false) return { action: "fresh", lost: true };
  if (input.firstSeen) return { action: "resume", message: "continue" };
  if (input.conversation ?? input.started) return { action: "resume", message: "first" };
  return { action: "fresh", lost: false };
}

/** The note after the first input of a session whose conversation was lost (review item 3). */
export function lostNote(key: string): string {
  return `AW note: the earlier conversation of this session was lost (its transcript is gone). Read \`aw thread ${key}\` before you act: it has each message and each answer.`;
}
