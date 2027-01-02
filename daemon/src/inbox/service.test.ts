// The person actions of the Inbox service that the review of PR #8 changed (openspec
// inbox-mattermost): a project change is its own event, a card gives one task, and a second reply
// waits until the first one is sent.
import type { CardView, SourceView } from "@aw/core";
import type { HealthInbox, HealthInboxSession, TopicSession } from "@aw/schema";
import { describe, expect, it, vi } from "vitest";
import { ServiceError } from "../service/errors.ts";
import type { WorkspaceService } from "../service/workspace.ts";
import {
  configureSource,
  createTaskFromCard,
  listCards,
  replyCard,
  requestTopicResume,
  setCardsRead,
  setCardState,
  triageHealth,
} from "./service.ts";

const CARD = "01a20400-0000-7000-8000-000000000901";

function card(over: Partial<CardView> = {}): CardView {
  return {
    card: CARD,
    source: "mattermost",
    conversation: { id: "ch-billing", name: "~billing", kind: "channel" },
    thread: "p1",
    project: "billing-api",
    category: "action",
    urgency: "normal",
    title: "Export fails",
    summary: "",
    task: null,
    answer: null,
    messages: [],
    last_message_at: "2026-11-27T09:00:00.000Z",
    read: false,
    done: false,
    added: { event: "e", dev: "ubuntu-01", hlc: "h" },
    updated_hlc: "h",
    chat: [],
    replies: [],
    tasks: [],
    topic: null,
    invalid: null,
    ...over,
  };
}

function fakeService(view: { cards: CardView[]; tasks?: { id: string; links: string[] }[] }) {
  const written: { type: string; data: Record<string, unknown> }[] = [];
  const createTask = vi.fn(() => Promise.resolve({ task: { id: "t-new", key: "AW-9" } }));
  const service = {
    device: { slug: "macbook-pro" },
    clock: { now: () => Date.parse("2026-11-27T10:00:00.000Z") },
    view: { projects: [{ slug: "billing-api" }], tasks: [], ...view },
    write: async (fn: (files: unknown) => Promise<unknown>) =>
      fn({
        writeEvent: (_path: string, type: string, data: Record<string, unknown>) => {
          written.push({ type, data });
          return Promise.resolve({ id: `e${written.length}` });
        },
      }),
    createTask,
  } as unknown as WorkspaceService;
  return { service, written, createTask };
}

describe("Inbox service: person actions", () => {
  it("writes a project change as inbox.card_project, and a read with no project", async () => {
    const { service, written } = fakeService({ cards: [card()] });
    await setCardState(service, CARD, { read: true });
    await setCardState(service, CARD, { project: null });
    expect(written).toEqual([
      { type: "inbox.card_set", data: { card: CARD, read: true } },
      { type: "inbox.card_project", data: { card: CARD, project: null } },
    ]);
  });

  it("sets the read state of many cards with one write and one event for each changed card", async () => {
    const id = (n: number) => `01a20400-0000-7000-8000-00000000090${n}`;
    const { service, written } = fakeService({
      cards: [card({ card: id(1) }), card({ card: id(2), read: true }), card({ card: id(3) })],
    });
    const write = vi.spyOn(service, "write");
    // A card that the person names two times gets one event.
    const reply = await setCardsRead(service, [id(1), id(2), id(3), id(1)], true);
    expect(reply).toEqual({ changed: [id(1), id(3)] });
    expect(written).toEqual([
      { type: "inbox.card_set", data: { card: id(1), read: true } },
      { type: "inbox.card_set", data: { card: id(3), read: true } },
    ]);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("writes nothing when one of the cards is unknown or no card changes", async () => {
    const { service, written } = fakeService({ cards: [card()] });
    await expect(setCardsRead(service, [CARD, "unknown-card"], true)).rejects.toThrow(
      "Card unknown-card",
    );
    expect(await setCardsRead(service, [CARD], false)).toEqual({ changed: [] });
    expect(written).toEqual([]);
  });

  it("starts the session of a card task with the host and the session options of the person", async () => {
    const { service, createTask } = fakeService({ cards: [card()] });
    await createTaskFromCard(service, CARD, {
      project: "billing-api",
      title: "Fix",
      first_message: "Fix it.",
      assignee: "claude@macbook-pro",
      session_host: "orca",
      session_options: { permission_mode: "skip", agent_options: { model: "sonnet" } },
    });
    expect(createTask).toHaveBeenCalledWith(
      {
        project: "billing-api",
        title: "Fix",
        first_message: "Fix it.",
        assignee: "claude@macbook-pro",
        session_host: "orca",
        session_options: { permission_mode: "skip", agent_options: { model: "sonnet" } },
        links: [`inbox:${CARD}`],
      },
      "human@macbook-pro",
    );
  });

  it("refuses a second task of a card, also when only the task link shows it", async () => {
    const draft = { project: "billing-api", title: "Fix", first_message: "Fix it." };
    const withTask = fakeService({ cards: [card({ tasks: ["t-1"] })] });
    const error = await createTaskFromCard(withTask.service, CARD, draft).catch((e: unknown) => e);
    expect((error as ServiceError).code).toBe("conflict");
    expect(withTask.createTask).not.toHaveBeenCalled();

    // The task exists, but its inbox.task_created was not written (a failed write).
    const linked = fakeService({
      cards: [card()],
      tasks: [{ id: "t-2", links: [`inbox:${CARD}`] }],
    });
    const again = await createTaskFromCard(linked.service, CARD, draft).catch((e: unknown) => e);
    expect((again as ServiceError).code).toBe("conflict");
    expect(linked.createTask).not.toHaveBeenCalled();
  });

  it("refuses a reply while an earlier reply of the card is not sent", async () => {
    const pending = card({
      category: "question",
      replies: [
        {
          reply: "r1",
          text: "Yes",
          in_thread: true,
          requested: { event: "e", dev: "macbook-pro", hlc: "h" },
          by: "human@macbook-pro",
          state: "requested",
          post: null,
          url: null,
          error: null,
          result_hlc: null,
        },
      ],
    });
    const { service, written } = fakeService({ cards: [pending] });
    const error = await replyCard(service, CARD, "Yes").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ServiceError);
    expect((error as ServiceError).code).toBe("conflict");
    expect(written).toEqual([]);
  });
});

describe("Inbox service: Resume session of a topic (openspec agent-session-link)", () => {
  const topic = {
    id: "billing",
    name: "Billing",
    projects: ["billing-api"],
    channels: [],
    direct: false,
    mentions: false,
    session: { every_min: 15, days: [], from: null, to: null, instruction: "", paused: false },
  };
  const source = { source: "mattermost", collector: "ubuntu-01", removed: false, topics: [topic] };

  it("writes a person inbox.session_requested with the topic and a new request id", async () => {
    const { service, written } = fakeService({ cards: [] });
    Object.assign(service.view, { sources: [source] });
    const reply = await requestTopicResume(service, "mattermost", "billing");
    expect(reply.request).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    expect(written).toEqual([
      {
        type: "inbox.session_requested",
        data: { source: "mattermost", topic: "billing", request: reply.request, action: "resume" },
      },
    ]);
    const again = await requestTopicResume(service, "mattermost", "billing");
    expect(again.request).not.toBe(reply.request);
  });

  it("refuses a topic or a source that does not exist", async () => {
    const { service, written } = fakeService({ cards: [] });
    Object.assign(service.view, { sources: [source] });
    await expect(requestTopicResume(service, "mattermost", "api")).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(requestTopicResume(service, "slack", "billing")).rejects.toMatchObject({
      code: "not_found",
    });
    expect(written).toEqual([]);
  });
});

// Openspec inbox-topic-agent: topics on 2 computers, the invalid cards and the topic of a card.
describe("Inbox service: topics on more than one computer", () => {
  const SESSION: TopicSession = {
    every_min: 15,
    days: [1, 2, 3, 4, 5],
    from: null,
    to: null,
    instruction: "",
    paused: false,
  };
  const topic = (id: string, session: Partial<TopicSession> = {}) => ({
    id,
    name: id,
    projects: [],
    channels: [],
    direct: true,
    mentions: false,
    session: { ...SESSION, ...session },
  });
  const source = (...topics: ReturnType<typeof topic>[]) =>
    ({
      source: "mattermost",
      collector: "macbook-pro",
      removed: false,
      topics,
    }) as unknown as SourceView;
  const run = (id: string, over: Partial<HealthInboxSession> = {}): HealthInboxSession => ({
    topic: id,
    state: "running",
    waiting: 0,
    last_batch_at: null,
    cause: null,
    request: null,
    agent_ref: null,
    host_ref: null,
    ...over,
  });
  const health = (
    sessions: HealthInboxSession[],
    over: Partial<HealthInbox> = {},
  ): HealthInbox => ({
    source: "mattermost",
    last_read_at: "2026-11-27T09:00:00.000Z",
    last_batch_at: null,
    waiting: 0,
    triage: "running",
    error: null,
    sessions,
    ...over,
  });
  const withHealth = (byDevice: Record<string, HealthInbox>) =>
    ({
      device: { slug: "macbook-pro" },
      lastValidDocument: (path: string) => {
        const inbox = byDevice[path.split("/")[2]!];
        return inbox && { kind: "health", value: { inbox } };
      },
    }) as unknown as WorkspaceService;

  it("merges the sessions of each topic from the health of its device", () => {
    const plan = source(topic("reviews", { device: "ubuntu-01" }), topic("billing"));
    const service = withHealth({
      "macbook-pro": health([
        run("billing", { waiting: 2, last_batch_at: "2026-11-27T08:00:00.000Z" }),
        // Reviews moved to ubuntu-01: the last health of the old device does not count.
        run("reviews", { state: "crashed", waiting: 9 }),
      ]),
      "ubuntu-01": health(
        [run("reviews", { waiting: 1, last_batch_at: "2026-11-27T08:30:00.000Z" })],
        { last_read_at: null, error: "No credential" },
      ),
    });
    const merged = triageHealth(service, plan)!;
    expect(merged.sessions.map((s) => [s.topic, s.device, s.state, s.waiting])).toEqual([
      ["reviews", "ubuntu-01", "running", 1],
      ["billing", "macbook-pro", "running", 2],
    ]);
    expect(merged).toMatchObject({
      waiting: 3,
      last_read_at: "2026-11-27T09:00:00.000Z",
      last_batch_at: "2026-11-27T08:30:00.000Z",
      error: "ubuntu-01: No credential",
    });
  });

  it("gives the health of the other computer when the collecting device has none", () => {
    const service = withHealth({ "ubuntu-01": health([run("reviews")]) });
    const plan = source(topic("reviews", { device: "ubuntu-01" }), topic("billing"));
    expect(triageHealth(service, plan)!.sessions.map((s) => s.topic)).toEqual(["reviews"]);
    expect(triageHealth(withHealth({}), plan)).toBeNull();
  });

  it("refuses a topic on a phone or on an unknown device, and a relative folder", async () => {
    const { service, written } = fakeService({ cards: [] });
    const saved = source(topic("old", { device: "removed-device" }));
    Object.assign(service.view, {
      sources: [saved],
      devices: [
        { slug: "macbook-pro", role: "local" },
        { slug: "ubuntu-01", role: "remote" },
        { slug: "pixel-9", role: "mobile" },
      ],
    });
    const save = (...topics: ReturnType<typeof topic>[]) =>
      configureSource(service, "mattermost", {
        name: "Mattermost",
        collector: "macbook-pro",
        topics,
      }).then(
        () => "saved",
        (e: unknown) => (e as ServiceError).message,
      );
    expect(await save(topic("a", { device: "pixel-9" }))).toMatch(/pixel-9 is a phone/);
    expect(await save(topic("a", { device: "mac-mini-lab" }))).toMatch(/No device mac-mini-lab/);
    expect(await save(topic("a", { folder: "reviews" }))).toMatch(/absolute folder/);
    expect(written).toEqual([]);
    const valid = topic("a", { device: "ubuntu-01", folder: "/work/reviews" });
    // The saved topic keeps its removed device: the person can still change the other topics.
    expect(await save(topic("old", { device: "removed-device" }), valid)).toBe("saved");
    expect(written).toHaveLength(1);
  });

  it("lists the invalid cards only for the state invalid, and the cards of one topic", () => {
    const invalid = { reason: "Merged", replaced_by: null, event: "e", dev: "ubuntu-01", hlc: "h" };
    const { service } = fakeService({
      cards: [
        card({ card: "a", topic: "billing" }),
        card({ card: "b", topic: "billing", invalid }),
        card({ card: "c", topic: "billing", done: true }),
        card({ card: "d", topic: "reviews" }),
        card({ card: "e" }),
      ],
    });
    const ids = (filter: Parameters<typeof listCards>[1]) =>
      listCards(service, filter)
        .map((c) => c.card)
        .join("");
    expect(ids({})).toBe("ade");
    expect(ids({ state: "all" })).toBe("acde");
    expect(ids({ state: "done" })).toBe("c");
    expect(ids({ state: "invalid" })).toBe("b");
    expect(ids({ topic: "billing" })).toBe("a");
    expect(ids({ topic: "none" })).toBe("e");
  });

  it("makes an invalid card valid with its own event, and writes nothing for a valid card", async () => {
    const invalid = { reason: "Merged", replaced_by: null, event: "e", dev: "ubuntu-01", hlc: "h" };
    const { service, written } = fakeService({ cards: [card({ invalid })] });
    await setCardState(service, CARD, { valid: true });
    expect(written).toEqual([{ type: "inbox.card_valid", data: { card: CARD } }]);
    const already = fakeService({ cards: [card()] });
    await setCardState(already.service, CARD, { valid: true });
    expect(already.written).toEqual([]);
  });
});
