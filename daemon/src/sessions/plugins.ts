// The one place where awd joins the bundled session plugins (design decision 1): the tmux host, the
// optional Orca host (add-orca-session-host) and the registry of the agent plugins by name
// (openspec agent-plugin-description). A plugin never imports another plugin, and the rest of awd (the hook and
// launch binaries, the CLI) uses the plugins only through this file and the interfaces of
// @aw/plugin-api.
import { ClaudeAdapter, PLUGIN_DIR } from "@aw/agent-claude";
import { OrcaHost } from "@aw/host-orca";
import { findTmux, serverStartArgs, TmuxHost } from "@aw/host-tmux";
import type { AgentInfo, AgentRuntimeAdapter, SessionHost } from "@aw/plugin-api";
import { execa } from "execa";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { entryPath } from "../entry.ts";
import type { Logger } from "../log.ts";
import type { Settings } from "../settings.ts";
import type { SessionTools } from "./manager.ts";
import { launchFile, sessionPaths } from "./records.ts";

export const AW_LAUNCH = fileURLToPath(new URL("../../bin/aw-launch", import.meta.url));
export const AW_CLI = entryPath(import.meta.url, "../bin/aw");
export const AW_HOOK = entryPath(import.meta.url, "../bin/aw-hook");
export const AW_STATUSLINE = entryPath(import.meta.url, "../bin/aw-statusline");
export const SESSIONS_UNIT = "aw-sessions.service";

export type Runner = (command: string, args: string[]) => Promise<{ exitCode: number }>;

const execRunner: Runner = async (command, args) => ({
  exitCode: (await execa(command, args, { reject: false })).exitCode ?? 1,
});

/**
 * Linux: starts the tmux server outside the unit of awd, so a restart of awd
 * (`KillMode=control-group`) never stops the sessions (docs/architecture.md 4.6.1). First
 * `aw-sessions.service` when `aw service install` wrote it; else a transient scope of the systemd
 * user manager (`systemd-run --user --scope`), with a warning to run `aw service install` again.
 * Returns false on macOS, or when systemd cannot start it: the host then starts tmux itself.
 */
export async function startTmuxOutsideAwd(input: {
  platform: NodeJS.Platform;
  binary: string | null;
  socket: string;
  configFile: string;
  run?: Runner;
  warn?: (message: string) => void;
}): Promise<boolean> {
  if (input.platform !== "linux") return false;
  const run = input.run ?? execRunner;
  if ((await run("systemctl", ["--user", "cat", SESSIONS_UNIT])).exitCode === 0) {
    return (await run("systemctl", ["--user", "start", SESSIONS_UNIT])).exitCode === 0;
  }
  if (input.binary === null) return false;
  const scope = await run("systemd-run", [
    "--user",
    "--scope",
    "--quiet",
    "--collect",
    `--description=AW sessions (tmux -L ${input.socket})`,
    input.binary,
    ...serverStartArgs(input.socket, input.configFile),
  ]);
  if (scope.exitCode === 0) {
    input.warn?.(
      `${SESSIONS_UNIT} is not installed: tmux runs in a transient systemd scope. Run aw service install again.`,
    );
    return true;
  }
  input.warn?.(
    `${SESSIONS_UNIT} is not installed and systemd-run failed: tmux runs in the process tree of awd, so an awd restart can stop the sessions. Run aw service install again.`,
  );
  return false;
}

/** The tmux binary: `AW_TMUX`, else the first `tmux` in PATH that is not a shim. */
export async function hostBinary(settings: Settings): Promise<string | null> {
  return settings.sessions.tmux ?? (await findTmux(settings.sessions.path));
}

export async function makeHost(settings: Settings, log?: Logger): Promise<TmuxHost> {
  const binary = await hostBinary(settings);
  const configFile = join(settings.home, "run", "tmux.conf");
  return new TmuxHost({
    binary,
    socket: settings.sessions.tmuxSocket,
    configFile,
    startInUnit: () =>
      startTmuxOutsideAwd({
        platform: process.platform,
        binary,
        socket: settings.sessions.tmuxSocket,
        configFile,
        warn: (message) => log?.warn(message),
      }),
    warn: (message) => log?.warn(message),
  });
}

/**
 * The agent plugins by agent name (openspec agent-plugin-description): the name of an assignee
 * `<agent>@<device>` selects one. Only Claude Code exists in this phase.
 */
const AGENT_PLUGINS: Record<string, (settings: Settings) => AgentRuntimeAdapter> = {
  claude: (settings) =>
    new ClaudeAdapter({
      binary: settings.sessions.claude,
      configDir: settings.sessions.claudeConfigDir,
    }),
};

/** The names of the registered agent plugins. */
export function agentNames(): string[] {
  return Object.keys(AGENT_PLUGINS);
}

/** The error of an agent name that has no registered plugin. */
export class UnknownAgentError extends Error {
  readonly agent: string;

  constructor(agent: string) {
    super(`no agent plugin ${agent}`);
    this.name = "UnknownAgentError";
    this.agent = agent;
  }
}

/** The adapter of an agent by its name (default Claude Code). An unknown name throws. */
export function makeAdapter(settings: Settings, name = "claude"): AgentRuntimeAdapter {
  const make = Object.hasOwn(AGENT_PLUGINS, name) ? AGENT_PLUGINS[name] : undefined;
  if (!make) throw new UnknownAgentError(name);
  return make(settings);
}

/**
 * The adapter of a session by the agent of its launch file (aw-launch, aw-hook, aw-statusline). A
 * missing or unreadable launch file gives Claude Code; an unknown agent throws.
 */
export async function sessionAdapter(
  settings: Settings,
  session: string,
): Promise<AgentRuntimeAdapter> {
  let agent = "claude";
  try {
    const launch = launchFile.parse(
      JSON.parse(await readFile(sessionPaths(settings.home, session).launch, "utf8")),
    );
    agent = launch.agent ?? agent;
  } catch {
    // The default agent.
  }
  return makeAdapter(settings, agent);
}

/**
 * The Orca host: optional. A person selects it for a session, or as the default host of the device
 * ("Use Orca by default" in the bindings). It looks for Orca for the health, the forms and a start.
 */
export function makeOrcaHost(settings: Settings, log?: Logger): OrcaHost {
  return new OrcaHost({
    configured: settings.sessions.orca,
    path: settings.sessions.path,
    warn: (message) => log?.warn(message),
  });
}

export async function makeTools(
  settings: Settings,
  host: TmuxHost,
  log?: Logger,
): Promise<SessionTools> {
  // Each registered agent plugin with what its detect() found (device health `agents`).
  const agents = new Map<string, { adapter: AgentRuntimeAdapter; info: AgentInfo }>();
  for (const name of agentNames()) {
    const adapter = makeAdapter(settings, name);
    agents.set(name, { adapter, info: await adapter.detect() });
  }
  const main = agents.get("claude")!;
  return {
    host,
    hosts: new Map<string, SessionHost>([["orca", makeOrcaHost(settings, log)]]),
    adapter: main.adapter,
    agent: main.info,
    agents,
    pluginDir: PLUGIN_DIR,
    awLaunch: AW_LAUNCH,
    awCli: AW_CLI,
    awHook: AW_HOOK,
    awStatusline: AW_STATUSLINE,
  };
}
