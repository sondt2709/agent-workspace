// The Inbox commands of the aw CLI (openspec inbox-mattermost, spec aw-cli "Inbox and source
// commands"): `aw inbox …` and `aw source …`. They call the inbox routes of the local API.
import type { AwClient } from "@aw/client";
import {
  InboxClient,
  sourceInputOf,
  type InboxCard,
  type InboxSource,
  type SourceInput,
} from "@aw/client/inbox-api";
import { sessionOf, topicHasItems, topicId, type TopicInbox } from "@aw/client/inbox-plan";
import type { Command } from "@commander-js/extra-typings";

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
  return `${card.card.slice(-8)} ${flags} ${card.category.padEnd(8)} ${URGENCY[card.urgency] ?? card.urgency} ${(card.project ?? "-").padEnd(14)} ${card.title}`;
}

export function cardText(card: InboxCard): string {
  const lines = [
    `${card.title}`,
    `${card.category} · ${card.urgency} · ${card.project ?? "no project"} · ${card.conversation.name} · ${card.read ? "read" : "unread"}${card.done ? " · done" : ""}`,
    "",
    card.summary,
  ];
  if (card.task)
    lines.push("", `Suggested task: ${card.task.title} (${card.task.project ?? "no project"})`);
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

function sourceText(source: InboxSource): string {
  const { topics } = planInput(source);
  return [
    `${source.source}: ${source.name} ${source.server_url}${source.username ? ` as @${source.username}` : ""}`,
    `collects on: ${source.collector ?? "no device"} · every ${source.read_every_s} s`,
    ...topics.flatMap((t) => [
      `${t.id}: ${t.name} · ${sessionWord(t)} · every ${t.session.every_min} min · projects ${t.projects.join(", ") || "none"}`,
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
    .action(async (options) => {
      const cards = await inbox.cards(ctx.wsName(), {
        state: options.all ? "all" : "open",
        ...(options.unread ? { unread: "true" } : {}),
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

  const state = (name: string, description: string, body: Record<string, boolean>) =>
    group
      .command(name)
      .description(description)
      .argument("<card>", "the card id or its last 8 characters")
      .action(async (card) => {
        const value = await inbox.setState(ctx.wsName(), card, body);
        ctx.print(value, () => cardLine(value));
      });
  state("read", "Mark a card read", { read: true });
  state("unread", "Mark a card unread", { read: false });
  state("done", "Mark a card done", { done: true });
  state("undone", "Mark a card not done", { done: false });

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
    .description("Change the name, the projects or the items of a topic")
    .argument("<topic>", "the topic id or name")
    .option("--name <name>", "the new name")
    .option("--project <slug...>", "the projects; replaces the old projects")
    .option("--no-projects", "no project")
    .option("--direct <on|off>", "the direct messages and groups")
    .option("--mentions <on|off>", "the mentions in the channels of no topic")
    .option("--source <source>", "the source", "mattermost")
    .action(async (id, options) => {
      await change(options.source, (input) => {
        const t = topicOf(input, id);
        if (options.name !== undefined) t.name = options.name;
        if (options.projects === false) t.projects = [];
        if (options.project !== undefined) t.projects = options.project;
        t.direct = flag(options.direct, "--direct") ?? t.direct;
        t.mentions = flag(options.mentions, "--mentions") ?? t.mentions;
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
