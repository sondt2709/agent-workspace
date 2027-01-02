// The Inbox of this device (openspec inbox-mattermost, inbox-project-sessions): one collector for
// each open workspace whose source names this device, the loop that runs them, and the tokens of
// the Inbox sessions.
import type { CardView, Clock, SourceView } from "@aw/core";
import type { Source } from "@aw/plugin-api";
import type { HealthInbox } from "@aw/schema";
import { MattermostSource } from "@aw/source-mattermost";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { Logger } from "../log.ts";
import { SessionTokens } from "../mcp/tokens.ts";
import { readBindings } from "../service/setup.ts";
import type { WorkspaceService } from "../service/workspace.ts";
import type { SessionTools } from "../sessions/manager.ts";
import type { Settings } from "../settings.ts";
import { Collector } from "./collector.ts";
import { topicLaunch, TriageSession } from "./triage.ts";

/** The wait between 2 steps of the loop. A change of the workspace runs a step at once. */
export const INBOX_TICK_MS = 5000;

export interface InboxManagerOptions {
  settings: Settings;
  log: Logger;
  clock: Clock;
  /** The value of a credential of a workspace (the token of a source). */
  credential: (workspace: string, name: string) => Promise<string>;
  /** The session tools (tmux, Claude Code, aw-launch), or null when they are missing. */
  tools: () => Promise<SessionTools | null>;
  /** A source for a configuration; default: the Mattermost plugin. Tests give a fake. */
  openSource?: (source: SourceView, token: string) => Source;
  /** Sends the push of a card with urgency high. */
  push?: (service: WorkspaceService, card: CardView) => Promise<void>;
  /** Sends the push of an Inbox session that stopped by itself, with the cause. */
  pushStopped?: (service: WorkspaceService, cause: string) => Promise<void>;
  tickMs?: number;
  /** The registered workspace folders of this device. Default: the folder of the workspace. */
  workspaceFolders?: () => string[];
}

interface Entry {
  service: WorkspaceService;
  collector: Collector;
}

export class InboxManager {
  readonly #o: InboxManagerOptions;
  readonly #entries = new Map<string, Entry>();
  /** The tokens of the triage sessions: their own set, so a task token never opens them. */
  readonly tokens: SessionTokens;
  #stopped = false;
  #wake: (() => void) | null = null;
  #loop: Promise<void> | null = null;

  constructor(options: InboxManagerOptions) {
    this.#o = options;
    this.tokens = new SessionTokens(options.settings.home);
  }

  #stateDir(workspace: string): string {
    return join(this.#o.settings.home, "inbox", workspace);
  }

  /** Adds an open workspace. */
  async attach(service: WorkspaceService): Promise<void> {
    if (this.#entries.has(service.id)) return;
    const stateDir = this.#stateDir(service.id);
    await mkdir(stateDir, { recursive: true, mode: 0o700 });
    const entry: Entry = { service, collector: null as unknown as Collector };
    entry.collector = new Collector({
      service,
      clock: this.#o.clock,
      log: this.#o.log.child({ module: "inbox", workspace: service.id }),
      stateDir,
      openSource: async (source) => {
        const token = await this.#o.credential(service.id, source.credential);
        return this.#o.openSource
          ? this.#o.openSource(source, token)
          : new MattermostSource({ url: source.server_url, token });
      },
      triage: (id, session) =>
        new TriageSession({
          settings: this.#o.settings,
          log: this.#o.log.child({ module: "triage", workspace: service.id, session: session.key }),
          tools: this.#o.tools,
          tokens: this.tokens,
          workspace: service.id,
          stateDir,
          knowledgeDir: join(service.root, "knowledge"),
          linkedDirs: () => service.knowledge.linkedPaths(),
          imagesDir: join(service.root, "tasks", "inbox", "artifacts"),
          // The checkouts of the projects of the topic in bindings.yaml of this device (design 6).
          checkouts: async () => {
            if (session.topic.projects.length === 0) return [];
            const bindings = await readBindings(service).catch(() => null);
            return (bindings?.checkouts ?? [])
              .filter((c) => session.topic.projects.includes(c.project))
              .map((c) => c.path);
          },
          session: id,
          key: session.key,
          topic: session.topic.name,
          projects: session.topic.projects,
          model: this.#o.settings.sessions.claudeModel,
          launch: topicLaunch(session.topic.session),
          device: service.device.slug,
          useOrca: async () => (await readBindings(service).catch(() => null))?.use_orca ?? false,
          workspaceFolders: () => [service.root, ...(this.#o.workspaceFolders?.() ?? [])],
        }),
      ...(this.#o.push ? { pushHigh: (card) => this.#o.push!(service, card) } : {}),
      ...(this.#o.pushStopped
        ? { pushStopped: (_source, cause) => this.#o.pushStopped!(service, cause) }
        : {}),
    });
    this.#entries.set(service.id, entry);
    // The sessions that an earlier awd started keep their tokens.
    await entry.collector.load();
    for (const id of entry.collector.sessionIds()) await this.tokens.load(id);
  }

  /** Starts the loop. */
  start(): void {
    if (this.#loop) return;
    this.#loop = this.#run();
  }

  async #run(): Promise<void> {
    while (!this.#stopped) {
      for (const entry of [...this.#entries.values()]) {
        if (this.#stopped) break;
        if (!entry.service.ready) continue;
        try {
          await entry.collector.tick();
        } catch (error) {
          this.#o.log.error({ err: error, workspace: entry.service.id }, "The inbox step failed");
        }
      }
      if (this.#stopped) break;
      await Promise.race([
        this.#o.clock.sleep(this.#o.tickMs ?? INBOX_TICK_MS),
        new Promise<void>((resolve) => {
          this.#wake = resolve;
        }),
      ]);
      this.#wake = null;
    }
  }

  /** A workspace changed: run a step soon (a "Run now", a reply, an ask). */
  changed(): void {
    this.#wake?.();
  }

  /**
   * The Inbox session of a token: its workspace, its Claude session id and its key (a project, or
   * `_none`), or null.
   */
  triageOf(token: string): { workspace: string; session: string; key: string } | null {
    const session = this.tokens.session(token);
    if (session === null) return null;
    for (const [workspace, entry] of this.#entries) {
      const key = entry.collector.sessionOf(session);
      if (key !== null) return { workspace, session, key };
    }
    return null;
  }

  /** The pane process of each open Inbox session: the peer check of the local API. */
  runningPanes(): { session: string; pid: number; topic: string }[] {
    return [...this.#entries.values()].flatMap((entry) => entry.collector.panes());
  }

  collector(workspace: string): Collector | null {
    return this.#entries.get(workspace)?.collector ?? null;
  }

  health(workspace: string): HealthInbox | null {
    return this.#entries.get(workspace)?.collector.health() ?? null;
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    this.#wake?.();
    await this.#loop;
  }
}
