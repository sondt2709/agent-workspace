// The Inbox commands of the aw CLI (openspec inbox-mattermost, spec aw-cli "Inbox and source
// commands"): `aw inbox …` and `aw source …`. They call the inbox routes of the local API.
import type { AwClient } from "@aw/client";
import { plainText } from "@aw/client/inbox";
import {
  InboxClient,
  sourceInputOf,
  type CardStateInput,
  type InboxCard,
  type InboxSource,
  type SourceInput,
} from "@aw/client/inbox-api";
import {
  DEFAULT_BATCH_LIMIT_MIN,
  DEFAULT_TOPIC_PERMISSIONS,
  sessionOf,
  topicDevice,
  topicHasItems,
  topicId,
  type TopicInbox,
} from "@aw/client/inbox-plan";
import type { Command } from "@commander-js/extra-typings";
import { readFile } from "node:fs/promises";

export interface InboxCommandContext {
  client: AwClient;
  wsName: () => string;
  print: (value: unknown, text: () => string) => void;
  inputError: (message: string) => Error;
}

const URGENCY: Record<string, string> = { high: "high  ", normal: "normal", low: "low   " };

/** One line of a card: the short id, the category, the urgency, the project and the title. */
export function cardLine(card: InboxCard): string {
  const flags = `${card.read ? " " : "*"}${card.done ? "d" : " "}`;
  return `${card.card.slice(-8)} ${flags} ${card.category.padEnd(8)} ${URGENCY[card.urgency] ?? card.urgency} ${(card.project ?? "-").padEnd(14)} ${plainText(card.title)}`;
}

export function cardText(card: InboxCard): string {
  const lines = [
    plainText(card.title),
    ...(card.invalid ? [`Invalid: ${card.invalid.reason}`] : []),
    `${card.category} · ${card.urgency} · ${card.topic ?? "no topic"} · ${card.project ?? "no project"} · ${card.conversation.name} · ${card.read ? "read" : "unread"}${card.done ? " · done" : ""}`,
    "",
    card.summary,
  ];
  if (card.task)
    lines.push(
      "",
      `Suggested task: ${plainText(card.task.title)} (${card.task.project ?? "no project"})`,
    );
  if (card.answer) lines.push("", `Suggested answer: ${card.answer.text}`);
  lines.push("", "Messages:");
  for (const m of card.messages)
    lines.push(`  ${m.at.slice(0, 16).replace("T", " ")} ${m.author}: ${m.text}`);
  for (const c of card.chat) lines.push(`  [${c.kind}] ${c.text}`);
  for (const r of card.replies)
    lines.push(`  [reply ${r.state}] ${r.text}${r.url ? ` ${r.url}` : ""}`);
  return lines.join("\n");
}

/** The state of a topic session in `aw source show`. */
const sessionWord = (t: TopicInbox) =>
  t.session.paused ? "stopped" : topicHasItems(t) ? "started" : "no session";

/** The computer and the other choices of a topic session in `aw source show`. */
function sessionLine(source: InboxSource, t: TopicInbox): string {
  const s = t.session;
  const options = Object.entries(s.agent_options ?? {}).map(([k, v]) => `${k}=${String(v)}`);
  return [
    `  runs on ${topicDevice(source, t) ?? "no device"}`,
    ...(s.agent ? [s.agent] : []),
    s.host ?? "tmux",
    ...(s.folder ? [s.folder] : []),
    `permissions ${s.permission_mode ?? DEFAULT_TOPIC_PERMISSIONS}`,
    ...options,
    `limit ${s.batch_limit_min ?? DEFAULT_BATCH_LIMIT_MIN} min`,
  ].join(" · ");
}

function sourceText(source: InboxSource): string {
  const { topics } = planInput(source);
  return [
    `${source.source}: ${source.name} ${source.server_url}${source.username ? ` as @${source.username}` : ""}`,
    `collects on: ${source.collector ?? "no device"} · every ${source.read_every_s} s`,
    ...topics.flatMap((t) => [
      `${t.id}: ${t.name} · ${sessionWord(t)} · every ${t.session.every_min} min · projects ${t.projects.join(", ") || "none"}`,
      sessionLine(source, t),
      ...(t.direct ? ["  direct messages and groups"] : []),
      ...(t.mentions ? ["  mentions in other channels"] : []),
      ...t.channels.map((c) => `  ${c.read.padEnd(8)} ${c.name} (${c.kind})`),
    ]),
  ].join("\n");
}

/** The input of a source with its topics (openspec inbox-topics). */
function planInput(source: InboxSource): SourceInput & { topics: TopicInbox[] } {
  return sourceInputOf(source) as SourceInput & { topics: TopicInbox[] };
}

export function addInboxCommands(program: Command, ctx: InboxCommandContext): void {
  const inbox = new InboxClient(ctx.client);
  const group = program.command("inbox").description("The cards of the incoming messages");

  group
    .command("list")
    .description("List the open cards")
    .option("--unread", "only the unread cards")
    .option("--all", "also the done cards")
    .option("--invalid", "only the cards that the agent marked invalid")
    .option("--topic <topic>", "only the cards of this topic id; none: the cards with no topic")
    .action(async (options) => {
      const cards = await inbox.cards(ctx.wsName(), {
        state: options.invalid ? "invalid" : options.all ? "all" : "open",
        ...(options.unread ? { unread: "true" } : {}),
        ...(options.topic === undefined ? {} : { topic: options.topic }),
      });
      ctx.print(cards, () => (cards.length === 0 ? "No cards" : cards.map(cardLine).join("\n")));
    });

  group
    .command("show")
    .description("Print a card with its messages")
    .argument("<card>", "the card id or its last 8 characters")
    .action(async (card) => {
      const value = await inbox.card(ctx.wsName(), card);
      ctx.print(value, () => cardText(value));
    });

  const state = (name: string, description: string, body: CardStateInput) =>
    group
      .command(name)
      .description(description)
      .argument("<card>", "the card id or its last 8 characters")
      .action(async (card) => {
        const value = await inbox.setState(ctx.wsName(), card, body);
        ctx.print(value, () => cardLine(value));
      });
  for (const [name, read] of [
    ["read", true],
    ["unread", false],
  ] as const) {
    group
      .command(name)
      .description(`Mark one or more cards ${name}`)
      .argument("<card...>", "the card ids or their last 8 characters")
      .action(async (cards) => {
        const reply = await inbox.setRead(ctx.wsName(), { cards, read });
        const n = reply.changed.length;
        ctx.print(reply, () => `${n} ${n === 1 ? "card" : "cards"} marked ${name}`);
      });
  }
  state("done", "Mark a card done", { done: true });
  state("undone", "Mark a card not done", { done: false });
  state("valid", "Make an invalid card valid again", { valid: true });

  group
    .command("reply")
    .description("Send a reply to the thread of the card (the collecting device posts it)")
    .argument("<card>", "the card id or its last 8 characters")
    .argument("<text>", "the reply")
    .option("--channel", "post in the conversation, not in the thread")
    .action(async (card, text, options) => {
      const value = await inbox.reply(ctx.wsName(), card, text, !options.channel);
      ctx.print(value, () => `Reply ${value.reply} waits for the collecting device`);
    });

  group
    .command("ask")
    .description("Ask the triage agent about a card")
    .argument("<card>", "the card id or its last 8 characters")
    .argument("<text>", "the question")
    .action(async (card, text) => {
      const value = await inbox.ask(ctx.wsName(), card, text);
      ctx.print(value, () => `Ask ${value.ask} sent`);
    });

  group
    .command("run")
    .description("Read the source and send the waiting messages now")
    .action(async () => {
      const value = await inbox.run(ctx.wsName());
      ctx.print(value, () => "Run requested");
    });

  const source = program.command("source").description("The sources of the Inbox");

  source
    .command("show")
    .description("Print the sources")
    .action(async () => {
      const list = await inbox.sources(ctx.wsName());
      ctx.print(list, () => (list.length === 0 ? "No source" : list.map(sourceText).join("\n\n")));
    });

  source
    .command("set")
    .description("Add or change the Mattermost source")
    .argument("<kind>", "mattermost")
    .requiredOption("--url <url>", "the server, for example https://chat.example.com")
    .requiredOption("--credential <name>", "the credential that holds the personal access token")
    .requiredOption("--collector <device>", "the computer that reads the source")
    .action(async (kind, options) => {
      if (kind !== "mattermost") throw ctx.inputError("Only the kind mattermost exists");
      const list = await inbox.sources(ctx.wsName());
      const old = list.find((s) => s.source === kind);
      const value = await inbox.setSource(ctx.wsName(), kind, {
        ...(old ? sourceInputOf(old) : {}),
        name: old?.name ?? "Mattermost",
        server_url: options.url,
        credential: options.credential,
        collector: options.collector,
      });
      ctx.print(value, () => sourceText(value));
    });

  source
    .command("conversations")
    .description("List the conversations that the account can read")
    .argument("[source]", "the source", "mattermost")
    .action(async (id) => {
      const list = await inbox.conversations(ctx.wsName(), id);
      ctx.print(list, () => list.map((c) => `${c.id}  ${c.kind.padEnd(8)} ${c.name}`).join("\n"));
    });

  const current = async (id: string) => {
    const found = (await inbox.sources(ctx.wsName())).find((s) => s.source === id);
    if (!found) throw ctx.inputError(`No source ${id}`);
    return found;
  };
  const flag = (value: string | undefined, name: string): boolean | undefined => {
    if (value === undefined) return undefined;
    if (value !== "on" && value !== "off") throw ctx.inputError(`${name} is on or off`);
    return value === "on";
  };
  const oneOf = <T extends string>(value: string, name: string, list: readonly T[]): T => {
    const found = list.find((x) => x === value);
    if (found === undefined) throw ctx.inputError(`${name} is one of ${list.join(", ")}`);
    return found;
  };
  /** The session choices of `aw source topic set` (openspec inbox-topic-agent). */
  const sessionChange = async (options: {
    device?: string | boolean | undefined;
    agent?: string | undefined;
    host?: string | undefined;
    folder?: string | undefined;
    permissions?: string | undefined;
    option?: string[] | undefined;
    limit?: string | undefined;
    instructionFile?: string | undefined;
  }): Promise<Partial<TopicInbox["session"]>> => {
    const out: Partial<TopicInbox["session"]> = {};
    if (typeof options.device === "string") out.device = options.device;
    if (options.agent !== undefined) out.agent = options.agent;
    if (options.host !== undefined) {
      out.host = oneOf(options.host, "--host", ["tmux", "orca"] as const);
    }
    if (options.folder !== undefined) out.folder = options.folder;
    if (options.permissions !== undefined) {
      const modes = ["default", "accept_edits", "skip"] as const;
      out.permission_mode = oneOf(options.permissions, "--permissions", modes);
    }
    if (options.option !== undefined) {
      out.agent_options = Object.fromEntries(
        options.option.map((text) => {
          const at = text.indexOf("=");
          if (at < 1) throw ctx.inputError("--option is <key>=<value>");
          const value = text.slice(at + 1);
          return [text.slice(0, at), value === "true" ? true : value === "false" ? false : value];
        }),
      );
    }
    if (options.limit !== undefined) {
      const limit = Number(options.limit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 1440) {
        throw ctx.inputError("--limit is a number of minutes from 1 to 1440");
      }
      out.batch_limit_min = limit;
    }
    if (options.instructionFile !== undefined) {
      out.instruction = (await readFile(options.instructionFile, "utf8")).trim();
    }
    return out;
  };
  /** Changes the topics of a source and prints the source. */
  const change = async (id: string, fn: (input: ReturnType<typeof planInput>) => void) => {
    const input = planInput(await current(id));
    fn(input);
    const value = await inbox.setSource(ctx.wsName(), id, input);
    ctx.print(value, () => sourceText(value));
  };
  const topicOf = (input: ReturnType<typeof planInput>, id: string) => {
    const topic = input.topics.find((t) => t.id === id || t.name === id);
    if (!topic) throw ctx.inputError(`No topic ${id}`);
    return topic;
  };

  source
    .command("remove")
    .description("Remove a source: AW stops reading it and stops its topic sessions")
    .argument("[source]", "the source", "mattermost")
    .action(async (id) => {
      const input = planInput(await current(id));
      // The cards and the credential stay (spec inbox-sources "Remove a source").
      await inbox.setSource(ctx.wsName(), id, { ...input, removed: true });
      ctx.print({ source: id, removed: true }, () => `Removed the source ${id}`);
    });

  const topic = source.command("topic").description("The topics of the Inbox");
  topic
    .command("add")
    .description("Add a topic; its session waits for a start")
    .argument("<name>", "the name, for example Billing")
    .option("--project <slug...>", "the projects of the topic")
    .option("--source <source>", "the source", "mattermost")
    .action(async (name, options) => {
      const view = await current(options.source);
      await change(options.source, (input) => {
        input.topics.push({
          id: topicId(name, new Set(input.topics.map((t) => t.id))),
          name,
          projects: options.project ?? [],
          channels: [],
          direct: false,
          mentions: false,
          session: sessionOf(view.triage, true),
        });
      });
    });

  topic
    .command("set")
    .description("Change the name, the projects, the items or the agent session of a topic")
    .argument("<topic>", "the topic id or name")
    .option("--name <name>", "the new name")
    .option("--project <slug...>", "the projects; replaces the old projects")
    .option("--no-projects", "no project")
    .option("--direct <on|off>", "the direct messages and groups")
    .option("--mentions <on|off>", "the mentions in the channels of no topic")
    .option("--device <device>", "the computer that runs the session")
    .option("--no-device", "run the session on the collecting device")
    .option("--agent <name>", "the agent, for example claude")
    .option("--host <tmux|orca>", "the session host")
    .option("--folder <path>", "the absolute working folder")
    .option("--permissions <mode>", "default, accept_edits or skip")
    .option("--option <key=value...>", "an option of the agent, for example model=sonnet")
    .option("--limit <minutes>", "the time limit of a batch, 1 to 1440 minutes")
    .option("--instruction-file <file>", "the file with the instruction for the agent")
    .option("--source <source>", "the source", "mattermost")
    .action(async (id, options) => {
      const session = await sessionChange(options);
      await change(options.source, (input) => {
        const t = topicOf(input, id);
        if (options.name !== undefined) t.name = options.name;
        if (options.projects === false) t.projects = [];
        if (options.project !== undefined) t.projects = options.project;
        t.direct = flag(options.direct, "--direct") ?? t.direct;
        t.mentions = flag(options.mentions, "--mentions") ?? t.mentions;
        const { agent_options, ...fields } = session;
        Object.assign(t.session, fields);
        if (options.device === false) delete t.session.device;
        if (agent_options) {
          t.session.agent_options = { ...t.session.agent_options, ...agent_options };
        }
      });
    });

  topic
    .command("remove")
    .description("Remove a topic: its session stops, its cards stay")
    .argument("<topic>", "the topic id or name")
    .option("--source <source>", "the source", "mattermost")
    .action(async (id, options) => {
      await change(options.source, (input) => {
        const t = topicOf(input, id);
        input.topics = input.topics.filter((x) => x !== t);
      });
    });

  source
    .command("read")
    .description("Add a conversation to a topic with a read level, or remove it with off")
    .argument("<conversation>", "the conversation id or name, for example ~billing")
    .argument("<level>", "all, tagged or off")
    .requiredOption("--topic <topic>", "the topic id or name")
    .option("--source <source>", "the source", "mattermost")
    .action(async (conversation, level, options) => {
      if (!["all", "tagged", "off"].includes(level)) {
        throw ctx.inputError("The level is all, tagged or off");
      }
      const known = await inbox.conversations(ctx.wsName(), options.source);
      const found = known.find((c) => c.id === conversation || c.name === conversation);
      if (!found) throw ctx.inputError(`No conversation ${conversation}`);
      await change(options.source, (input) => {
        const t = topicOf(input, options.topic);
        t.channels = t.channels.filter((c) => c.id !== found.id);
        if (level !== "off") {
          t.channels.push({
            id: found.id,
            name: found.name,
            kind: found.kind as "direct" | "group" | "channel",
            read: level as "all" | "tagged",
          });
        }
      });
    });

  for (const [name, paused] of [
    ["start", false],
    ["stop", true],
  ] as const) {
    source
      .command(name)
      .description(`${paused ? "Stop" : "Start"} the Inbox session of a topic`)
      .argument("<topic>", "the topic id or name")
      .option("--source <source>", "the source", "mattermost")
      .action(async (id, options) => {
        await change(options.source, (input) => {
          topicOf(input, id).session.paused = paused;
        });
      });
  }

  source
    .command("resume")
    .description("Resume the Inbox session of a topic that stopped by itself")
    .argument("<topic>", "the topic id or name")
    .option("--source <source>", "the source", "mattermost")
    .action(async (id, options) => {
      const topic = topicOf(planInput(await current(options.source)), id);
      const value = await inbox.resumeTopic(ctx.wsName(), options.source, topic.id);
      ctx.print(
        value,
        () => `Requested: resume the session of ${topic.name} (request ${value.request})`,
      );
    });
}
