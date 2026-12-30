// The topics of a source (openspec inbox-topics, design 2): awd routes the messages with them, and
// the Sources page shows and writes them. An older `source.configured` has no `topics`: the plan
// comes from its older fields, and nothing that was read stops being read.
import type {
  NoProjectInbox,
  ProjectInbox,
  SourceConfigured,
  SourceTriage,
  TopicInbox,
  TopicSession,
} from "@aw/schema";

export type { TopicInbox, TopicSession };

/** The id of the topic that a migration makes for the direct messages. */
export const DIRECT_TOPIC = "direct";
/** The id of the topic that a migration makes for the selected conversations with no project. */
export const OTHER_TOPIC = "other";

export interface InboxPlan {
  topics: TopicInbox[];
}

type PlanSource = Pick<SourceConfigured, "conversations" | "channels" | "triage"> & {
  topics?: TopicInbox[] | undefined;
  projects?: ProjectInbox[] | undefined;
  no_project?: NoProjectInbox | undefined;
};

/** A session with the schedule and the instruction of the source triage: no model. */
export function sessionOf(
  triage: Pick<SourceTriage, "every_min" | "days" | "from" | "to" | "instruction">,
  paused: boolean,
): TopicSession {
  return {
    every_min: triage.every_min,
    days: [...triage.days],
    from: triage.from,
    to: triage.to,
    instruction: triage.instruction,
    paused,
  };
}

/** A slug of a name, unique among `taken`: `billing`, `billing-2`; `topic` for a name with none. */
export function topicId(name: string, taken: ReadonlySet<string>): string {
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      // The accents of NFKD: "É" gives "e".
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50)
      .replace(/-+$/, "") || "topic";
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

/** The topics of a source: the new form as it is, else the older forms changed (design 2). */
export function inboxPlan(source: PlanSource): InboxPlan {
  if (source.topics !== undefined) return { topics: source.topics.map((t) => structuredClone(t)) };
  if (source.projects !== undefined) return fromProjects(source);
  return fromConversations(source);
}

/** The form of an earlier build: one topic for each project, and "No project" to "Direct". */
function fromProjects(source: PlanSource): InboxPlan {
  const topics: TopicInbox[] = (source.projects ?? []).map((p) => ({
    id: p.project,
    name: p.project,
    projects: [p.project],
    channels: p.channels.map((c) => ({ ...c })),
    direct: false,
    mentions: false,
    session: sessionOf(p.session, p.session.paused),
  }));
  const none = source.no_project;
  const taken = new Set(topics.map((t) => t.id));
  topics.push({
    id: taken.has(DIRECT_TOPIC) ? topicId("Direct messages", taken) : DIRECT_TOPIC,
    name: "Direct messages",
    projects: [],
    channels: [],
    direct: none?.direct ?? true,
    mentions: none?.mentions ?? false,
    session: sessionOf(
      none?.session ?? source.triage,
      none?.session.paused ?? source.triage.paused,
    ),
  });
  return { topics };
}

/**
 * The first form (one triage session, conversations with projects): one topic for each set of
 * projects, "Other" for the channels with no project, and "Direct messages" for the direct
 * messages and the groups. The levels, the projects and the pause stay.
 */
function fromConversations(source: PlanSource): InboxPlan {
  const session = () => sessionOf(source.triage, source.triage.paused);
  const bySet = new Map<string, TopicInbox>();
  const taken = new Set<string>([DIRECT_TOPIC, OTHER_TOPIC]);
  const other: TopicInbox = {
    id: OTHER_TOPIC,
    name: "Other",
    projects: [],
    channels: [],
    direct: false,
    mentions: false,
    session: session(),
  };
  // A direct message or a group with no level was read as tagged: the item stays on, unless the
  // person set the level off on one of them.
  const direct: TopicInbox = {
    id: DIRECT_TOPIC,
    name: "Direct messages",
    projects: [],
    channels: [],
    direct: !source.conversations.some((c) => c.kind !== "channel" && c.read === "off"),
    mentions: source.channels === "all",
    session: session(),
  };
  for (const c of source.conversations) {
    if (c.read === "off") continue;
    const row = { id: c.id, name: c.name, kind: c.kind, read: c.read };
    const projects = [...new Set(c.projects)].sort();
    if (projects.length === 0) {
      (c.kind === "channel" ? other : direct).channels.push(row);
      continue;
    }
    const key = projects.join(",");
    let topic = bySet.get(key);
    if (!topic) {
      const id = topicId(projects.join("-"), taken);
      taken.add(id);
      topic = {
        id,
        name: projects.join(", "),
        projects,
        channels: [],
        direct: false,
        mentions: false,
        session: session(),
      };
      bySet.set(key, topic);
    }
    topic.channels.push(row);
  }
  const topics = [...bySet.values()];
  if (other.channels.length > 0) topics.push(other);
  topics.push(direct);
  return { topics };
}

/** The time limit of an item when the topic has none (`BATCH_LIMIT_MIN` of @aw/schema). */
export const DEFAULT_BATCH_LIMIT_MIN = 10;

/** The computer that reads the source for a topic and runs its session, or null with none. */
export function topicDevice(
  source: { collector: string | null },
  topic: { session: Pick<TopicSession, "device"> },
): string | null {
  return topic.session.device ?? source.collector;
}

/**
 * The computer that posts the replies of a card and sends its push: the device of its topic, else
 * the collecting device (openspec inbox-topic-agent, design 2). One device only, for each card.
 */
export function cardDevice(
  source: { collector: string | null },
  plan: InboxPlan,
  card: { topic: string | null },
): string | null {
  const topic = card.topic === null ? undefined : plan.topics.find((t) => t.id === card.topic);
  return topic ? topicDevice(source, topic) : source.collector;
}

/** What the agent of a topic can use: `sort` when the topic says nothing. */
export function topicAccessOf(topic: { session: Pick<TopicSession, "access"> }): "sort" | "full" {
  return topic.session.access ?? "sort";
}

/** The problem of the session choices of a topic, or null: Full access needs an absolute folder. */
export function topicProblem(session: Pick<TopicSession, "access" | "folder">): string | null {
  return session.access === "full" && !session.folder?.startsWith("/")
    ? "Full access needs an absolute folder"
    : null;
}

/** True when the session of a topic gets messages: started and with something to read. */
export function topicOn(t: TopicInbox): boolean {
  return !t.session.paused && topicHasItems(t);
}

/** True when a topic has something to read (else the page shows "No session"). */
export function topicHasItems(t: TopicInbox): boolean {
  return t.channels.length > 0 || t.direct || t.mentions;
}
