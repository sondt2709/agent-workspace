// The inbox and source routes of the local API (openspec inbox-mattermost, spec local-api "Inbox
// routes"): the request and reply schemas, and the client. awd checks each request with these
// schemas and generates contracts/openapi.yaml from them. Each route is a person route.
// This file must not load @aw/schema or ./schemas.ts at run time: the desktop renderer reads it,
// and those modules have Node code (a type import is fine). The schemas below copy the rules of
// @aw/schema (common.ts).
import type { NoProjectInbox, ProjectInbox } from "@aw/schema";
import { z } from "zod";
import { attachmentIds } from "./attachments.ts";
import { inboxPlan } from "./inbox-plan.ts";
import type { AwClient } from "./index.ts";

const selector = z.string().min(1).max(128);
/** `agent@device`: the rule of `agentRef` of @aw/schema. */
const agentRef = z
  .string()
  .max(127)
  .regex(/^[a-z][a-z0-9-]*@[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use <name>@<device>");
const agentOptions = z.record(
  z
    .string()
    .regex(/^[a-z][a-z0-9_]*$/)
    .max(64),
  z.union([z.string().max(200), z.boolean()]),
);
/** The session options of "Start a session now": the rules of `sessionOptionsBody` of schemas.ts. */
const sessionOptionsBody = z.object({
  permission_mode: z.enum(["default", "accept_edits", "skip"]).nullable().optional(),
  agent_teams: z.boolean().optional(),
  work_in: z.enum(["worktree", "checkout", "folder"]).optional(),
  folder: z.string().max(4096).regex(/^\//, "Use an absolute path").nullable().optional(),
  switch_branch: z.boolean().optional(),
  agent_options: agentOptions.optional(),
});
const slug = z
  .string()
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const entry = z
  .string()
  .max(63)
  .regex(/^[a-z0-9]+(?:[-_.][a-z0-9]+)*$/);
const category = z.enum(["action", "question", "info"]);
const readLevel = z.enum(["all", "tagged", "off"]);
const channelMode = z.enum(["selected", "all"]);
const conversationKind = z.enum(["direct", "group", "channel"]);
const sessionBody = z.object({
  every_min: z.int().min(1).max(1440),
  days: z.array(z.int().min(1).max(7)).max(7),
  from: z.string().nullable(),
  to: z.string().nullable(),
  instruction: z.string().max(8000),
  paused: z.boolean(),
  device: slug.optional().describe("The computer of the session; absent: the collecting device"),
  agent: z
    .string()
    .regex(/^[a-z][a-z0-9-]*$/)
    .max(63)
    .optional(),
  host: z.enum(["tmux", "orca"]).optional(),
  folder: z
    .string()
    .max(4096)
    .regex(/^\//, "Use an absolute path")
    .optional()
    .describe("The working folder; absent: a folder that AW keeps for the topic"),
  permission_mode: z.enum(["default", "accept_edits", "skip"]).optional(),
  agent_options: agentOptions.optional(),
  batch_limit_min: z
    .int()
    .min(1)
    .max(1440)
    .optional()
    .describe("The time limit of a batch in minutes. Default: 10"),
});
const topicBody = z.object({
  id: slug,
  name: z.string().min(1).max(100),
  projects: z.array(slug).max(20),
  channels: z
    .array(
      z.object({
        id: z.string().min(1).max(200),
        name: z.string().min(1).max(200),
        kind: conversationKind,
        read: z.enum(["all", "tagged"]),
      }),
    )
    .max(500),
  direct: z.boolean(),
  mentions: z.boolean(),
  session: sessionBody,
});

// ---- Inputs -------------------------------------------------------------------------------

export const inboxParams = z.object({
  ws: selector.describe("The workspace id or name. `-` selects the only workspace."),
});
export const cardParams = inboxParams.extend({
  card: selector.describe("The card id or an id prefix of 8+ characters"),
});
export const sourceParams = inboxParams.extend({ source: entry });
export const topicParams = sourceParams.extend({ topic: entry });
export const cardListQuery = z.object({
  state: z
    .enum(["open", "done", "invalid", "all"])
    .optional()
    .describe("Only `invalid` has the invalid cards"),
  unread: z.enum(["true", "false"]).optional(),
  topic: slug.optional().describe("The topic id; `none` for the cards with no topic"),
});
/** The most cards of one request that sets the read state. */
export const MAX_CARDS_READ = 5000;

export const cardStateBody = z
  .object({
    read: z.boolean().optional(),
    done: z.boolean().optional(),
    category: category.optional(),
    project: slug.nullable().optional(),
    valid: z.literal(true).optional().describe("Make an invalid card valid again"),
  })
  .strict();
export const cardsReadBody = z
  .object({
    cards: z
      .array(selector)
      .min(1)
      .max(MAX_CARDS_READ)
      .describe("The card ids, or id prefixes of 8+ characters"),
    read: z.boolean(),
  })
  .strict();
export const cardsReadReply = z.looseObject({
  changed: z.array(z.string()).describe("The ids of the cards whose read state changed"),
});
export const cardAskBody = z
  .object({ text: z.string().min(1).max(8000), attachments: attachmentIds.optional() })
  .strict();
export const cardReplyBody = z
  .object({ text: z.string().min(1).max(16000), in_thread: z.boolean().optional() })
  .strict();
export const cardTaskBody = z
  .object({
    project: slug.describe("Required: a task always has a project"),
    title: z.string().min(1).max(500),
    first_message: z.string().min(1).max(60000),
    assignee: agentRef
      .nullable()
      .optional()
      .describe('"Start a session now": the agent and the device, for example claude@macbook-pro'),
    session_host: z.enum(["tmux", "orca"]).optional(),
    session_options: sessionOptionsBody.optional(),
  })
  .strict();
export const runBody = z.object({ source: entry.optional() }).strict();
/** "Resume session" of a topic whose Inbox session stopped by itself (openspec agent-session-link). */
export const topicResumeReply = z
  .looseObject({ request: z.string().describe("The request id of inbox.session_requested") })
  .meta({ id: "TopicResumeReply" });
export const sourceBody = z
  .object({
    name: z.string().min(1).max(200),
    server_url: z.url({ protocol: /^https?$/ }).max(2000),
    credential: entry,
    collector: slug.nullable(),
    username: z.string().min(1).max(100).nullable().optional(),
    read_every_s: z.int().min(15).max(3600).optional(),
    channels: channelMode.optional(),
    conversations: z
      .array(
        z.object({
          id: z.string().min(1).max(200),
          name: z.string().min(1).max(200),
          kind: z.enum(["direct", "group", "channel"]),
          read: readLevel,
          projects: z.array(slug).max(20).optional(),
        }),
      )
      .max(5000)
      .optional(),
    triage: z
      .object({
        model: z.string().min(1).max(100).optional(),
        every_min: z.int().min(1).max(1440).optional(),
        days: z.array(z.int().min(1).max(7)).max(7).optional(),
        from: z.string().nullable().optional(),
        to: z.string().nullable().optional(),
        instruction: z.string().max(8000).optional(),
        paused: z
          .boolean()
          .optional()
          .describe("Older field: awd writes false. Use the triage session request to stop."),
      })
      .optional(),
    removed: z.boolean().optional(),
    /** The topics of the Inbox (openspec inbox-topics). */
    topics: z.array(topicBody).max(200).optional(),
  })
  .strict();

// ---- Replies ------------------------------------------------------------------------------

const ref = z.looseObject({ event: z.string(), dev: z.string(), hlc: z.string() });

export const cardMessageView = z.looseObject({
  id: z.string(),
  author: z.string(),
  at: z.string(),
  text: z.string(),
  url: z.string().nullable(),
  quote: z.string().nullable(),
});

export const cardView = z
  .looseObject({
    card: z.string(),
    source: z.string(),
    conversation: z.looseObject({ id: z.string(), name: z.string(), kind: z.string() }),
    thread: z.string().nullable(),
    project: z.string().nullable(),
    category,
    urgency: z.enum(["high", "normal", "low"]),
    title: z.string(),
    summary: z.string(),
    task: z
      .looseObject({ title: z.string(), project: z.string().nullable(), first_message: z.string() })
      .nullable(),
    answer: z.looseObject({ text: z.string(), from: z.string().nullable() }).nullable(),
    messages: z.array(cardMessageView),
    last_message_at: z.string(),
    read: z.boolean(),
    done: z.boolean(),
    added: ref,
    updated_hlc: z.string(),
    chat: z.array(
      z.looseObject({
        kind: z.enum(["ask", "answer", "task"]),
        id: z.string(),
        text: z.string(),
        by: z.string().nullable(),
        hlc: z.string(),
        answered: z.boolean().optional(),
      }),
    ),
    replies: z.array(
      z.looseObject({
        reply: z.string(),
        text: z.string(),
        in_thread: z.boolean(),
        state: z.enum(["requested", "sent", "failed"]),
        post: z.string().nullable(),
        url: z.string().nullable(),
        error: z.string().nullable(),
        result_hlc: z.string().nullable(),
      }),
    ),
    tasks: z.array(z.string()),
    /** The topic id; null for a card of an earlier version (openspec inbox-topic-agent). */
    topic: z.string().nullable(),
    invalid: z
      .looseObject({ reason: z.string(), replaced_by: z.string().nullable(), hlc: z.string() })
      .nullable(),
  })
  .meta({ id: "InboxCard" });
export type InboxCard = z.infer<typeof cardView>;

export const sourceView = z
  .looseObject({
    source: z.string(),
    kind: z.string(),
    name: z.string(),
    server_url: z.string(),
    credential: z.string(),
    collector: z.string().nullable(),
    username: z.string().nullable(),
    read_every_s: z.number(),
    channels: channelMode,
    conversations: z.array(
      z.looseObject({
        id: z.string(),
        name: z.string(),
        kind: z.string(),
        read: readLevel,
        projects: z.array(z.string()),
      }),
    ),
    triage: z.looseObject({
      model: z.string(),
      every_min: z.number(),
      days: z.array(z.number()),
      from: z.string().nullable(),
      to: z.string().nullable(),
      instruction: z.string(),
      paused: z.boolean(),
    }),
    removed: z.boolean(),
    /** Missing in an older configuration: `inboxPlan` gives the topics. */
    topics: z.array(z.looseObject(topicBody.shape)).optional(),
    /** The form of an earlier build: only `inboxPlan` reads it. */
    projects: z.array(z.looseObject({ project: z.string() })).optional(),
    no_project: z.looseObject({ direct: z.boolean() }).optional(),
    configured: ref,
    run_requested: ref.nullable(),
  })
  .meta({ id: "InboxSource" });
export type InboxSource = z.infer<typeof sourceView>;

/** The state of the collector of a source, from the health of the collecting device. */
export const sourceStatus = z
  .looseObject({
    source: z.string(),
    collector: z.string().nullable(),
    /** The `inbox` part of `health.yaml` of the collecting device, or null. */
    health: z
      .looseObject({
        last_read_at: z.string().nullable(),
        last_batch_at: z.string().nullable(),
        waiting: z.number(),
        triage: z.string(),
        error: z.string().nullable(),
        /** The state of the session of each topic (openspec inbox-topics, agent-session-link). */
        sessions: z
          .array(
            z.looseObject({
              topic: z.string(),
              /** The computer of the session (openspec inbox-topic-agent). */
              device: z.string().optional(),
              state: z.string(),
              waiting: z.number(),
              last_batch_at: z.string().nullable(),
              /** The cause of a `crashed` or `waiting` session; absent from an older awd. */
              cause: z.string().nullable().optional(),
              /** Why the session runs in tmux and not in Orca. */
              notice: z.string().nullable().optional(),
              /** The start of the turn that runs now. */
              working_since: z.string().nullable().optional(),
              agent_ref: z.record(z.string(), z.string()).nullable().optional(),
              host_ref: z.record(z.string(), z.string()).nullable().optional(),
            }),
          )
          .optional(),
      })
      .nullable(),
    /** The account of the token: only when this device tests the connection. */
    user: z.looseObject({ id: z.string(), username: z.string() }).nullable(),
  })
  .meta({ id: "InboxSourceStatus" });
export type InboxSourceStatus = z.infer<typeof sourceStatus>;

export const conversationsReply = z
  .array(
    z.looseObject({
      id: z.string(),
      name: z.string(),
      kind: z.string(),
      last_message_at: z.string().nullable(),
    }),
  )
  .meta({ id: "InboxConversations" });
export type InboxConversation = z.infer<typeof conversationsReply>[number];

export const askReply = z.looseObject({ ask: z.string(), card: cardView });
export const replyReply = z.looseObject({ reply: z.string(), card: cardView });
export const cardTaskReply = z.looseObject({ task: z.string(), key: z.string(), card: cardView });
export const okReply = z.looseObject({ ok: z.boolean() });

export type CardsReadInput = z.infer<typeof cardsReadBody>;
export type CardsReadReply = z.infer<typeof cardsReadReply>;
export type CardStateInput = z.infer<typeof cardStateBody>;
export type CardTaskInput = z.infer<typeof cardTaskBody>;
export type SourceInput = z.infer<typeof sourceBody>;

/** The input of a source from its view: the base of a change of one field. */
export function sourceInputOf(source: InboxSource): SourceInput {
  return {
    name: source.name,
    server_url: source.server_url,
    credential: source.credential,
    collector: source.collector,
    username: source.username,
    read_every_s: source.read_every_s,
    channels: source.channels,
    conversations: source.conversations.map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.kind as "direct" | "group" | "channel",
      read: c.read,
      projects: [...c.projects],
    })),
    triage: { ...source.triage },
    removed: source.removed,
    // Each save writes the topics (openspec inbox-topics, design 2).
    topics: inboxPlan({
      conversations: source.conversations.map((c) => ({
        ...c,
        kind: c.kind as "direct" | "group" | "channel",
      })),
      channels: source.channels,
      triage: source.triage,
      topics: source.topics,
      projects: source.projects as ProjectInbox[] | undefined,
      no_project: source.no_project as NoProjectInbox | undefined,
    }).topics,
  };
}

// ---- Client -------------------------------------------------------------------------------

const encode = encodeURIComponent;

export class InboxClient {
  readonly #client: AwClient;

  constructor(client: AwClient) {
    this.#client = client;
  }

  #base(ws: string): string {
    return `/v1/workspaces/${encode(ws)}`;
  }

  cards = (ws: string, query: z.infer<typeof cardListQuery> = {}) =>
    this.#client.request<InboxCard[]>("GET", `${this.#base(ws)}/inbox/cards`, z.array(cardView), {
      query,
    });
  card = (ws: string, card: string) =>
    this.#client.request<InboxCard>(
      "GET",
      `${this.#base(ws)}/inbox/cards/${encode(card)}`,
      cardView,
    );
  setState = (ws: string, card: string, body: CardStateInput) =>
    this.#client.request<InboxCard>(
      "POST",
      `${this.#base(ws)}/inbox/cards/${encode(card)}/state`,
      cardView,
      { body },
    );
  /** Sets the read state of many cards with one merge (openspec inbox-mark-read). */
  setRead = (ws: string, body: CardsReadInput) =>
    this.#client.request<CardsReadReply>(
      "POST",
      `${this.#base(ws)}/inbox/cards/read`,
      cardsReadReply,
      { body },
    );
  ask = (ws: string, card: string, text: string, attachments?: string[]) =>
    this.#client.request<z.infer<typeof askReply>>(
      "POST",
      `${this.#base(ws)}/inbox/cards/${encode(card)}/ask`,
      askReply,
      { body: attachments?.length ? { text, attachments } : { text } },
    );
  reply = (ws: string, card: string, text: string, inThread = true) =>
    this.#client.request<z.infer<typeof replyReply>>(
      "POST",
      `${this.#base(ws)}/inbox/cards/${encode(card)}/reply`,
      replyReply,
      { body: { text, in_thread: inThread } },
    );
  createTask = (ws: string, card: string, body: CardTaskInput) =>
    this.#client.request<z.infer<typeof cardTaskReply>>(
      "POST",
      `${this.#base(ws)}/inbox/cards/${encode(card)}/task`,
      cardTaskReply,
      { body },
    );
  /**
   * Resumes the Inbox session of a topic that stopped by itself: `inbox.session_requested`
   * (openspec agent-session-link). The collecting device acts on it.
   */
  resumeTopic = (ws: string, source: string, topic: string) =>
    this.#client.request<z.infer<typeof topicResumeReply>>(
      "POST",
      `${this.#base(ws)}/inbox/sources/${encode(source)}/topics/${encode(topic)}/resume`,
      topicResumeReply,
    );
  run = (ws: string, source?: string) =>
    this.#client.request<z.infer<typeof okReply>>("POST", `${this.#base(ws)}/inbox/run`, okReply, {
      body: source === undefined ? {} : { source },
    });
  sources = (ws: string) =>
    this.#client.request<InboxSource[]>("GET", `${this.#base(ws)}/sources`, z.array(sourceView));
  setSource = (ws: string, source: string, body: SourceInput) =>
    this.#client.request<InboxSource>(
      "PUT",
      `${this.#base(ws)}/sources/${encode(source)}`,
      sourceView,
      { body },
    );
  conversations = (ws: string, source: string) =>
    this.#client.request<InboxConversation[]>(
      "GET",
      `${this.#base(ws)}/sources/${encode(source)}/conversations`,
      conversationsReply,
    );
  status = (ws: string, source: string) =>
    this.#client.request<InboxSourceStatus>(
      "GET",
      `${this.#base(ws)}/sources/${encode(source)}/status`,
      sourceStatus,
    );
}
