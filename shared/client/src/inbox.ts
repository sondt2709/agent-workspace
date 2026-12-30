// The rules of the Inbox and the project filter that both apps use (openspec inbox-mattermost and
// nav-tasks-needs-you). Kotlin: InboxCards.kt and ProjectFilter.kt in android/control, tested with
// the same fixtures: contracts/fixtures/inbox/cards.json and contracts/fixtures/filters/projects.json.

/** The value of "No project" in a project filter, and of "No topic" in a topic filter. */
export const NO_PROJECT = "none";

/**
 * The items of the selected projects. An empty selection keeps all items. `none` selects the items
 * with no project.
 */
export function filterByProjects<T>(
  items: readonly T[],
  selected: readonly string[],
  projectOf: (item: T) => string | null,
): T[] {
  if (selected.length === 0) return [...items];
  const set = new Set(selected);
  return items.filter((item) => set.has(projectOf(item) ?? NO_PROJECT));
}

/** The text of the filter chip: "Project", 1 or 2 names, or "<n> projects". */
export function projectFilterLabel(
  selected: readonly string[],
  nameOf: (slug: string) => string,
): string {
  if (selected.length === 0) return "Project";
  const names = selected.map((slug) => (slug === NO_PROJECT ? "No project" : nameOf(slug)));
  return names.length <= 2 ? names.join(", ") : `${names.length} projects`;
}

/** The selection of the route parameter `projects=a,b`: known slugs (and `none` when allowed). */
export function parseProjectFilter(
  value: string | null,
  known: readonly string[],
  allowNone: boolean,
): string[] {
  if (value === null || value === "") return [];
  const allowed = new Set([...known, ...(allowNone ? [NO_PROJECT] : [])]);
  return [...new Set(value.split(","))].filter((slug) => allowed.has(slug));
}

/** The rows of a project filter list for a search text: "No project" first, then by name. */
export function projectFilterRows(
  projects: readonly { slug: string; name: string }[],
  search: string,
  allowNone: boolean,
): { slug: string; name: string }[] {
  const text = search.trim().toLowerCase();
  const rows = [
    ...(allowNone ? [{ slug: NO_PROJECT, name: "No project" }] : []),
    // By the lower-case name, then by the name, by UTF-16 code unit: the same order as the phone
    // (contracts/fixtures/filters/projects.json), not the order of a locale.
    ...[...projects].sort(
      (a, b) =>
        byCodeUnit(a.name.toLowerCase(), b.name.toLowerCase()) || byCodeUnit(a.name, b.name),
    ),
  ];
  return text === "" ? rows : rows.filter((row) => row.name.toLowerCase().includes(text));
}

export type CardCategory = "action" | "question" | "info";
export type CardUrgency = "high" | "normal" | "low";

/** The fields of a card that the list rules read (a part of `CardView` of `@aw/core`). */
export interface CardRowInput {
  card: string;
  category: CardCategory;
  urgency: CardUrgency;
  project: string | null;
  read: boolean;
  done: boolean;
  last_message_at: string;
  /** The topic id; null or absent for a card of an older version (openspec inbox-topic-agent). */
  topic?: string | null | undefined;
  /** The invalid state of the card; null, false or absent for a valid card. */
  invalid?: unknown;
}

export interface CardFilter {
  category: CardCategory | "all";
  projects: string[];
  /** The topic ids; `none` selects the cards with no topic. Empty: each card. */
  topics: string[];
  unread: boolean;
  /** Show the done cards too. */
  done: boolean;
  /** Show the invalid cards too. */
  invalid: boolean;
  sort: "urgency" | "newest";
}

export const DEFAULT_CARD_FILTER: CardFilter = {
  category: "all",
  projects: [],
  topics: [],
  unread: false,
  done: false,
  invalid: false,
  sort: "urgency",
};

const URGENCY_RANK: Record<CardUrgency, number> = { high: 0, normal: 1, low: 2 };

function newest(a: CardRowInput, b: CardRowInput): number {
  if (a.last_message_at !== b.last_message_at)
    return a.last_message_at < b.last_message_at ? 1 : -1;
  return a.card < b.card ? -1 : a.card > b.card ? 1 : 0;
}

/** True for a card that the agent marked invalid. */
export function isInvalid(card: Pick<CardRowInput, "invalid">): boolean {
  return Boolean(card.invalid);
}

/** The open cards: valid and not done. Each count of the Inbox uses them. */
export function openCards<T extends CardRowInput>(cards: readonly T[]): T[] {
  return cards.filter((c) => !c.done && !isInvalid(c));
}

/** The cards of the list, in the order of the sort: urgency (high first), then the newest. */
export function cardRows<T extends CardRowInput>(cards: readonly T[], filter: CardFilter): T[] {
  let rows = cards.filter((c) => (isInvalid(c) ? filter.invalid : filter.done || !c.done));
  rows = filterByProjects(rows, filter.projects, (c) => c.project);
  rows = filterByProjects(rows, filter.topics, (c) => c.topic ?? null);
  if (filter.category !== "all") rows = rows.filter((c) => c.category === filter.category);
  if (filter.unread) rows = rows.filter((c) => !c.read);
  return [...rows].sort((a, b) =>
    filter.sort === "urgency"
      ? URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency] || newest(a, b)
      : newest(a, b),
  );
}

/** The counts of the open cards of each category and the unread open cards. */
export function cardCounts(cards: readonly CardRowInput[]): Record<CardCategory, number> & {
  unread: number;
} {
  const open = openCards(cards);
  return {
    action: open.filter((c) => c.category === "action").length,
    question: open.filter((c) => c.category === "question").length,
    info: open.filter((c) => c.category === "info").length,
    unread: open.filter((c) => !c.read).length,
  };
}

/** The number of unread open cards of each topic; `none` for the cards with no topic. */
export function topicUnread(cards: readonly CardRowInput[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const card of openCards(cards)) {
    if (card.read) continue;
    const topic = card.topic ?? NO_PROJECT;
    counts[topic] = (counts[topic] ?? 0) + 1;
  }
  return counts;
}

/** The longest message text that a batch gives the agent (design 6). */
export const FENCE_TEXT_MAX = 8000;

/** A control character (but a tab or a line break) or an invisible format character. */
function hidden(code: number): boolean {
  if (code === 0x09 || code === 0x0a) return false;
  return (
    code < 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x2064) ||
    code === 0xfeff
  );
}

/**
 * A message text for a batch in a fence (design 6): no run of 3 backticks, no control
 * character but a line break or a tab, no invisible format character, at most 8,000 characters.
 */
export function fenceText(text: string): string {
  const clean = [...text.replace(/\r\n?/g, "\n")]
    .filter((char) => !hidden(char.codePointAt(0)!))
    .join("")
    .replace(/`{3,}/g, (run) => "'".repeat(run.length));
  return clean.length > FENCE_TEXT_MAX ? `${clean.slice(0, FENCE_TEXT_MAX)} [cut]` : clean;
}

function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The ask of the button "Run again" of a card: the agent does the work of the card again. */
export const RUN_AGAIN_TEXT =
  "Run this card again. Read the current instruction and the messages of this card. Do the work of the instruction, then update this card.";

// ---- The times and the plain text of a card (openspec inbox-mark-read) ----------------------

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** The parts of a time in a time zone (the zone of the device with no `zone`). */
function timeParts(ms: number, zone?: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    ...(zone === undefined ? {} : { timeZone: zone }),
    hourCycle: "h23",
    weekday: "short",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "shortOffset",
  }).formatToParts(ms);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const [year, month, day] = [Number(get("year")), Number(get("month")), Number(get("day"))];
  return {
    year,
    date: `${day} ${MONTHS[month - 1]}`,
    /** The number of the calendar day, to compare days with no clock change in between. */
    dayNumber: Date.UTC(year, month - 1, day) / 86_400_000,
    clock: `${get("hour")}:${get("minute")}`,
    seconds: get("second"),
    weekday: get("weekday"),
    // One text for UTC: "GMT+0" and "GMT" are different ICU versions.
    offset: get("timeZoneName").replace(/^GMT\+0$/, "GMT"),
  };
}

/** "Today 10:41", "Yesterday 10:41", "28 Dec 10:41", or "28 Dec 2025 10:41" for another year. */
export function cardTime(iso: string, now: number, zone?: string): string {
  const at = timeParts(Date.parse(iso), zone);
  const today = timeParts(now, zone);
  const days = today.dayNumber - at.dayNumber;
  if (days === 0) return `Today ${at.clock}`;
  if (days === 1) return `Yesterday ${at.clock}`;
  return `${at.date}${at.year === today.year ? "" : ` ${at.year}`} ${at.clock}`;
}

/** The full time: "Mon 28 Dec 2026, 10:41:05 GMT+7". */
export function fullTime(iso: string, zone?: string): string {
  const at = timeParts(Date.parse(iso), zone);
  return `${at.weekday} ${at.date} ${at.year}, ${at.clock}:${at.seconds} ${at.offset}`;
}

/** The marks of each step, in order. A step keeps the text of its first group. */
const MARKS: RegExp[] = [
  // The marks at the start of a line: a heading and a quote.
  /^ {0,3}(?:>[ \t]?|#{1,6}[ \t]+)+/gm,
  // An image or a link; the address can have one pair of brackets and a title.
  /!?\[([^[\]]*)\]\((?:[^()\n]|\([^()\n]*\))*\)/g,
  // A link that the source cut in its address.
  /!?\[([^[\]]*)\]\([^)\n]*$/g,
  /<(https?:\/\/[^\s<>]+)>/g,
  // Bold, italic and strikethrough: only around a word, so 2 * 3 and snake_case stay.
  /(?<![\p{L}\p{N}_])__(?=\S)(.+?)(?<=\S)__(?![\p{L}\p{N}_])/gu,
  /\*\*(?=\S)(.+?)(?<=\S)\*\*(?!\*)/g,
  /(?<![\p{L}\p{N}_])_(?=\S)([^_\n]+?)(?<=\S)_(?![\p{L}\p{N}_])/gu,
  /(?<![\p{L}\p{N}*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\p{L}\p{N}*])/gu,
  /~~(?=\S)(.+?)(?<=\S)~~/g,
];

/**
 * A title or a quoted message with no Markdown marks. Each other character stays. It is no parser: a
 * parser does not know a link that the source cut. The phone has the same rule (`CardTexts.plain`).
 */
export function plainText(text: string): string {
  // The code and the escaped characters keep their characters: they wait in `kept`.
  const kept: string[] = [];
  const keep = (value: string) => `\u{E000}${kept.push(value) - 1}\u{E001}`;
  let result = text
    .replace(/\\([!-/:-@[-`{-~])/g, (_, char: string) => keep(char))
    .replace(/(`+)(?!`)(.+?)(?<!`)\1(?!`)/g, (_, _ticks, code: string) => keep(code.trim()));
  for (const mark of MARKS) result = result.replace(mark, (_, inner?: unknown) => textOf(inner));
  // A code part can have an escaped character in it, so the parts come back from the last one.
  for (let i = kept.length - 1; i >= 0; i--)
    result = result.replace(`\u{E000}${i}\u{E001}`, () => kept[i]!);
  return result;
}

/** The first group of a match; a match with no group gives its offset (a number). */
const textOf = (group: unknown): string => (typeof group === "string" ? group : "");
