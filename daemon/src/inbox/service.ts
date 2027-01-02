// The Inbox service (openspec inbox-mattermost): the person actions on the sources and the cards,
// and the writes of the collecting awd. The local API, the `aw` CLI and the MCP tools of the triage
// session call these functions; no transport has logic of its own.
import { NO_PROJECT } from "@aw/client/inbox";
import { inboxPlan, topicDevice, topicProblem, type InboxPlan } from "@aw/client/inbox-plan";
import type { CardView, SourceView } from "@aw/core";
import {
  MAX_CARD_MESSAGES,
  newId,
  type CardMessage,
  type EventData,
  type HealthInbox,
  type HealthInboxSession,
  type SourceConfigured,
  type TopicInbox,
} from "@aw/schema";
import { invalid, notFound, ServiceError } from "../service/errors.ts";
import type { SessionOptionsInput, WorkspaceService } from "../service/workspace.ts";

/** The longest JSON of the messages of one card event: under the 64 KiB line limit. */
const MESSAGES_PER_LINE_BYTES = 40_000;

function logPath(service: WorkspaceService): string {
  return `tasks/log/${service.device.slug}.jsonl`;
}

const person = (service: WorkspaceService) => `human@${service.device.slug}`;
const awd = (service: WorkspaceService) => `aw@${service.device.slug}`;

/** Writes one workspace event of this device. */
async function writeEvent<T extends Parameters<WorkspaceService["files"]["writeEvent"]>[1]>(
  service: WorkspaceService,
  type: T,
  data: unknown,
  by: string,
): Promise<string> {
  const event = await service.write(
    (files) => files.writeEvent(logPath(service), type, data as never, { by }),
    logPath(service),
  );
  return event.id;
}

// ---- Sources ------------------------------------------------------------------------------

/** The sources of the workspace that are not removed. */
export function listSources(service: WorkspaceService): SourceView[] {
  return service.view.sources.filter((s) => !s.removed);
}

export function getSource(service: WorkspaceService, id: string): SourceView {
  const source = listSources(service).find((s) => s.source === id);
  if (!source) throw notFound(`Source ${id}`);
  return source;
}

/** The topics of a source that run on a device (openspec inbox-topic-agent, design 2). */
export function topicsOn(source: SourceView, plan: InboxPlan, device: string): Set<string> {
  return new Set(
    plan.topics.filter((t) => topicDevice(source, t) === device).map((topic) => topic.id),
  );
}

/**
 * The source that this device reads, or null: it is the collecting device, or it is the device of
 * one topic or more.
 */
export function readHere(service: WorkspaceService): SourceView | null {
  const me = service.device.slug;
  return (
    listSources(service).find(
      (s) => s.collector === me || topicsOn(s, inboxPlan(s), me).size > 0,
    ) ?? null
  );
}

export type SourceInput = Omit<EventData<"source.configured">, "source" | "kind"> & {
  kind?: "mattermost";
};

/** Writes the whole configuration of a source (`source.configured`). */
export async function configureSource(
  service: WorkspaceService,
  id: string,
  input: SourceInput,
): Promise<SourceView> {
  const view = service.view;
  const computer = (slug: string, use: string) => {
    const device = view.devices.find((d) => d.slug === slug);
    if (!device) throw invalid(`No device ${slug} in this workspace`);
    // The phone never reads a source (spec inbox-sources "One collecting device").
    if (device.role === "mobile") {
      throw invalid(`${slug} is a phone. Select a computer as the ${use}.`);
    }
  };
  const collector = input.collector as string | null;
  if (collector !== null) computer(collector, "collecting device");
  for (const topic of (input.topics ?? []) as TopicInbox[]) {
    const device = topic.session.device;
    // A saved topic of a device that a person removed: the other topics can still change.
    const old = listSources(service).find((s) => s.source === id);
    const same = old?.topics?.find((t) => t.id === topic.id)?.session.device === device;
    if (device !== undefined && !same) computer(device, `device of ${topic.name}`);
    const problem = topicProblem(topic.session);
    if (problem !== null) throw invalid(problem);
  }
  const known = (project: string) => {
    if (!view.projects.some((p) => p.slug === project)) throw invalid(`No project ${project}`);
  };
  for (const conversation of (input.conversations ?? []) as { projects?: string[] }[]) {
    for (const project of conversation.projects ?? []) known(project);
  }
  const seen = new Set<string>();
  for (const p of (input.projects ?? []) as { project: string }[]) {
    known(p.project);
    if (seen.has(p.project)) throw invalid(`The project ${p.project} is in the list twice`);
    seen.add(p.project);
  }
  await writeEvent(
    service,
    "source.configured",
    { ...input, source: id, kind: input.kind ?? "mattermost" },
    person(service),
  );
  // A removed source is not in `listSources`: give the view that was just written.
  const written = service.view.sources.find((s) => s.source === id);
  if (!written) throw notFound(`Source ${id}`);
  return written;
}

/** "Run now": the collecting device reads and sends at once (`inbox.run_requested`). */
export async function requestRun(service: WorkspaceService, id?: string): Promise<void> {
  const sources = listSources(service);
  const source = id === undefined ? sources[0] : sources.find((s) => s.source === id);
  if (!source) throw notFound(id === undefined ? "A source" : `Source ${id}`);
  await writeEvent(service, "inbox.run_requested", { source: source.source }, person(service));
}

/** The `inbox` health of a device for a source, or null. */
function deviceHealth(
  service: WorkspaceService,
  source: SourceView,
  device: string,
  local: HealthInbox | null,
): HealthInbox | null {
  if (device === service.device.slug && local?.source === source.source) return local;
  const doc = service.lastValidDocument(`tasks/devices/${device}/health.yaml`);
  const inbox = doc?.kind === "health" ? (doc.value as { inbox?: HealthInbox }).inbox : undefined;
  return inbox?.source === source.source ? inbox : null;
}

/**
 * The state of a source: the health of the collecting device, with the session of each topic from
 * the device of that topic (openspec inbox-topic-agent, design 14). `local` is the live health of
 * this device: health.yaml changes at most once a minute.
 */
export function triageHealth(
  service: WorkspaceService,
  source: SourceView,
  local: HealthInbox | null = null,
): HealthInbox | null {
  const plan = inboxPlan(source);
  const devices = new Set([source.collector, ...plan.topics.map((t) => topicDevice(source, t))]);
  const parts = [...devices].flatMap((device) => {
    if (device === null) return [];
    const health = deviceHealth(service, source, device, local);
    return health ? [{ device, health }] : [];
  });
  if (parts.length === 0) return null;
  const main = parts.find((p) => p.device === source.collector) ?? parts[0]!;
  const order = new Map(plan.topics.map((t, i) => [t.id, i]));
  const sessions: HealthInboxSession[] = parts
    .flatMap(({ device, health }) => {
      const own = topicsOn(source, plan, device);
      // A topic that moved can still be in the last health of its old device.
      return health.sessions.filter((s) => own.has(s.topic)).map((s) => ({ ...s, device }));
    })
    .sort((a, b) => order.get(a.topic)! - order.get(b.topic)!);
  const batches = sessions.map((s) => s.last_batch_at).filter((t): t is string => t !== null);
  const failed = parts.find((p) => p.health.error !== null);
  return {
    ...main.health,
    last_batch_at: batches.sort().at(-1) ?? null,
    waiting: sessions.reduce((n, s) => n + s.waiting, 0),
    triage: overallState(sessions),
    error:
      failed === undefined
        ? null
        : failed === main
          ? failed.health.error
          : `${failed.device}: ${failed.health.error}`,
    sessions,
  };
}

/** The state of all sessions of a source in one word. */
export function overallState(sessions: readonly HealthInboxSession[]): HealthInbox["triage"] {
  if (sessions.some((s) => s.state === "running")) return "running";
  if (sessions.some((s) => s.state === "waiting")) return "waiting";
  return sessions.every((s) => s.state === "paused") ? "paused" : "stopped";
}

/**
 * "Resume session" of a topic whose Inbox session stopped by itself: the person event
 * `inbox.session_requested` with a new request id. The collecting device acts once on it.
 */
export async function requestTopicResume(
  service: WorkspaceService,
  id: string,
  topic: string,
): Promise<{ request: string }> {
  const source = getSource(service, id);
  if (!inboxPlan(source).topics.some((t) => t.id === topic)) {
    throw notFound(`Topic ${topic} of the source ${source.source}`);
  }
  const request = newId(service.clock);
  await writeEvent(
    service,
    "inbox.session_requested",
    { source: source.source, topic, request, action: "resume" },
    person(service),
  );
  return { request };
}

// ---- Cards: person actions ----------------------------------------------------------------

export interface CardListFilter {
  /** Only `invalid` has the invalid cards. */
  state?: "open" | "done" | "invalid" | "all";
  unread?: boolean;
  /** The topic id; `none` for the cards with no topic. */
  topic?: string;
}

export function listCards(service: WorkspaceService, filter: CardListFilter = {}): CardView[] {
  const state = filter.state ?? "open";
  const matches = (c: CardView) => {
    if (state === "invalid" || c.invalid !== null) return state === "invalid" && c.invalid !== null;
    return state === "all" || c.done === (state === "done");
  };
  return service.view.cards.filter(
    (c) =>
      matches(c) &&
      (!filter.unread || !c.read) &&
      (filter.topic === undefined || (c.topic ?? NO_PROJECT) === filter.topic),
  );
}

/** A card by its id or by the first 8 or more characters of its id. */
export function showCard(service: WorkspaceService, ref: string): CardView {
  const cards = service.view.cards;
  const exact = cards.find((c) => c.card === ref);
  if (exact) return exact;
  if (ref.length >= 8) {
    const matches = cards.filter((c) => c.card.startsWith(ref) || c.card.endsWith(ref));
    if (matches.length === 1) return matches[0]!;
    if (matches.length > 1)
      throw new ServiceError("ambiguous", `More than one card matches ${ref}`);
  }
  throw notFound(`Card ${ref}`);
}

export interface CardStateInput {
  read?: boolean;
  done?: boolean;
  category?: "action" | "question" | "info";
  project?: string | null;
  /** Make an invalid card valid again. */
  valid?: true;
}

export async function setCardState(
  service: WorkspaceService,
  ref: string,
  input: CardStateInput,
): Promise<CardView> {
  const card = showCard(service, ref);
  if (Object.values(input).every((v) => v === undefined)) throw invalid("Nothing to change");
  if (input.project && !service.view.projects.some((p) => p.slug === input.project)) {
    throw invalid(`No project ${input.project}`);
  }
  const { project, valid, ...set } = input;
  const fields = Object.fromEntries(Object.entries(set).filter(([, v]) => v !== undefined));
  if (Object.keys(fields).length > 0) {
    await writeEvent(service, "inbox.card_set", { card: card.card, ...fields }, person(service));
  }
  // The project is its own event: a read or a done never writes a project.
  if (project !== undefined) {
    await writeEvent(service, "inbox.card_project", { card: card.card, project }, person(service));
  }
  if (valid && card.invalid !== null) {
    await writeEvent(service, "inbox.card_valid", { card: card.card }, person(service));
  }
  return showCard(service, card.card);
}

/**
 * Sets the read state of many cards (openspec inbox-mark-read): one event for each card whose state
 * is different, then one merge. An unknown card throws before the first write.
 */
export async function setCardsRead(
  service: WorkspaceService,
  refs: readonly string[],
  read: boolean,
): Promise<{ changed: string[] }> {
  const ids = new Set<string>();
  for (const ref of refs) {
    const card = showCard(service, ref);
    if (card.read !== read) ids.add(card.card);
  }
  const changed = [...ids];
  if (changed.length > 0) {
    const path = logPath(service);
    await service.write(async (files) => {
      for (const card of changed)
        await files.writeEvent(path, "inbox.card_set", { card, read }, { by: person(service) });
    }, path);
  }
  return { changed };
}

export async function askCard(
  service: WorkspaceService,
  ref: string,
  text: string,
  uploads: readonly string[] = [],
): Promise<{ ask: string; card: CardView }> {
  const card = showCard(service, ref);
  const ask = newId(service.clock);
  // The images go to the Inbox folder of this device (openspec image-attachments).
  const attachments = await service.placeAttachments("tasks/inbox", uploads);
  await writeEvent(
    service,
    "inbox.ask",
    { card: card.card, ask, text, ...(attachments.length > 0 ? { attachments } : {}) },
    person(service),
  );
  return { ask, card: showCard(service, card.card) };
}

export async function replyCard(
  service: WorkspaceService,
  ref: string,
  text: string,
  inThread = true,
): Promise<{ reply: string; card: CardView }> {
  const card = showCard(service, ref);
  // One reply at a time: a double click or a retry never posts twice.
  if (card.replies.some((r) => r.state === "requested")) {
    throw new ServiceError("conflict", "A reply of this card is not sent yet. Wait for it.");
  }
  const reply = newId(service.clock);
  await writeEvent(
    service,
    "inbox.reply_requested",
    { card: card.card, reply, text, in_thread: inThread },
    person(service),
  );
  return { reply, card: showCard(service, card.card) };
}

export interface CardTaskInput {
  /** Required: a task always has a project (decision of 2026-11-27). */
  project: string;
  title: string;
  first_message: string;
  /** "Start a session now": the agent and the device (openspec agent-session-link). */
  assignee?: string | null;
  session_host?: "tmux" | "orca" | undefined;
  session_options?: SessionOptionsInput | undefined;
}

/** Creates the task of a card with the link `inbox:<card>`, then `inbox.task_created`. */
export async function createTaskFromCard(
  service: WorkspaceService,
  ref: string,
  input: CardTaskInput,
): Promise<{ task: string; key: string; card: CardView }> {
  const card = showCard(service, ref);
  // One task for a card: also a task whose inbox.task_created was not written has the link.
  const link = `inbox:${card.card}`;
  const existing = card.tasks[0] ?? service.view.tasks.find((t) => t.links.includes(link))?.id;
  if (existing !== undefined) {
    throw new ServiceError("conflict", `This card already has the task ${existing}.`);
  }
  const result = await service.createTask(
    {
      project: input.project,
      title: input.title,
      first_message: input.first_message,
      assignee: input.assignee ?? null,
      ...(input.session_host ? { session_host: input.session_host } : {}),
      ...(input.session_options ? { session_options: input.session_options } : {}),
      links: [link],
    },
    person(service),
  );
  await writeEvent(
    service,
    "inbox.task_created",
    { card: card.card, task: result.task.id },
    person(service),
  );
  return {
    task: result.task.id,
    key: result.task.key ?? result.task.id,
    card: showCard(service, card.card),
  };
}

// ---- Cards: writes of the collecting awd ---------------------------------------------------

/** Splits messages into groups whose JSON fits one log line. */
export function messageChunks(messages: readonly CardMessage[]): CardMessage[][] {
  const chunks: CardMessage[][] = [];
  let current: CardMessage[] = [];
  let size = 0;
  for (const message of messages) {
    const bytes = Buffer.byteLength(JSON.stringify(message));
    if (current.length > 0 && (size + bytes > MESSAGES_PER_LINE_BYTES || current.length >= 50)) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(message);
    size += bytes;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

export type NewCard = Omit<EventData<"inbox.card_added">, "card" | "messages"> & {
  messages: CardMessage[];
};

/** Adds a card: one `inbox.card_added`, and `inbox.card_updated` lines for more messages. */
export async function addCard(service: WorkspaceService, input: NewCard): Promise<string> {
  const card = newId(service.clock);
  const [first, ...rest] = messageChunks(input.messages.slice(-MAX_CARD_MESSAGES));
  if (!first) throw invalid("A card needs one message or more");
  await writeEvent(service, "inbox.card_added", { ...input, card, messages: first }, awd(service));
  for (const chunk of rest) {
    await writeEvent(service, "inbox.card_updated", { card, messages: chunk }, awd(service));
  }
  return card;
}

export type CardChange = Omit<EventData<"inbox.card_updated">, "card" | "messages"> & {
  messages?: CardMessage[];
};

export async function updateCard(
  service: WorkspaceService,
  card: string,
  change: CardChange,
): Promise<void> {
  const { messages = [], ...fields } = change;
  const chunks = messageChunks(messages);
  const [first, ...rest] = chunks.length > 0 ? chunks : [[]];
  await writeEvent(
    service,
    "inbox.card_updated",
    { card, ...fields, messages: first },
    awd(service),
  );
  for (const chunk of rest) {
    await writeEvent(service, "inbox.card_updated", { card, messages: chunk }, awd(service));
  }
}

/** Marks a card invalid; `replacedBy` is the card that has the current facts, or null. */
export async function invalidateCard(
  service: WorkspaceService,
  card: string,
  reason: string,
  replacedBy: string | null = null,
): Promise<void> {
  const data = { card, reason, replaced_by: replacedBy };
  await writeEvent(service, "inbox.card_invalid", data, awd(service));
}

export async function answerAsk(
  service: WorkspaceService,
  card: string,
  ask: string,
  text: string,
): Promise<void> {
  await writeEvent(service, "inbox.answer", { card, ask, text }, awd(service));
}

export async function writeReplyResult(
  service: WorkspaceService,
  data: EventData<"inbox.reply_result">,
): Promise<void> {
  await writeEvent(service, "inbox.reply_result", data, awd(service));
}

export type { SourceConfigured };
