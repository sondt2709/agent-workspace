// The Inbox sessions of the collector (openspec inbox-mattermost, spec inbox-triage "Triage
// session" and spec inbox-sources "Move to the remote device"): a move stops the session, and a
// session that stops by itself waits for a person Resume (openspec agent-session-link).
import { FakeClock, type CardView, type SourceView } from "@aw/core";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Logger } from "../log.ts";
import type { WorkspaceService } from "../service/workspace.ts";
import {
  batchThreads,
  cardMessages,
  cardSession,
  Collector,
  ITEM_TIMEOUT_MS,
  PANE_EXITED,
  RESUME_INPUT,
  targetsOf,
  type TriageItem,
} from "./collector.ts";
import { FakeSource } from "./testing.ts";
import type { TriageSession } from "./triage.ts";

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
  readonly id: string;
  constructor(id: string) {
    this.id = id;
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
    const asks = () => sessions.flatMap((t) => t.opened).filter((o) => o.text.includes("ask a1"));
    expect(asks()).toEqual([]);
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
function routing(plan: { topics: unknown[] }) {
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
  const service = { device: { slug: "macbook-pro" }, view, clock } as unknown as WorkspaceService;
  const collector = new Collector({
    service,
    clock,
    log: quiet,
    stateDir: dir,
    openSource: () => Promise.resolve(source),
    triage: (id, session) => {
      const triage = Object.assign(new FakeTriage(id), { key: session.key });
      sessions.push(triage);
      return triage as unknown as TriageSession;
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
  return { clock, source, at, sessions, view, collector, routed };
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
  });
});
