// The Inbox sessions of the collector (openspec inbox-mattermost, spec inbox-triage "Triage
// session" and spec inbox-sources "Move to the remote device"): a move stops the session, and a
// session that stops by itself waits for a person Resume (openspec agent-session-link).
import { DEFAULT_BATCH_LIMIT_MIN } from "@aw/client/inbox-plan";
import { FakeClock, type CardView, type SourceView } from "@aw/core";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Logger } from "../log.ts";
import type { WorkspaceService } from "../service/workspace.ts";
import {
  batchThreads,
  cardMessages,
  cardSession,
  Collector,
  OPENING_MS,
  PANE_EXITED,
  RESUME_INPUT,
  START_INPUT,
  targetsOf,
  type PlannedSession,
  type TriageItem,
} from "./collector.ts";
import { FakeSource } from "./testing.ts";
import { launchKeys, topicLaunch, type TriageSession, type TurnSignal } from "./triage.ts";

/** The time limit of an item of a topic with no own limit. */
const ITEM_TIMEOUT_MS = DEFAULT_BATCH_LIMIT_MIN * 60_000;
const ref = { event: "e1", dev: "macbook-pro", hlc: "2026-11-23T09:00:00.000Z#0000" };
const SOURCE = {
  source: "mattermost",
  kind: "mattermost",
  name: "Mattermost",
  server_url: "https://chat.example.com",
  credential: "mattermost-alex",
  collector: "macbook-pro",
  username: "alex",
  read_every_s: 60,
  channels: "selected",
  conversations: [],
  // No days and no hours: the schedule allows a batch at each time of the test.
  triage: {
    model: "haiku",
    every_min: 15,
    days: [],
    from: null,
    to: null,
    instruction: "",
    paused: false,
  },
  removed: false,
  configured: ref,
  run_requested: null,
} as unknown as SourceView;

/** The error of each next `open` of a fake session, or null. */
let openError: string | null = null;

/** An Inbox session: `open` gives a live pane, `kill` ends it. */
class FakeTriage {
  readonly sent: string[] = [];
  readonly opened: { mode: "new" | "resume"; text: string }[] = [];
  started = false;
  stopped = 0;
  live = false;
  notice: string | null = null;
  /** The next answer of `turn`: what the hooks said. */
  signal: TurnSignal | null = null;
  readonly id: string;
  readonly keys: { identity: string; options: string };
  constructor(id: string, session?: PlannedSession) {
    this.id = id;
    this.keys = launchKeys(topicLaunch(session?.topic.session ?? SESSION));
  }
  turn() {
    const signal = this.signal;
    this.signal = null;
    return Promise.resolve(signal);
  }
  adopt() {}
  get pane() {
    return this.opened.length > 0 && this.live
      ? { host: "tmux", window: "@1", pane: "%1", pid: 1, pgid: 1 }
      : null;
  }
  alive() {
    return Promise.resolve(this.live);
  }
  open(mode: "new" | "resume", text: string) {
    if (openError) return Promise.reject(new Error(openError));
    this.opened.push({ mode, text });
    this.started = true;
    this.live = true;
    return Promise.resolve();
  }
  send(text: string) {
    if (!this.live) return Promise.reject(new Error("The Inbox session does not run"));
    this.sent.push(text);
    return Promise.resolve();
  }
  kill() {
    this.live = false;
  }
  stop() {
    this.stopped += 1;
    this.live = false;
    return Promise.resolve();
  }
}

const quiet = { info() {}, warn() {}, error() {}, debug() {} } as unknown as Logger;
let dir = "";
afterEach(async () => {
  openError = null;
  if (dir) await rm(dir, { recursive: true, force: true });
});

function start() {
  const clock = new FakeClock("2026-11-23T10:00:00.000Z");
  const source = new FakeSource();
  source.add({
    id: "m1",
    conversation: "dm-lan",
    text: "Which Node version runs on staging?",
    at: new Date(clock.now() - 5 * 60_000).toISOString(),
  });
  const sessions: FakeTriage[] = [];
  const pushes: string[] = [];
  const view = { sources: [SOURCE], cards: [] as unknown[] };
  const service = {
    device: { slug: "macbook-pro" },
    view,
    clock,
    root: dir,
  } as unknown as WorkspaceService;
  const collector = new Collector({
    service,
    clock,
    log: quiet,
    stateDir: dir,
    openSource: () => Promise.resolve(source),
    triage: (id) => {
      const session = new FakeTriage(id);
      sessions.push(session);
      return session as unknown as TriageSession;
    },
    pushStopped: (_source, cause) => {
      pushes.push(cause);
      return Promise.resolve();
    },
  });
  return { clock, sessions, pushes, view, collector, source };
}

describe("Collector triage session", () => {
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "aw-collector-"));
  });

  it("stops the triage session when the person moves the source to another device", async () => {
    const { sessions, view, collector } = start();
    await collector.tick();
    expect(sessions.length).toBe(1);
    view.sources = [{ ...SOURCE, collector: "ubuntu-01" }];
    await collector.tick();
    expect(sessions[0]!.stopped).toBe(1);
    expect(collector.health()).toBeNull();
  });

  // Spec inbox-sources "Remove a source".
  it("stops the sessions when the person removes the source", async () => {
    const { sessions, view, collector } = start();
    await collector.tick();
    expect(sessions.length).toBe(1);
    view.sources = [{ ...SOURCE, removed: true }];
    await collector.tick();
    expect(sessions[0]!.stopped).toBe(1);
    expect(collector.health()).toBeNull();
  });

  it("opens the session at the first item after a person Start", async () => {
    const { sessions, collector } = start();
    await collector.tick();
    expect(sessions.length).toBe(1);
    expect(sessions[0]!.opened.map((o) => o.mode)).toEqual(["new"]);
    expect(sessions[0]!.opened[0]!.text).toMatch(/^\[AW triage batch /);
    expect(collector.health()!.sessions[0]).toMatchObject({ state: "running", cause: null });
  });

  it("stops a session whose pane exits: the cause, one push, the batch waits, and no new pane", async () => {
    const { clock, sessions, pushes, collector, source } = start();
    await collector.tick();
    sessions[0]!.kill();
    await collector.tick();
    const health = collector.health()!.sessions[0]!;
    expect(health).toMatchObject({ state: "crashed", cause: PANE_EXITED, waiting: 1 });
    expect(pushes).toEqual([expect.stringContaining(PANE_EXITED)]);
    // New messages and later schedules open nothing: only a person resumes it.
    source.add({
      id: "m2",
      conversation: "dm-lan",
      text: "And on prod?",
      at: new Date(clock.now()).toISOString(),
    });
    for (let i = 0; i < 3; i++) {
      clock.advance(ITEM_TIMEOUT_MS + 15 * 60_000);
      await collector.tick();
    }
    expect(sessions.flatMap((s) => s.opened)).toHaveLength(1);
    expect(pushes).toHaveLength(1);
    expect(collector.health()!.sessions[0]).toMatchObject({ state: "crashed", waiting: 2 });
  });

  it("opens the same session with --resume at a person Resume, then sends the waiting batch", async () => {
    const { clock, sessions, view, collector } = start();
    await collector.tick();
    sessions[0]!.kill();
    await collector.tick();
    const topic = collector.health()!.sessions[0]!.topic;
    const request = {
      ...ref,
      hlc: "2026-11-23T10:05:00.000Z#0000",
      request: "r1",
      action: "resume",
    };
    view.sources = [{ ...SOURCE, session_requests: { [topic]: request } } as SourceView];
    await collector.tick();
    const opened = sessions.flatMap((s) => s.opened);
    expect(opened.at(-1)).toEqual({ mode: "resume", text: RESUME_INPUT });
    expect(new Set(sessions.map((s) => s.id)).size).toBe(1);
    expect(collector.health()!.sessions[0]).toMatchObject({ state: "running", cause: null });
    // The same request does not open it again; the batch goes at the next schedule.
    clock.advance(15 * 60_000 + 1);
    await collector.tick();
    expect(sessions.flatMap((s) => s.opened)).toHaveLength(2);
    expect(sessions.at(-1)!.sent).toEqual([expect.stringMatching(/^\[AW triage batch /)]);
  });

  it("stops a session that does not open, with the error as the cause", async () => {
    const { sessions, view, collector } = start();
    await collector.tick();
    sessions[0]!.kill();
    await collector.tick();
    openError = "tmux is not installed";
    const topic = collector.health()!.sessions[0]!.topic;
    const request = {
      ...ref,
      hlc: "2026-11-23T10:05:00.000Z#0000",
      request: "r1",
      action: "resume",
    };
    view.sources = [{ ...SOURCE, session_requests: { [topic]: request } } as SourceView];
    await collector.tick();
    expect(collector.health()!.sessions[0]).toMatchObject({
      state: "crashed",
      cause: "The Inbox session did not start: tmux is not installed",
    });
  });

  it("opens the session again after a person Stop and Start of a stopped topic", async () => {
    const { clock, sessions, view, collector, source } = start();
    await collector.tick();
    sessions[0]!.kill();
    await collector.tick();
    expect(collector.health()!.sessions[0]!.state).toBe("crashed");
    const paused = (on: boolean) =>
      ({ ...SOURCE, triage: { ...SOURCE.triage, paused: on } }) as unknown as SourceView;
    view.sources = [paused(true)];
    await collector.tick();
    expect(collector.health()!.sessions[0]).toMatchObject({ state: "paused", cause: null });
    view.sources = [paused(false)];
    source.add({
      id: "m3",
      conversation: "dm-lan",
      text: "Any news?",
      at: new Date(clock.now()).toISOString(),
    });
    clock.advance(15 * 60_000 + 1);
    await collector.tick();
    expect(sessions.flatMap((x) => x.opened).map((o) => o.mode)).toEqual(["new", "resume"]);
    expect(collector.health()!.sessions[0]).toMatchObject({ state: "running", cause: null });
  });

  it("ignores a resume request from before this device collected", async () => {
    const { sessions, view, collector } = start();
    const request = { ...ref, request: "r0", action: "resume" };
    view.sources = [{ ...SOURCE, session_requests: { direct: request } } as SourceView];
    await collector.tick();
    expect(sessions.flatMap((s) => s.opened).map((o) => o.mode)).toEqual(["new"]);
  });

  it("looks for the post of an older reply before it posts, when it becomes the collecting device", async () => {
    // ubuntu-01 collected and posted the reply; the person moved the source to this device before
    // the reply result of ubuntu-01 reached it.
    const clock = new FakeClock("2026-11-23T10:00:00.000Z");
    const source = new FakeSource();
    await source.post({ conversation: "dm-lan", root: "m1", text: "Yes.", pendingId: "r1" });
    source.postCalls = 0;
    const card = {
      card: "c1",
      topic: null,
      invalid: null,
      source: "mattermost",
      conversation: { id: "dm-lan", name: "@lan.pham", kind: "direct" },
      thread: "m1",
      messages: [],
      chat: [],
      replies: [{ reply: "r1", text: "Yes.", in_thread: true, state: "requested" }],
    };
    const written: { type: string; data: Record<string, unknown> }[] = [];
    const service = {
      device: { slug: "macbook-pro" },
      view: { sources: [SOURCE], cards: [card] },
      clock,
      write: async (fn: (files: unknown) => Promise<unknown>) =>
        fn({
          writeEvent: (_p: string, type: string, data: Record<string, unknown>) => {
            written.push({ type, data });
            return Promise.resolve({ id: "e1" });
          },
        }),
    } as unknown as WorkspaceService;
    const collector = new Collector({
      service,
      clock,
      log: quiet,
      stateDir: dir,
      openSource: () => Promise.resolve(source),
      triage: (id) => new FakeTriage(id) as unknown as TriageSession,
    });
    await collector.tick();
    expect(source.postCalls).toBe(0);
    const result = written.find((e) => e.type === "inbox.reply_result");
    expect(result?.data).toMatchObject({ reply: "r1", state: "sent", post: "post-1" });
  });
});

describe("Collector asks", () => {
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "aw-collector-"));
  });

  it("names the card of an ask in the input line, so the agent changes only that card", async () => {
    const { sessions, view, collector } = start();
    view.cards = [
      {
        card: "c1",
        topic: null,
        invalid: null,
        source: "mattermost",
        conversation: { id: "dm-lan", name: "@lan.pham", kind: "direct" },
        title: "Partner limit",
        messages: [{ id: "m1" }],
        chat: [{ kind: "ask", id: "a1", text: "Make it shorter", answered: false }],
        replies: [],
      },
    ];
    await collector.tick();
    expect(sessions[0]!.opened[0]!.text).toBe(
      "[AW inbox ask a1 card c1] Partner limit: Make it shorter",
    );
  });
});

describe("Collector asks with images (openspec image-attachments)", () => {
  const BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 5, 5, 5]);
  const IMAGE = {
    path: "artifacts/pixel-9/error.jpg",
    size: BYTES.length,
    sha256: createHash("sha256").update(BYTES).digest("hex"),
    type: "image/jpeg",
  };
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "aw-collector-"));
  });

  function cardWithImage() {
    return {
      card: "c1",
      topic: null,
      invalid: null,
      source: "mattermost",
      conversation: { id: "dm-lan", name: "@lan.pham", kind: "direct" },
      title: "Partner limit",
      messages: [{ id: "m1" }],
      chat: [{ kind: "ask", id: "a1", text: "Same error?", answered: false, attachments: [IMAGE] }],
      replies: [],
    };
  }

  it("adds one image part to the ask line when the image is here", async () => {
    const { sessions, view, collector } = start();
    view.cards = [cardWithImage()];
    await mkdir(join(dir, "tasks", "inbox", "artifacts", "pixel-9"), { recursive: true });
    await writeFile(join(dir, "tasks", "inbox", "artifacts", "pixel-9", "error.jpg"), BYTES);
    await collector.tick();
    expect(sessions[0]!.opened[0]!.text).toBe(
      `[AW inbox ask a1 card c1] Partner limit: Same error? [AW image ${join(dir, "tasks", "inbox", "artifacts", "pixel-9", "error.jpg")}]`,
    );
  });

  it("does not send the ask while its image is not here", async () => {
    const { sessions, view, collector } = start();
    view.cards = [cardWithImage()];
    await collector.tick();
    const asks = () => sessions.flatMap((t) => t.sent).filter((text) => text.includes("ask a1"));
    expect(sessions.flatMap((t) => t.opened).map((o) => o.text)).toEqual([START_INPUT]);
    expect(asks()).toEqual([]);
    sessions[0]!.signal = { working: false };
    await mkdir(join(dir, "tasks", "inbox", "artifacts", "pixel-9"), { recursive: true });
    await writeFile(join(dir, "tasks", "inbox", "artifacts", "pixel-9", "error.jpg"), BYTES);
    await collector.tick();
    expect(asks()).toHaveLength(1);
  });
});

describe("cardMessages", () => {
  it("refuses a message of another conversation than the card", () => {
    const message = (id: string, conversation: string) => ({
      id,
      conversation,
      conversation_name: conversation,
      conversation_kind: "channel" as const,
      thread: null,
      author: "minh",
      at: "2026-11-23T09:00:00.000Z",
      text: "x",
      url: null,
      quote: null,
    });
    const item: TriageItem = {
      kind: "batch",
      id: "b1",
      card: null,
      text: "",
      messages: [message("m1", "ch-billing"), message("m2", "dm-lan")],
      sent_at: 0,
      attempts: 1,
    };
    expect(cardMessages(item, ["m1"], "ch-billing").map((m) => m.id)).toEqual(["m1"]);
    expect(() => cardMessages(item, ["m1", "m2"], "ch-billing")).toThrow(
      "The message m2 is not of the conversation ch-billing",
    );
  });
});

// Spec inbox-sources "Collect with read levels" (openspec inbox-topics).
const SESSION = {
  every_min: 15,
  days: [],
  from: null,
  to: null,
  instruction: "",
  paused: false,
};
const channel = (id: string, name: string, read: "all" | "tagged") => ({
  id,
  name,
  kind: "channel" as const,
  read,
});
const topic = (
  id: string,
  channels: ReturnType<typeof channel>[],
  more: { projects?: string[]; direct?: boolean; mentions?: boolean; paused?: boolean } = {},
) => ({
  id,
  name: id,
  projects: more.projects ?? [],
  channels,
  direct: more.direct ?? false,
  mentions: more.mentions ?? false,
  session: { ...SESSION, paused: more.paused ?? false },
});

/** A collector with topics; each session records its key and its inputs. */
function routing(plan: { topics: unknown[] }, device = "macbook-pro") {
  const clock = new FakeClock("2026-11-23T10:00:00.000Z");
  const source = new FakeSource();
  source.conversationList.push({
    id: "ch-api",
    name: "~api-team",
    kind: "channel",
    last_message_at: null,
  });
  const at = (minutes: number) => new Date(clock.now() - minutes * 60_000).toISOString();
  const sessions: (FakeTriage & { key: string })[] = [];
  const view = { sources: [{ ...SOURCE, ...plan }], cards: [] as unknown[] };
  const written: { type: string; data: Record<string, unknown> }[] = [];
  const service = {
    device: { slug: device },
    view,
    clock,
    write: async (fn: (files: unknown) => Promise<unknown>) =>
      fn({
        writeEvent: (_p: string, type: string, data: Record<string, unknown>) => {
          written.push({ type, data });
          return Promise.resolve({ id: "e1" });
        },
      }),
  } as unknown as WorkspaceService;
  const pushed: string[] = [];
  const collector = new Collector({
    service,
    clock,
    log: quiet,
    stateDir: dir,
    openSource: () => Promise.resolve(source),
    triage: (id, session) => {
      const triage = Object.assign(new FakeTriage(id, session), { key: session.key });
      sessions.push(triage);
      return triage as unknown as TriageSession;
    },
    pushHigh: (card) => {
      pushed.push(card.card);
      return Promise.resolve();
    },
  });
  /** The waiting and sent message ids of each session. */
  const routed = () => {
    const out: Record<string, string[]> = {};
    for (const [key, s] of Object.entries(collector.state!.sessions)) {
      const ids = [...(s.item?.messages ?? []), ...s.pending].map((m) => m.id).sort();
      if (ids.length > 0) out[key] = ids;
    }
    return out;
  };
  return { clock, source, at, sessions, view, collector, routed, written, pushed };
}

describe("Collector routing", () => {
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "aw-collector-"));
  });

  it("sends a message of a channel in 2 topics to each session whose level it passes", async () => {
    const t = routing({
      topics: [
        topic("billing", [channel("ch-api", "~api-team", "all")]),
        topic("web", [channel("ch-api", "~api-team", "tagged")]),
      ],
    });
    t.source.add({ id: "s1", conversation: "ch-api", text: "standup at 10", at: t.at(3) });
    t.source.add({ id: "s2", conversation: "ch-api", text: "@alex review #42?", at: t.at(2) });
    await t.collector.tick();
    expect(t.routed()).toEqual({ billing: ["s1", "s2"], web: ["s2"] });
    expect(t.sessions.map((s) => s.key).sort()).toEqual(["billing", "web"]);
  });

  it("reads only the channels of the topics when no topic reads the direct messages", async () => {
    const t = routing({ topics: [topic("billing", [channel("ch-billing", "~billing", "all")])] });
    t.source.add({ id: "b1", conversation: "ch-billing", text: "Export CSV fails", at: t.at(3) });
    t.source.add({ id: "r1", conversation: "ch-random", text: "@alex lunch?", at: t.at(3) });
    await t.collector.tick();
    expect(t.routed()).toEqual({ billing: ["b1"] });
  });

  it("gives the direct messages and the mentions in a channel of no topic to their items", async () => {
    const t = routing({
      topics: [
        topic("billing", [channel("ch-billing", "~billing", "tagged")], {
          projects: ["billing-api"],
        }),
        topic("direct", [], { direct: true, mentions: true }),
      ],
    });
    t.source.add({ id: "d1", conversation: "dm-lan", text: "Can you call me?", at: t.at(4) });
    t.source.add({ id: "r1", conversation: "ch-random", text: "@alex lunch?", at: t.at(3) });
    t.source.add({ id: "r2", conversation: "ch-random", text: "who is in?", at: t.at(3) });
    // A mention in a channel of a topic goes to that topic, not to "Mentions in other channels".
    t.source.add({ id: "b1", conversation: "ch-billing", text: "@alex export?", at: t.at(2) });
    await t.collector.tick();
    expect(t.routed()).toEqual({ billing: ["b1"], direct: ["d1", "r1"] });
  });

  it("does not read the channels of a stopped topic", async () => {
    const t = routing({
      topics: [topic("mobile", [channel("ch-billing", "~billing", "all")], { paused: true })],
    });
    t.source.add({ id: "b1", conversation: "ch-billing", text: "Release 2.1", at: t.at(3) });
    await t.collector.tick();
    expect(t.routed()).toEqual({});
    expect(t.sessions).toEqual([]);
    expect(t.collector.health()?.sessions).toEqual([
      {
        topic: "mobile",
        state: "paused",
        waiting: 0,
        last_batch_at: null,
        cause: null,
        request: null,
        agent_ref: null,
        host_ref: null,
        notice: null,
        working_since: null,
      },
    ]);
  });

  it("reads the last day again for a new level of one topic, and adds no message twice", async () => {
    const two = (web: "all" | "tagged") => ({
      topics: [
        topic("billing", [channel("ch-api", "~api-team", "all")]),
        topic("web", [channel("ch-api", "~api-team", web)]),
      ],
    });
    const t = routing(two("tagged"));
    t.source.add({ id: "s1", conversation: "ch-api", text: "standup at 10", at: t.at(30) });
    await t.collector.tick();
    expect(t.routed()).toEqual({ billing: ["s1"] });
    // The person sets the level All for web.
    t.view.sources = [{ ...SOURCE, ...two("all") }];
    t.clock.advance(61_000);
    await t.collector.tick();
    expect(t.routed()).toEqual({ billing: ["s1"], web: ["s1"] });
  });

  it("stops the old triage session and routes its waiting messages with the topics", async () => {
    const t = routing({
      topics: [
        topic("billing", [channel("ch-billing", "~billing", "all")]),
        topic("direct", [], { direct: true }),
      ],
    });
    const old = (id: string, conversation: string, kind: "direct" | "channel") => ({
      id,
      conversation,
      conversation_name: conversation,
      conversation_kind: kind,
      thread: null,
      author: "lan.pham",
      at: t.at(20),
      text: "x",
      url: null,
      quote: null,
    });
    await writeFile(
      join(dir, "state.json"),
      JSON.stringify({
        source: "mattermost",
        started_at: t.clock.now() - 60_000,
        triage_session: "old-session",
        triage_pane: { host: "tmux", window: "@1", pane: "%1", pid: 1, pgid: 1 },
        pending: [old("o1", "ch-billing", "channel"), old("o2", "dm-lan", "direct")],
        // The session "No project" of an earlier build: its topic is gone.
        sessions: { _none: { pending: [old("o3", "dm-lan", "direct")] } },
      }),
    );
    await t.collector.tick();
    const stopped = t.sessions.find((s) => s.id === "old-session");
    expect(stopped?.stopped).toBe(1);
    expect(t.routed()).toEqual({ billing: ["o1"], direct: ["o2", "o3"] });
    expect(t.collector.state?.triage_session).toBeNull();
    expect(Object.keys(t.collector.state!.sessions).sort()).toEqual(["billing", "direct"]);
  });
});

describe("targetsOf", () => {
  it("gives a direct message to its topic and to each topic that reads the direct messages", () => {
    const plan = {
      topics: [
        {
          ...topic("web", []),
          channels: [
            { id: "dm-lan", name: "@lan.pham", kind: "direct" as const, read: "all" as const },
          ],
        },
        topic("direct", [], { direct: true }),
      ],
    };
    expect(targetsOf(plan, { id: "dm-lan", kind: "direct" })).toEqual([
      { key: "web", level: "all" },
      { key: "direct", level: "all" },
    ]);
    expect(targetsOf(plan, { id: "dm-sam", kind: "direct" })).toEqual([
      { key: "direct", level: "all" },
    ]);
  });
});

describe("batchThreads and cardSession", () => {
  it("gives a thread the card of the topic only, and finds the topic of an older card", () => {
    const message = {
      id: "m2",
      conversation: "ch-api",
      conversation_name: "~api-team",
      conversation_kind: "channel" as const,
      thread: "m1",
      author: "minh",
      at: "2026-11-23T09:00:00.000Z",
      text: "Deploy the rate limit today",
      url: null,
      quote: null,
    };
    const card = {
      card: "c-web",
      topic: null,
      invalid: null,
      source: "mattermost",
      conversation: { id: "ch-api", name: "~api-team", kind: "channel" },
      thread: "m1",
      project: "web",
      title: "Rate limit",
      category: "action",
      urgency: "normal",
      summary: "",
      messages: [],
    } as unknown as CardView;
    expect(batchThreads([message], [card], "mattermost")[0]!.card?.card).toBe("c-web");
    expect(batchThreads([message], [], "mattermost")[0]!.card).toBeNull();
    const plan = {
      topics: [
        topic("billing", [channel("ch-api", "~api-team", "all")], { projects: ["billing-api"] }),
        topic("api-platform", [channel("ch-api", "~api-team", "all")], {
          projects: ["billing-api", "web"],
        }),
      ],
    };
    // An older card has no known topic: the topic that reads its channel with its project.
    expect(cardSession(card, {}, plan)).toBe("api-platform");
    expect(cardSession(card, { "c-web": "billing" }, plan)).toBe("billing");
    // A deleted topic: the card goes to a topic of today.
    expect(cardSession(card, { "c-web": "gone" }, plan)).toBe("api-platform");
    // The topic in the card wins (openspec inbox-topic-agent, design 10).
    expect(cardSession({ ...card, topic: "billing" }, { "c-web": "gone" }, plan)).toBe("billing");
  });
});

// Openspec inbox-topic-agent: each topic has a device, a time limit and session choices.
describe("Collector topics with session choices", () => {
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "aw-collector-"));
  });

  const reviews = (session: Record<string, unknown>, paused = false) => {
    const t = topic("reviews", [channel("ch-billing", "~billing", "all")], { paused });
    return { ...t, session: { ...t.session, ...session } };
  };
  const FOLDER = { folder: "/work/reviews" };
  const message = (at: string, id = "b1") => ({
    id,
    conversation: "ch-billing",
    text: "Please review 41",
    at,
  });
  const cardOf = (fields: Record<string, unknown>) => ({
    card: "c1",
    source: "mattermost",
    conversation: { id: "ch-billing", name: "~billing", kind: "channel" },
    thread: "b0",
    project: null,
    title: "Review 41",
    category: "action",
    urgency: "normal",
    summary: "",
    read: false,
    done: false,
    topic: "reviews",
    invalid: null,
    messages: [],
    chat: [],
    replies: [],
    ...fields,
  });
  const minute = 60_000;

  it("runs only the topics of this device, and posts and pushes only for their cards", async () => {
    const plan = {
      topics: [topic("direct", [], { direct: true }), reviews({ device: "ubuntu-01" })],
    };
    const reply = { reply: "r1", text: "Yes.", in_thread: true, state: "requested" };
    const run = async (device: string) => {
      const t = routing(plan, device);
      t.source.add({ id: "d1", conversation: "dm-lan", text: "Call me", at: t.at(4) });
      t.source.add(message(t.at(3)));
      await t.collector.tick();
      const first = t.routed();
      const high = { urgency: "high", replies: [reply] };
      t.view.cards = [
        cardOf({ card: "c1", ...high }),
        cardOf({ card: "c2", topic: null, urgency: "high" }),
        cardOf({ card: "c3", urgency: "high", invalid: { reason: "x", replaced_by: null } }),
      ];
      await t.collector.tick();
      const topics = t.collector.health()!.sessions.map((s) => s.topic);
      await rm(join(dir, "state.json"), { force: true });
      return { routed: first, topics, posts: t.source.postCalls, pushed: t.pushed };
    };
    expect(await run("macbook-pro")).toEqual({
      routed: { direct: ["d1"] },
      topics: ["direct"],
      posts: 0,
      pushed: ["c2"],
    });
    expect(await run("ubuntu-01")).toEqual({
      routed: { reviews: ["b1"] },
      topics: ["reviews"],
      posts: 1,
      pushed: ["c1"],
    });
    // A computer with no topic of the source reads nothing.
    const none = routing(plan, "mac-mini-lab");
    await none.collector.tick();
    expect(none.collector.health()).toBeNull();
  });

  it("stops the session of a topic that moves to another device, and routes no message again", async () => {
    const other = topic("billing", [channel("ch-billing", "~billing", "all")], { paused: true });
    const t = routing({ topics: [reviews({}), other] });
    t.source.add(message(t.at(3)));
    await t.collector.tick();
    t.view.sources = [
      { ...SOURCE, topics: [reviews({ device: "ubuntu-01" }), { ...other, session: SESSION }] },
    ];
    await t.collector.tick();
    expect(t.sessions[0]!.stopped).toBe(1);
    expect(Object.keys(t.collector.state!.sessions)).toEqual(["billing"]);
    expect(t.routed()).toEqual({});
  });

  it("sends nothing while a turn runs, and counts the limit from the last hook event", async () => {
    const t = routing({ topics: [reviews(FOLDER)] });
    t.source.add(message(t.at(3)));
    await t.collector.tick();
    const session = t.sessions[0]!;
    session.signal = { working: true };
    await t.collector.tick();
    expect(t.collector.health()!.sessions[0]!.working_since).not.toBeNull();
    // 25 minutes of work: no second send, no "waiting".
    for (let i = 0; i < 5; i++) {
      t.clock.advance(5 * minute);
      await t.collector.tick();
    }
    expect(session.sent).toEqual([]);
    // The turn ends with no inbox_done: the limit starts now.
    session.signal = { working: false };
    await t.collector.tick();
    expect(t.collector.health()!.sessions[0]!.working_since).toBeNull();
    t.clock.advance(9 * minute);
    await t.collector.tick();
    expect(session.sent).toEqual([]);
    t.clock.advance(minute);
    await t.collector.tick();
    expect(session.sent).toHaveLength(1);
  });

  it("sends the next item only after the turn ends, also after inbox_done", async () => {
    const t = routing({ topics: [reviews({ ...FOLDER, every_min: 1 })] });
    t.source.add(message(t.at(3)));
    await t.collector.tick();
    const session = t.sessions[0]!;
    session.signal = { working: true };
    await t.collector.tick();
    await t.collector.done("reviews", t.collector.item("reviews")!.id);
    t.source.add(message(t.at(0), "b2"));
    t.clock.advance(2 * minute);
    await t.collector.tick();
    expect(session.sent).toEqual([]);
    session.signal = { working: false };
    await t.collector.tick();
    expect(session.sent).toEqual([expect.stringMatching(/^\[AW triage batch /)]);
  });

  it("keeps a Run now that comes during a turn, and uses it for one batch", async () => {
    const t = routing({ topics: [reviews(FOLDER)] });
    t.source.add(message(t.at(3)));
    await t.collector.tick();
    const session = t.sessions[0]!;
    session.signal = { working: true };
    await t.collector.tick();
    await t.collector.done("reviews", t.collector.item("reviews")!.id);
    t.source.add(message(t.at(0), "b2"));
    Object.assign(t.view.sources[0]!, { run_requested: { event: "run-1", at: t.at(0) } });
    await t.collector.tick();
    expect(session.sent).toEqual([]);
    // The turn ends: the batch goes at once, not after the 15 minutes of the schedule.
    session.signal = { working: false };
    await t.collector.tick();
    expect(session.sent).toHaveLength(1);
    // The next message waits for the schedule again.
    await t.collector.done("reviews", t.collector.item("reviews")!.id);
    t.clock.advance(5 * minute);
    t.source.add(message(t.at(0), "b3"));
    await t.collector.tick();
    expect(t.routed()).toEqual({ reviews: ["b3"] });
    expect(session.sent).toHaveLength(1);
  });

  it("uses the time limit of the topic, and gives the cause after the second limit", async () => {
    const t = routing({ topics: [reviews({ batch_limit_min: 30 })] });
    t.source.add(message(t.at(3)));
    await t.collector.tick();
    t.clock.advance(29 * minute);
    await t.collector.tick();
    expect(t.sessions[0]!.sent).toEqual([]);
    t.clock.advance(minute);
    await t.collector.tick();
    expect(t.sessions[0]!.sent).toHaveLength(1);
    t.clock.advance(30 * minute);
    await t.collector.tick();
    expect(t.collector.health()!.sessions[0]).toMatchObject({
      state: "waiting",
      cause: "The agent did not end the batch in 30 min. AW tries again at the next schedule.",
    });
  });

  it("applies changed choices to the idle session at once: a new conversation, or the same one again", async () => {
    const t = routing({ topics: [reviews({ every_min: 1 })] });
    const next = async (session: Record<string, unknown>, id: string) => {
      const key = t.collector.item("reviews");
      if (key) await t.collector.done("reviews", key.id);
      t.view.sources = [{ ...SOURCE, topics: [reviews({ every_min: 1, ...session })] }];
      await t.collector.tick();
      const before = t.sessions.length;
      t.clock.advance(2 * minute);
      t.source.add(message(t.at(0), id));
      await t.collector.tick();
      return { made: t.sessions.length - before, last: t.sessions.at(-1)! };
    };
    const first = await next({}, "b1");
    expect(first.last.opened.map((o) => o.mode)).toEqual(["new"]);
    // The same choices: the item goes to the open session.
    const same = await next({}, "b2");
    expect(same.made).toBe(0);
    expect(same.last.sent).toHaveLength(2);
    // Another model: the same conversation, opened again before the next message.
    const model = await next({ agent_options: { model: "sonnet" } }, "b3");
    expect(first.last.stopped).toBe(1);
    expect(model.last.id).toBe(first.last.id);
    expect(model.last.opened).toEqual([{ mode: "resume", text: START_INPUT }]);
    expect(model.last.sent).toEqual([expect.stringMatching(/^\[AW triage batch /)]);
    // Another folder: a new conversation.
    const folder = await next({ ...FOLDER, agent_options: { model: "sonnet" } }, "b4");
    expect(folder.last.id).not.toBe(first.last.id);
    expect(folder.last.opened).toEqual([{ mode: "new", text: START_INPUT }]);
  });

  it("applies changed choices only after the turn ends", async () => {
    const t = routing({ topics: [reviews({})] });
    await t.collector.tick();
    const session = t.sessions[0]!;
    session.signal = { working: true };
    t.view.sources = [{ ...SOURCE, topics: [reviews({ permission_mode: "default" })] }];
    await t.collector.tick();
    expect(session.stopped).toBe(0);
    session.signal = { working: false };
    await t.collector.tick();
    expect(session.stopped).toBe(1);
    expect(t.sessions.at(-1)!.opened).toEqual([{ mode: "resume", text: START_INPUT }]);
  });

  it("opens the session at Start with no message, and sends the next batch after the first turn", async () => {
    const t = routing({ topics: [reviews({ every_min: 1 }, true)] });
    await t.collector.tick();
    expect(t.sessions).toEqual([]);
    t.view.sources = [{ ...SOURCE, topics: [reviews({ every_min: 1 })] }];
    await t.collector.tick();
    const session = t.sessions[0]!;
    expect(session.opened).toEqual([{ mode: "new", text: START_INPUT }]);
    // The agent did not start its first turn yet: a batch now gets lost in the terminal.
    t.clock.advance(OPENING_MS - 1000);
    t.source.add(message(t.at(0)));
    t.view.sources[0] = { ...t.view.sources[0]!, run_requested: { ...ref, event: "run-1" } };
    await t.collector.tick();
    expect(session.sent).toEqual([]);
    session.signal = { working: false };
    await t.collector.tick();
    expect(session.sent).toEqual([expect.stringMatching(/^\[AW triage batch /)]);
    expect(session.opened).toHaveLength(1);
  });

  it("keeps an open session at an AW update that changes a default", async () => {
    const pane = { host: "tmux", window: "@1", pane: "%1", pid: 1, pgid: 1 };
    const keys = launchKeys(topicLaunch(reviews({ permission_mode: "default" }).session));
    const old = { triage_session: "s-old", triage_started: true, triage_pane: pane, ...keys };
    await writeFile(
      join(dir, "state.json"),
      JSON.stringify({ source: "mattermost", planned: true, sessions: { reviews: old } }),
    );
    const t = routing({ topics: [reviews({})] });
    vi.spyOn(FakeTriage.prototype, "alive").mockResolvedValue(true);
    await t.collector.tick();
    await t.collector.tick();
    expect(t.sessions.map((s) => [s.id, s.stopped, s.opened.length])).toEqual([["s-old", 0, 0]]);
    vi.restoreAllMocks();
  });

  it("starts a session of an earlier version again at the next item: it had no tools", async () => {
    const pane = { host: "tmux", window: "@1", pane: "%1", pid: 1, pgid: 1 };
    const old = { triage_session: "s-old", triage_started: true, triage_pane: pane };
    await writeFile(
      join(dir, "state.json"),
      JSON.stringify({ source: "mattermost", planned: true, sessions: { reviews: old } }),
    );
    const t = routing({ topics: [reviews({})] });
    vi.spyOn(FakeTriage.prototype, "alive").mockResolvedValueOnce(true);
    t.source.add(message(t.at(0)));
    await t.collector.tick();
    expect(
      t.sessions.map((s) => [s.id === "s-old", s.opened.map((o) => o.mode), s.stopped]),
    ).toEqual([
      [true, [], 1],
      [false, ["new"], 0],
    ]);
    expect(t.collector.state!.sessions.reviews!.identity).not.toBeNull();
    vi.restoreAllMocks();
  });

  it("writes the topic of an older card of its own topic once", async () => {
    await writeFile(
      join(dir, "state.json"),
      JSON.stringify({ source: "mattermost", card_sessions: { c1: "reviews", c2: "gone" } }),
    );
    const t = routing({ topics: [reviews({})] });
    t.view.cards = [cardOf({ topic: null }), cardOf({ card: "c2", topic: null })];
    await t.collector.tick();
    await t.collector.tick();
    expect(t.written).toEqual([
      { type: "inbox.card_updated", data: { card: "c1", topic: "reviews", messages: [] } },
    ]);
  });

  it("gives a thread the card that replaced its old card", () => {
    const m = {
      id: "b2",
      conversation: "ch-billing",
      conversation_name: "~billing",
      conversation_kind: "channel" as const,
      thread: "b0",
      author: "minh",
      at: "2026-11-23T09:00:00.000Z",
      text: "Any news?",
      url: null,
      quote: null,
    };
    const old = cardOf({ invalid: { reason: "Merged", replaced_by: "c9" } });
    const current = cardOf({ card: "c9", thread: "b7", messages: [{ id: "b0" }] });
    const cards = [old, current] as unknown as CardView[];
    expect(batchThreads([m], cards, "mattermost")[0]!.card?.card).toBe("c9");
    expect(batchThreads([m], cards.slice(0, 1), "mattermost")[0]!.card).toBeNull();
  });
});
