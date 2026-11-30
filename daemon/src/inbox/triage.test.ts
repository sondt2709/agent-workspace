// The launch of the triage session (openspec inbox-mattermost, design 6, review of PR #8): the
// session reads messages of other people, so it starts as a session of untrusted input: no user
// settings, only the AW MCP server, read-only tools in the knowledge folder, and no prompt.
import { ClaudeAdapter, UNTRUSTED_MCP_TOOLS } from "@aw/agent-claude";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Logger } from "../log.ts";
import { SessionTokens } from "../mcp/tokens.ts";
import type { SessionTools } from "../sessions/manager.ts";
import { sessionPaths } from "../sessions/records.ts";
import type { Settings } from "../settings.ts";
import { TriageSession } from "./triage.ts";

let home: string | null = null;
afterEach(async () => {
  if (home) await rm(home, { recursive: true, force: true });
  home = null;
});

const log = { info() {}, warn() {}, error() {}, child: () => log } as unknown as Logger;

async function startSession(projects: string[], checkouts: string[], withImages = false) {
  home = await mkdtemp(join(tmpdir(), "aw-triage-"));
  const opened: { command: string[] }[] = [];
  const tools = {
    host: {
      open: (o: { command: string[] }) => {
        opened.push(o);
        return Promise.resolve({
          host: "tmux",
          window: "aw-triage",
          pane: "%1",
          pid: 1,
          pgid: 1,
        });
      },
      alive: () => Promise.resolve(false),
    },
    adapter: new ClaudeAdapter({ binary: "/usr/bin/claude" }),
    agent: { covered: true },
    pluginDir: "/opt/aw/plugin",
    awLaunch: "/opt/aw/bin/aw-launch",
  } as unknown as SessionTools;
  const knowledge = join(home, "AW", "Personal", "knowledge");
  const images = join(home, "AW", "Personal", "tasks", "inbox", "artifacts");
  const settings = {
    home,
    userHome: home,
    socketPath: join(home, "run", "awd.sock"),
    sessions: { claude: "/usr/bin/claude", path: "/usr/bin", claudeConfigEnv: null },
  } as unknown as Settings;
  const triage = new TriageSession({
    settings,
    log,
    tools: () => Promise.resolve(tools),
    tokens: new SessionTokens(home),
    workspace: "ws-1",
    stateDir: join(home, "inbox", "ws-1"),
    knowledgeDir: knowledge,
    ...(withImages ? { imagesDir: images } : {}),
    checkouts: () => Promise.resolve(checkouts),
    session: "01a20400-0000-7000-8000-00000000aa01",
    key: projects.length === 0 ? "direct" : "api-platform",
    topic: projects.length === 0 ? "Direct messages" : "API platform",
    projects,
    model: null,
    instruction: "",
  });
  await triage.open("new", "[AW triage batch b1] 2 new messages.");
  return { home, triage, knowledge, opened, images };
}

describe("Triage session launch", () => {
  it("starts with the untrusted launch, the AW MCP server only, and reads only knowledge", async () => {
    const { home, triage, knowledge, opened } = await startSession([], []);

    const paths = sessionPaths(home, triage.id);
    const launch = JSON.parse(await readFile(paths.launch, "utf8")) as { args: string[] };
    const value = (flag: string) => launch.args[launch.args.indexOf(flag) + 1];
    expect(value("--permission-mode")).toBe("dontAsk");
    expect(launch.args).toContain("--strict-mcp-config");
    expect(launch.args).not.toContain("--plugin-dir");
    expect(launch.args).not.toContain("--add-dir");

    const mcp = JSON.parse(await readFile(value("--mcp-config")!, "utf8")) as {
      mcpServers: Record<string, unknown>;
    };
    expect(Object.keys(mcp.mcpServers)).toEqual(["aw"]);

    const allow = (
      JSON.parse(await readFile(paths.settings, "utf8")) as { permissions: { allow: string[] } }
    ).permissions.allow;
    // No bare Read: a read outside the knowledge folder is refused.
    expect(allow).toEqual([UNTRUSTED_MCP_TOOLS, `Read(/${knowledge}/**)`]);
    expect(opened).toHaveLength(1);
    expect(triage.folder).toBe(join(home, "inbox", "ws-1", "sessions", "direct"));
    // No model from AW: the agent plugin selects it (openspec inbox-topics, design 5).
    expect(value("--model")).toBe("haiku");
  });

  // Openspec agent-session-link: only a person Start or Resume opens a session.
  it("reads the images of the Inbox asks (openspec image-attachments)", async () => {
    const { home, triage, knowledge, images } = await startSession([], [], true);
    const allow = (
      JSON.parse(await readFile(sessionPaths(home, triage.id).settings, "utf8")) as {
        permissions: { allow: string[] };
      }
    ).permissions.allow;
    expect(allow).toEqual([UNTRUSTED_MCP_TOOLS, `Read(/${knowledge}/**)`, `Read(/${images}/**)`]);
  });

  it("sends nothing to a session that does not run, and opens no pane for it", async () => {
    const { triage, opened } = await startSession([], []);
    await expect(triage.send("[AW triage batch b2] 1 new message.")).rejects.toThrow(
      "The Inbox session does not run",
    );
    expect(opened).toHaveLength(1);
  });

  // Spec inbox-triage "Read the project code".
  it("reads the checkouts of the projects of its topic, and writes them into its guide", async () => {
    const checkout = "/srv/code/billing-api";
    const { home, triage, knowledge } = await startSession(["billing-api", "web"], [checkout]);
    const allow = (
      JSON.parse(await readFile(sessionPaths(home, triage.id).settings, "utf8")) as {
        permissions: { allow: string[]; deny: string[] };
      }
    ).permissions;
    expect(allow.allow).toEqual([
      UNTRUSTED_MCP_TOOLS,
      `Read(/${knowledge}/**)`,
      `Read(/${checkout}/**)`,
    ]);
    expect(allow.deny).toContain("Write");
    expect(allow.deny).toContain("Edit");
    expect(triage.folder).toBe(join(home, "inbox", "ws-1", "sessions", "api-platform"));
    const guide = await readFile(join(triage.folder, "CLAUDE.md"), "utf8");
    expect(guide).toContain('the topic "API platform"');
    expect(guide).toContain("one project of `billing-api`, `web` that fits the messages, or null");
    expect(guide).toContain(checkout);
  });
});
