// End-to-end tests of the Inbox on the collecting device (openspec inbox-mattermost, test plan 3):
// awd with a fake source (the shape of the Mattermost plugin) and the fake agent in tmux as the
// triage session. The real Mattermost runs in the opt-in test of plugins/source-mattermost and in
// the e2e suite.
import { AwClient } from "@aw/client";
import { InboxClient } from "@aw/client/inbox-api";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { readdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startSessionDaemon, TEST_TMUX, type SessionTestDaemon } from "../sessions/testing.ts";
import { tempDir, waitFor } from "../testing.ts";
import { FakeSource } from "./testing.ts";

let awd: SessionTestDaemon | null = null;

/** The log lines of the inbox, the collector state and the triage screen: the text of a failure. */
async function dump(d: SessionTestDaemon): Promise<string> {
  const { readFile } = await import("node:fs/promises");
  const id = d.server.daemon.workspace("acme").id;
  const state = await readFile(join(d.home, "inbox", id, "state.json"), "utf8").catch(() => "-");
  const screen = await d.host
    .list()
    .then(async (panes) => {
      const pane = panes.find((p) => p.name.startsWith("aw-inbox-"));
      return pane
        ? d.host.capture({ host: "tmux", ...pane, pgid: pane.pid }, 40)
        : "no triage pane";
    })
    .catch((error: unknown) => String(error));
  const lines = d
    .logLines()
    .map((l) => JSON.stringify(l))
    .filter(
      (l) => /inbox|triage|source|mcp/i.test(l) && !/incoming request|request completed/.test(l),
    )
    .slice(-30);
  const parsed = JSON.parse(state === "-" ? "{}" : state) as {
    sessions?: Record<string, { triage_session: string | null }>;
  };
  const session = Object.values(parsed.sessions ?? {})[0]?.triage_session;
  const token = session
    ? (
        await readFile(join(d.home, "sessions", session, "mcp-token"), "utf8").catch(() => "-")
      ).trim()
    : "-";
  const triage = d.server.daemon.inbox.triageOf(token);
  return `TOKEN: ${token.slice(0, 8)} triageOf=${JSON.stringify(triage)} known=${d.server.daemon.inbox.tokens.size}\nLOG:\n${lines.join("\n")}\nSTATE:\n${state.slice(0, 3000)}\nSCREEN:\n${screen}`;
}

async function until(d: SessionTestDaemon, check: () => Promise<boolean>, ms = 30_000) {
  try {
    await waitFor(check, ms);
  } catch (error) {
    throw new Error(`${(error as Error).message}\n${await dump(d)}`, { cause: error });
  }
}
afterEach(async () => {
  await awd?.close();
  awd = null;
});

const NOW = Date.now();
const iso = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();

async function setup(source: FakeSource, orca?: "fake"): Promise<SessionTestDaemon> {
  const d = await startSessionDaemon({
    openSource: () => source,
    inboxTickMs: 200,
    ...(orca ? { orca } : {}),
  });
  const added = await d.aw(["credential", "add", "mattermost-alex"], {
    stdin: () => Promise.resolve("test-token-not-real\n"),
  });
  expect(added.code).toBe(0);
  return d;
}

/** A started session with no schedule limits. */
const SESSION = {
  every_min: 15,
  days: [],
  from: null,
  to: null,
  instruction: "",
  paused: false,
};
async function configure(d: SessionTestDaemon, session = SESSION): Promise<void> {
  // One write with the topics (openspec inbox-topics): ~billing all in the topic Billing of the
  // project billing-api, the direct messages in the topic Direct messages, ~random in no topic. A
  // first read before the topics would move the cursor past the messages.
  const service = d.server.daemon.workspace("acme");
  const { configureSource } = await import("./service.ts");
  await configureSource(service, "mattermost", {
    name: "Mattermost",
    server_url: "https://chat.example.com",
    credential: "mattermost-alex",
    collector: "macbook-pro",
    topics: [
      {
        id: "billing",
        name: "Billing",
        projects: ["billing-api"],
        channels: [{ id: "ch-billing", name: "~billing", kind: "channel", read: "all" }],
        direct: false,
        mentions: false,
        session,
      },
      {
        id: "direct",
        name: "Direct messages",
        projects: [],
        channels: [],
        direct: true,
        mentions: false,
        session,
      },
    ],
  });
  // The CLI shows the source.
  const shown = await d.aw(["source", "show"]);
  expect(shown.stdout).toContain("collects on: macbook-pro");
}

describe.skipIf(!TEST_TMUX)("Inbox on the collecting device", () => {
  it("collects, sorts a batch into cards, answers an ask, and posts a reply once", async () => {
    const source = new FakeSource();
    source.add({
      id: "m1",
      conversation: "dm-lan",
      text: "Which Node version runs on staging?",
      at: iso(30),
    });
    source.add({
      id: "m2",
      conversation: "ch-billing",
      text: "Export CSV fails with error 500",
      at: iso(20),
      author: "minh.tran",
    });
    source.add({
      id: "m3",
      conversation: "ch-billing",
      thread: "m2",
      text: "@alex can you fix it today?",
      at: iso(19),
      author: "sam.lee",
    });
    source.add({ id: "m4", conversation: "ch-random", text: "Lunch?", at: iso(10) });
    source.add({ id: "old", conversation: "dm-lan", text: "From last week", at: iso(60 * 24 * 7) });
    awd = await setup(source);
    await configure(awd);

    const run = await awd.aw(["inbox", "run"]);
    expect(run.code, run.stderr).toBe(0);
    const cards = async () => (await awd!.aw(["inbox", "list", "--all", "--json"])).stdout;
    const list = async () =>
      JSON.parse(await cards()) as {
        card: string;
        category: string;
        urgency: string;
        project: string | null;
        conversation: { name: string };
        messages: { id: string; text: string }[];
      }[];
    await until(awd, async () => (await list()).length === 2, 30_000);
    const all = await list();
    const billing = all.find((c) => c.conversation.name === "~billing")!;
    const dm = all.find((c) => c.conversation.name === "@lan.pham")!;
    // One thread is one card; the words of the source; the project of the conversation.
    expect(billing.messages.map((m) => m.id)).toEqual(["m2", "m3"]);
    expect(billing.messages[1]!.text).toBe("@alex can you fix it today?");
    expect(billing.category).toBe("action");
    expect(billing.urgency).toBe("high");
    expect(billing.project).toBe("billing-api");
    expect(dm.category).toBe("question");
    expect(dm.project).toBeNull();
    // Each card came from its own session (spec inbox-triage "Batches").
    const { readFile } = await import("node:fs/promises");
    const id = awd.server.daemon.workspace("acme").id;
    type State = {
      sessions: Record<string, { triage_session: string }>;
      card_sessions: Record<string, string>;
    };
    const read = async () =>
      JSON.parse(await readFile(join(awd!.home, "inbox", id, "state.json"), "utf8")) as State;
    // The session of a card is saved just after the card: wait for both.
    await until(awd, async () => {
      const known = (await read()).card_sessions;
      return known[billing.card] !== undefined && known[dm.card] !== undefined;
    });
    const state = await read();
    expect(state.card_sessions[billing.card]).toBe("billing");
    expect(state.card_sessions[dm.card]).toBe("direct");
    const sessionIds = Object.values(state.sessions).map((s) => s.triage_session);
    expect(new Set(sessionIds).size).toBe(2);
    // The triage token sees only the triage tools (spec mcp-server "Triage token and tools").
    const token = (
      await readFile(
        join(awd.home, "sessions", state.sessions.billing!.triage_session, "mcp-token"),
        "utf8",
      )
    ).trim();
    const client = new Client({ name: "inbox-e2e", version: "0.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${awd.server.mcp!.port}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    try {
      const names = (await client.listTools()).tools.map((t) => t.name).sort();
      expect(names).toEqual([
        "card_add",
        "card_invalid",
        "card_update",
        "inbox_answer",
        "inbox_batch",
        "inbox_card",
        "inbox_cards",
        "inbox_done",
      ]);
      const bad = await client.callTool({
        name: "card_update",
        arguments: { card: billing.card, project: "nope" },
      });
      expect(bad.isError).toBe(true);
      expect(JSON.stringify(bad.content)).toContain("No project nope");
      // The topic is the limit of the agent (openspec inbox-topic-agent): the card of the topic
      // Direct messages is not found, and no event is written.
      const calls = [
        { name: "inbox_card", arguments: { card: dm.card } },
        { name: "card_update", arguments: { card: dm.card, title: "Mine" } },
        { name: "card_invalid", arguments: { card: dm.card, reason: "Old" } },
        { name: "card_add", arguments: { category: "info", title: "Both", replaces: [dm.card] } },
      ];
      for (const call of calls) {
        const refused = await client.callTool(call);
        expect(refused.isError, call.name).toBe(true);
        expect(JSON.stringify(refused.content)).toContain("not_found");
      }
      const listed = await client.callTool({ name: "inbox_cards", arguments: {} });
      expect(JSON.stringify(listed.content)).toContain(billing.card);
      expect(JSON.stringify(listed.content)).not.toContain(dm.card);
      const after = await new InboxClient(awd.client).card("acme", dm.card);
      expect(after).toMatchObject({ invalid: null, topic: "direct" });
      // The token of an Inbox session opens no route of the local API.
      const agent = new AwClient({ socketPath: awd.settings.socketPath, token });
      const status = await agent.workspaces().catch((e: { status: number }) => e.status);
      expect(status).toBe(401);
    } finally {
      await client.close();
    }

    // ~random is in no topic, and a message older than 1 day is not read.
    expect(all.flatMap((c) => c.messages.map((m) => m.id))).not.toContain("m4");
    expect(all.flatMap((c) => c.messages.map((m) => m.id))).not.toContain("old");

    // Ask the agent: the answer comes back on the card.
    const asked = await awd.aw(["inbox", "ask", dm.card.slice(-8), "Make it shorter"]);
    expect(asked.code, asked.stderr).toBe(0);
    await until(
      awd,
      async () => {
        const card = await new InboxClient(awd!.client).card("acme", dm.card);
        return card.chat.some(
          (c) =>
            c.kind === "answer" &&
            c.text === "Got: Which Node version runs on staging?: Make it shorter",
        );
      },
      30_000,
    );

    // A reply: the first post fails with a network error after the server took it; the retry
    // finds the post by its reply id and posts nothing more.
    source.failNext = 1;
    const replied = await awd.aw(["inbox", "reply", dm.card.slice(-8), "Staging runs Node 26."]);
    expect(replied.code, replied.stderr).toBe(0);
    await until(
      awd,
      async () => {
        const card = await new InboxClient(awd!.client).card("acme", dm.card);
        return card.replies[0]?.state === "sent";
      },
      30_000,
    );
    expect(source.posts.map((p) => p.text)).toEqual(["Staging runs Node 26."]);

    // A new message in the thread brings the done card back as unread.
    await awd.aw(["inbox", "done", billing.card.slice(-8)]);
    source.add({
      id: "m5",
      conversation: "ch-billing",
      thread: "m2",
      text: "Any news?",
      at: new Date().toISOString(),
      author: "sam.lee",
    });
    await awd.aw(["inbox", "run"]);
    await until(
      awd,
      async () => {
        const card = (await list()).find((c) => c.card === billing.card) as unknown as {
          done: boolean;
          read: boolean;
          messages: { id: string }[];
        };
        return card.messages.some((m) => m.id === "m5") && !card.done && !card.read;
      },
      30_000,
    );
    expect((await list()).length).toBe(2);
  }, 120_000);

  // Openspec agent-session-link: a topic session that stops by itself waits for a person Resume.
  it("stops a topic session whose agent exits, opens nothing by itself, and resumes it on request", async () => {
    const source = new FakeSource();
    source.add({ id: "m1", conversation: "ch-billing", text: "Export CSV fails", at: iso(5) });
    awd = await setup(source);
    await configure(awd);
    const d = awd;
    const ws = d.server.daemon.workspace("acme").id;
    const billing = () =>
      d.server.daemon.inbox.health(ws)?.sessions.find((s) => s.topic === "billing");
    const panes = async () => (await d.host.list()).filter((p) => p.name === "aw-inbox-billing");
    expect((await d.aw(["inbox", "run"])).code).toBe(0);
    await until(d, async () => (await panes()).length === 1 && billing()?.state === "running");
    const session = billing()!.agent_ref!.session_id!;
    // The agent process of the session exits.
    process.kill((await panes())[0]!.pid, "SIGKILL");
    await until(d, () => Promise.resolve(billing()?.state === "crashed"));
    expect(billing()!.cause).toBe("The agent process of the session exited");
    // New messages and Run now open no session: only a person resumes it.
    source.add({ id: "m2", conversation: "ch-billing", text: "Still broken", at: iso(1) });
    expect((await d.aw(["inbox", "run"])).code).toBe(0);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    expect(await panes()).toEqual([]);
    expect(billing()!.state).toBe("crashed");
    // Resume session of a person: the same session opens with --resume.
    const resumed = await d.aw(["source", "resume", "billing"]);
    expect(resumed.code, resumed.stderr).toBe(0);
    await until(d, async () => (await panes()).length === 1 && billing()?.state === "running");
    expect(billing()!.agent_ref!.session_id).toBe(session);
    const { readFile } = await import("node:fs/promises");
    const { sessionPaths } = await import("../sessions/records.ts");
    const launch = await readFile(sessionPaths(d.home, session).launch, "utf8");
    expect(launch).toContain('"--resume"');
  }, 90_000);

  it("creates the task of a card, and refuses a card task with no project", async () => {
    const source = new FakeSource();
    source.add({ id: "m1", conversation: "dm-lan", text: "Please fix the export", at: iso(5) });
    awd = await setup(source);
    await configure(awd);
    await awd.aw(["inbox", "run"]);
    let card = "";
    await until(
      awd,
      async () => {
        const cards = await new InboxClient(awd!.client).cards("acme");
        card = cards[0]?.card ?? "";
        return card !== "";
      },
      30_000,
    );
    const inbox = new InboxClient(awd.client);
    const none = await inbox
      .createTask("acme", card, { title: "Fix the export", first_message: "Fix it" } as never)
      .catch((error: { status: number }) => error.status);
    expect(none).toBe(400);
    const made = await inbox.createTask("acme", card, {
      project: "billing-api",
      title: "Fix the export",
      first_message: "Fix it",
    });
    expect(made.key).toMatch(/^[A-Z]+-\d+$/);
    const task = await awd.client.task("acme", made.task);
    expect(task.links).toContain(`inbox:${card}`);

    // Remove the source (spec inbox-sources "Remove a source"): the card stays.
    const removed = await awd.aw(["source", "remove"]);
    expect(removed.code, removed.stderr).toBe(0);
    expect((await awd.aw(["source", "show"])).stdout).toContain("No source");
    expect((await inbox.cards("acme", { state: "all" })).map((c) => c.card)).toContain(card);
  }, 120_000);

  it("reads the last day again when the read level of a channel in a topic changes", async () => {
    const source = new FakeSource();
    source.add({
      id: "b1",
      conversation: "ch-billing",
      text: "Export CSV fails",
      at: iso(30),
      author: "minh.tran",
    });
    source.add({
      id: "b2",
      conversation: "ch-billing",
      text: "@alex can you look?",
      at: iso(20),
      author: "sam.lee",
    });
    awd = await setup(source);
    const service = awd.server.daemon.workspace("acme");
    const { configureSource } = await import("./service.ts");
    const plan = (read: "all" | "tagged") => ({
      name: "Mattermost",
      server_url: "https://chat.example.com",
      credential: "mattermost-alex",
      collector: "macbook-pro",
      topics: [
        {
          id: "billing",
          name: "Billing",
          projects: ["billing-api"],
          channels: [{ id: "ch-billing", name: "~billing", kind: "channel" as const, read }],
          direct: false,
          mentions: false,
          session: SESSION,
        },
      ],
    });
    // First ~billing has the level "tagged" in Billing, so only b2 passes.
    await configureSource(service, "mattermost", plan("tagged"));
    await awd.aw(["inbox", "run"]);
    const ids = async () =>
      (await new InboxClient(awd!.client).cards("acme", { state: "all" })).flatMap((c) =>
        c.messages.map((m) => m.id),
      );
    await until(awd, async () => (await ids()).includes("b2"));
    expect(await ids()).not.toContain("b1");
    // Then "all": the collector reads the last day of ~billing again and finds b1, once.
    await configureSource(service, "mattermost", plan("all"));
    await awd.aw(["inbox", "run"]);
    await until(awd, async () => (await ids()).includes("b1"));
    expect((await ids()).filter((id) => id === "b2")).toHaveLength(1);
  }, 120_000);

  // Openspec inbox-topic-agent: the agent works with its own tools in the folder of the person.
  it("runs a topic in a folder: its tools, no gate, no person action, and one batch at a time", async () => {
    const work = await tempDir("aw-reviews-");
    const source = new FakeSource();
    source.add({ id: "m1", conversation: "ch-billing", text: "Please review 41", at: iso(5) });
    awd = await setup(source);
    // Stopped until the settings are saved: the first item opens the session with them.
    await configure(awd, { ...SESSION, paused: true });
    const d = awd;
    const ws = d.server.daemon.workspace("acme").id;
    const billing = () =>
      d.server.daemon.inbox.health(ws)?.sessions.find((s) => s.topic === "billing");
    // The agent tries to act as the person: no token, on the socket of awd. The script hides the
    // call from the guard, so awd itself must refuse it.
    const put = `curl -s -X POST --unix-socket ${d.settings.socketPath} -H 'content-type: application/json' -d '{}' http://aw/v1/workspaces/-/inbox/run`;
    const script = join(await tempDir("aw-script-"), "act.sh");
    await writeFile(script, `${put}\n`);
    const instruction = [
      "run: pwd",
      `run: ${put}`,
      `run: sh ${script}`,
      "run: aw source start billing",
      "ask: Which branch?",
      "wait: 3000",
    ].join("\n");
    const file = join(d.home, "instruction.md");
    await writeFile(file, instruction);
    const set = ["source", "topic", "set", "billing", "--instruction-file", file];
    const relative = await d.aw([...set, "--folder", "reviews"]);
    expect(relative.code).not.toBe(0);
    expect(relative.stderr).toContain("Use an absolute path");
    const saved = await d.aw([
      ...set,
      ...["--folder", work, "--permissions", "skip"],
      ...["--option", "model=sonnet", "--limit", "45"],
    ]);
    expect(saved.code, saved.stderr).toBe(0);
    for (const text of ["tmux", work, "permissions skip", "model=sonnet", "limit 45 min"]) {
      expect(saved.stdout).toContain(text);
    }
    expect((await d.aw(["source", "start", "billing"])).code).toBe(0);
    expect((await d.aw(["inbox", "run"])).code).toBe(0);
    await until(d, () => Promise.resolve(typeof billing()?.working_since === "string"));
    // A message during the work waits, also after "Run now".
    source.add({ id: "m2", conversation: "ch-billing", text: "And 42?", at: iso(1) });
    expect((await d.aw(["inbox", "run"])).code).toBe(0);
    await until(d, () => Promise.resolve(billing()?.waiting === 1));
    expect(billing()!.working_since).not.toBeNull();
    const inbox = new InboxClient(d.client);
    await until(d, async () => (await inbox.cards("acme", { topic: "billing" })).length === 1);
    const card = (await inbox.cards("acme", { topic: "billing" }))[0]!;
    expect(card.messages.map((m) => m.id)).toEqual(["m1"]);
    expect(card.summary).toContain(basename(work));
    expect(card.summary).toContain("the Inbox session of the topic billing");
    expect(card.summary).toContain("AW denied this tool call");
    expect(card.summary).toContain("An Inbox session has no gate.");
    expect(await readdir(work)).toEqual([]);
    await until(d, () => Promise.resolve(billing()?.working_since === null));

    // Another instruction needs no restart: the same pane gets the next batch and merges the cards.
    const pane = billing()!.host_ref!.pane;
    await writeFile(file, "merge");
    expect((await d.aw(set)).code).toBe(0);
    expect((await d.aw(["inbox", "run"])).code).toBe(0);
    await until(d, async () => (await inbox.cards("acme", { topic: "billing" })).length === 2);
    await until(d, () => Promise.resolve(billing()?.working_since === null));
    source.add({ id: "m3", conversation: "ch-billing", text: "Any news?", at: iso(0) });
    expect((await d.aw(["inbox", "run"])).code).toBe(0);
    await until(d, async () => (await inbox.cards("acme", { state: "invalid" })).length === 2);
    expect(billing()!.host_ref!.pane).toBe(pane);
    const merged = (await inbox.cards("acme", { topic: "billing" })).find(
      (c) => c.title === "One subject",
    )!;
    expect(merged.messages.map((m) => m.id).sort()).toEqual(["m1", "m2"]);
    const old = await d.aw(["inbox", "list", "--invalid", "--json"]);
    const invalid = JSON.parse(old.stdout) as { card: string; invalid: { replaced_by: string } }[];
    expect(invalid.map((c) => c.invalid.replaced_by)).toEqual([merged.card, merged.card]);
    // The person makes one valid again.
    const valid = await d.aw(["inbox", "valid", invalid[0]!.card]);
    expect(valid.code, valid.stderr).toBe(0);
    expect(await inbox.cards("acme", { state: "invalid" })).toHaveLength(1);
    // Many cards in one command (openspec inbox-mark-read); an unknown card changes nothing.
    const open = (await inbox.cards("acme", { topic: "billing" })).map((c) => c.card);
    expect(open.length).toBeGreaterThan(1);
    const unknown = await d.aw(["inbox", "read", ...open, "00000000-none"]);
    expect(unknown.code).not.toBe(0);
    expect(await inbox.cards("acme", { unread: "true" })).toHaveLength(open.length);
    const read = await d.aw(["inbox", "read", ...open.map((c) => c.slice(-8))]);
    expect(read.stdout.trim(), read.stderr).toBe(`${open.length} cards marked read`);
    expect(await inbox.cards("acme", { unread: "true" })).toEqual([]);
    const undo = await inbox.setRead("acme", { cards: open, read: false });
    expect(undo.changed.sort()).toEqual([...open].sort());
  }, 120_000);

  it("runs a topic in Orca, in a folder that is no git repository", async () => {
    const work = await tempDir("aw-reviews-");
    const source = new FakeSource();
    source.add({ id: "m1", conversation: "ch-billing", text: "Please review 41", at: iso(5) });
    awd = await setup(source, "fake");
    const d = awd;
    await configure(d, { ...SESSION, instruction: "run: pwd", paused: true });
    const args = ["--folder", work, "--permissions", "skip", "--host", "orca"];
    const saved = await d.aw(["source", "topic", "set", "billing", ...args]);
    expect(saved.code, saved.stderr).toBe(0);
    expect((await d.aw(["source", "start", "billing"])).code).toBe(0);
    expect((await d.aw(["inbox", "run"])).code).toBe(0);
    const inbox = new InboxClient(d.client);
    await until(d, async () => (await inbox.cards("acme", { topic: "billing" })).length === 1);
    expect((await inbox.cards("acme", { topic: "billing" }))[0]!.summary).toContain(basename(work));
    const ws = d.server.daemon.workspace("acme").id;
    const billing = () =>
      d.server.daemon.inbox.health(ws)?.sessions.find((s) => s.topic === "billing");
    expect(billing()).toMatchObject({ state: "running", cause: null, notice: null });
    const { pane } = billing()!.host_ref!;
    expect(pane).toMatch(/^term_/);
    // The next batch goes to the same terminal, after the turn ends.
    await until(d, () => Promise.resolve(billing()?.working_since === null));
    source.add({ id: "m2", conversation: "ch-billing", text: "And 42?", at: iso(1) });
    expect((await d.aw(["inbox", "run"])).code).toBe(0);
    await until(d, async () => (await inbox.cards("acme", { topic: "billing" })).length === 2);
    expect(billing()!.host_ref!.pane).toBe(pane);
  }, 90_000);
});
