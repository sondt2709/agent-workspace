// The ignore rules of a linked folder (openspec knowledge-linked-folders, design decisions 6 and
// 7): `.gitignore` and `.awignore` text to an ordered list for the sync engine. git uses the last
// rule that matches, and a file in an ignored folder stays ignored. The engine uses the first line
// that matches, and a line for a folder also counts for each file in it. So a plain translation
// would sync files that git keeps out. This module adds guard lines before each `!` line, and
// drops a `!` rule that it cannot translate exactly: the file then stays out. One case has no
// warning: with `lib*` and `!lib`, the folder `lib/lib` stays out, and git includes it.

/** One rule of an ignore file. A path is a list of segments; `**` is any number of folders. */
interface Rule {
  include: boolean;
  segments: string[];
  /** The rule ends with `/`: it matches only a folder. */
  folderOnly: boolean;
  /** Null for a default rule. */
  source: IgnoreSource | null;
  line: number;
  text: string;
  /** The engine can delete such a file when it blocks the delete of its folder. */
  disposable?: boolean;
}

/**
 * One line for the engine, in the order "the first match wins". `self` matches the path and each
 * path in it, `contents` only the paths in it.
 */
export interface IgnoreEntry {
  include: boolean;
  segments: string[];
  match: "self" | "contents";
  disposable?: boolean;
  /**
   * The line ignores a folder (`docs/`), not the paths in it (`docs/**`). A later rule that
   * includes this folder also includes its paths.
   */
  folder?: boolean;
  /**
   * The number of segments of the ignored folder that is the reason for this line. A later rule
   * that includes this folder makes the line useless.
   */
  reason?: number;
}

export type IgnoreSource = ".gitignore" | ".awignore";

/** A rule that AW does not use as written. */
export interface IgnoreWarning {
  file: IgnoreSource;
  line: number;
  rule: string;
  reason: string;
}

export interface CompiledIgnores {
  entries: IgnoreEntry[];
  warnings: IgnoreWarning[];
}

/** The key files that stay out by default. */
export const KEY_FILE_PATTERNS = [
  ".env*",
  "*.pem",
  "*.key",
  "*.p12",
  "*.pfx",
  "*.ovpn",
  "*.kdbx",
  "id_rsa*",
  "id_ecdsa*",
  "id_ed25519*",
];
/** Files that a computer makes again: they never block the delete of a folder. */
const DISPOSABLE = [".DS_Store"];
const DEFAULT_PATTERNS = ["node_modules", ...KEY_FILE_PATTERNS];
/** More lines than this make the engine slow: the later `!` rules are not used. */
export const MAX_ENTRIES = 2_000;
/** The most rules of the 2 ignore files. The time to translate them grows faster than the number. */
export const MAX_RULES = 2_000;
/** After this number of `!` rules that AW cannot use, it drops each later `!` rule in one step. */
const MAX_DROPPED = 20;

const FIXED: IgnoreEntry[] = [
  // Each computer must have the same rules, so the 2 files always sync.
  { include: true, segments: [".gitignore"], match: "self" },
  { include: true, segments: [".awignore"], match: "self" },
  { include: false, segments: ["**", ".git"], match: "self" },
  { include: false, segments: ["**", "*.aw-tmp"], match: "self", disposable: true },
];

const EXCLUDED_FOLDER = "a folder of its path is ignored, so git does not use this rule";
const NOT_EXACT = "AW cannot apply this rule exactly as git does, so the files stay out";
const TOO_MANY = "the ignore files have too many rules, so AW does not use this rule";
const WIDER = "AW keeps out more files than git for this rule";

// ---- Reading ----------------------------------------------------------------------------------

/** A character class that the engine reads: one list or one range, with an optional `!`. */
function classText(body: string): string | null {
  const negated = /^[!^]/.test(body);
  const inner = negated ? body.slice(1) : body;
  if (inner === "" || /[\\[\]{},]/.test(inner)) return null;
  const range = /^[^-]-[^-]$/.test(inner);
  if (!range && inner.includes("-")) return null;
  return `[${negated ? "!" : ""}${inner}]`;
}

/**
 * A segment in the common form of git and the engine. `exact` is false when a class is replaced by
 * `?`, which matches more names.
 */
function segmentText(raw: string): { text: string; exact: boolean } {
  let text = "";
  let exact = true;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (ch === "\\" && i + 1 < raw.length) {
      i += 1;
      text += /[\\*?[\]{},]/.test(raw[i]!) ? `\\${raw[i]!}` : raw[i]!;
    } else if (ch === "[") {
      // `]` as the first character of a class is a normal character.
      const start = /^\[[!^]?\]/.exec(raw.slice(i))?.[0].length ?? 1;
      const end = raw.indexOf("]", i + start);
      if (end < 0) {
        text += "\\[";
        continue;
      }
      const cls = classText(raw.slice(i + 1, end));
      if (cls === null) exact = false;
      text += cls ?? "?";
      i = end;
    } else if (ch === "*") {
      if (!text.endsWith("*") || text.endsWith("\\*")) text += "*";
    } else text += /[{},\]]/.test(ch) ? `\\${ch}` : ch;
  }
  return { text: text.toLowerCase(), exact };
}

function readRules(
  file: IgnoreSource,
  content: string,
  warnings: IgnoreWarning[],
): { rules: Rule[]; ignored: number } {
  const rules: Rule[] = [];
  let ignored = 0;
  for (const [index, original] of content
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .entries()) {
    // Spaces at the end do not count, except after a backslash.
    let text = original;
    while (/[ \t]$/.test(text) && !/\\[ \t]$/.test(text)) text = text.slice(0, -1);
    if (text === "" || text.startsWith("#")) continue;
    const include = text.startsWith("!");
    let body = include ? text.slice(1) : text;
    const folderOnly = body.endsWith("/");
    if (folderOnly) body = body.slice(0, -1);
    const anchored = body.includes("/");
    body = body.replace(/^\//, "");
    if (body === "") continue;
    const parts = body.split("/");
    if (parts.some((p) => p === "")) continue;
    const read = parts.map((p) => (p === "**" ? { text: "**", exact: true } : segmentText(p)));
    const segments = read.map((r) => r.text);
    const all = (anchored ? segments : ["**", ...segments]).filter(
      (s, i, list) => !(s === "**" && list[i - 1] === "**"),
    );
    const rule: Rule = {
      include,
      segments: all.length === 1 && all[0] === "**" ? ["**", "*"] : all,
      folderOnly,
      source: file,
      line: index + 1,
      text: original,
    };
    if (read.some((r) => !r.exact)) {
      warnings.push({
        file,
        line: rule.line,
        rule: original,
        reason: include ? NOT_EXACT : "AW reads the character class as any one character",
      });
      if (include) {
        ignored += 1;
        continue;
      }
    }
    rules.push(rule);
  }
  return { rules, ignored };
}

// ---- Segments ---------------------------------------------------------------------------------

const isLiteral = (segment: string) => segment !== "**" && !/(^|[^\\])(\\\\)*[*?[]/.test(segment);
const plain = (segment: string) => segment.replace(/\\(.)/g, "$1");

const segmentCache = new Map<string, RegExp>();
/** The source of the regular expression of one segment (never `**`). */
function segmentSource(segment: string): string {
  let out = "";
  for (let i = 0; i < segment.length; i += 1) {
    const ch = segment[i]!;
    if (ch === "\\") {
      i += 1;
      out += segment[i]!.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");
    } else if (ch === "*") out += "[^/]*";
    else if (ch === "?") out += "[^/]";
    else if (ch === "[") {
      const end = segment.indexOf("]", i);
      const body = segment.slice(i + 1, end);
      const negated = body.startsWith("!");
      const inner = (negated ? body.slice(1) : body).replace(/[\\^\]]/g, "\\$&");
      out += negated ? `[^/${inner}]` : `[${inner}]`;
      i = end;
    } else out += ch.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");
  }
  return out;
}

function segmentMatches(pattern: string, name: string): boolean {
  let regex = segmentCache.get(pattern);
  if (!regex) {
    regex = new RegExp(`^${segmentSource(pattern)}$`, "s");
    segmentCache.set(pattern, regex);
  }
  return regex.test(name);
}

/** False only when no name can match both segments. */
function compatible(a: string, b: string): boolean {
  if (isLiteral(a)) return isLiteral(b) ? a === b : segmentMatches(b, plain(a));
  if (isLiteral(b)) return segmentMatches(a, plain(b));
  // 2 patterns: compare the fixed text at the start and at the end.
  const fixed = (s: string) => ({
    start: /^[^*?[\\]*/.exec(s)![0],
    end: /[^*?\]\\]*$/.exec(s)![0],
  });
  const x = fixed(a);
  const y = fixed(b);
  return (
    (x.start.startsWith(y.start) || y.start.startsWith(x.start)) &&
    (x.end.endsWith(y.end) || y.end.endsWith(x.end))
  );
}

/** A segment that matches the names of both, or null when it is not known. */
function intersect(a: string, b: string): string | null {
  if (a === b || b === "*") return a;
  if (a === "*") return b;
  if (isLiteral(a)) return a;
  if (isLiteral(b)) return b;
  return null;
}

/** True when `segments` is `**` and one name: a rule for each depth. */
const anyDepth = (segments: string[]) => segments.length === 2 && segments[0] === "**";
/** `docs/**` as a rule for the paths directly in `docs`. */
const topLevel = (segments: string[]) =>
  segments.at(-1) === "**" ? [...segments.slice(0, -1), "*"] : segments;

/** True when a path can match both rules. */
function overlaps(a: string[], b: string[]): boolean {
  if (anyDepth(a)) return compatible(a[1]!, topLevel(b).at(-1)!);
  if (anyDepth(b)) return compatible(topLevel(a).at(-1)!, b[1]!);
  if (a.includes("**") || b.includes("**")) return true;
  return a.length === b.length && a.every((s, i) => compatible(s, b[i]!));
}

const sameSegments = (a: string[], b: string[]) =>
  a.length === b.length && a.every((s, i) => s === b[i]);

/** True when `outer` matches each path that `inner` matches. */
function covers(outer: string[], inner: string[]): boolean {
  if (sameSegments(outer, inner)) return true;
  const last = topLevel(inner).at(-1)!;
  if (anyDepth(outer)) {
    return (
      outer[1] === "*" || outer[1] === last || (isLiteral(last) && compatible(outer[1]!, last))
    );
  }
  if (outer.includes("**") || inner.includes("**") || outer.length !== inner.length) return false;
  return outer.every(
    (s, i) => s === "*" || s === inner[i] || (isLiteral(inner[i]!) && compatible(s, inner[i]!)),
  );
}

// ---- Translation ------------------------------------------------------------------------------

const entryOf = (rule: Rule): IgnoreEntry =>
  rule.segments.at(-1) === "**"
    ? { include: rule.include, segments: rule.segments.slice(0, -1), match: "contents" }
    : {
        include: rule.include,
        segments: rule.segments,
        match: rule.folderOnly ? "contents" : "self",
        ...(rule.folderOnly ? { folder: true } : {}),
        ...(rule.disposable ? { disposable: true } : {}),
      };

/** git: the last rule that matches the literal path wins, from the top folder down. */
function gitExcludesFolder(rules: Rule[], path: string[]): boolean {
  for (let depth = 1; depth <= path.length; depth += 1) {
    const at = path.slice(0, depth).join("/");
    const last = rules.filter((r) => directRegex(r.segments).test(at)).at(-1);
    if (last && !last.include) return true;
  }
  return false;
}

/** The source of the path expression of the segments, with no start and no end. */
function pathSource(segments: string[]): string {
  return segments
    .map((s, i) => {
      if (s !== "**") return segmentSource(s) + (i < segments.length - 1 ? "/" : "");
      return i === segments.length - 1 ? ".+" : "(?:.*/)?";
    })
    .join("");
}
const directRegex = (segments: string[]) => new RegExp(`^${pathSource(segments)}$`, "s");

/**
 * The entry only for the paths in the folders that `folder` matches. Null when an include line has
 * no exact form.
 */
function within(entry: IgnoreEntry, folder: string[]): IgnoreEntry[] | null {
  // `docs/**` is each path at any depth in `docs`.
  const deep = entry.match === "contents" && entry.folder !== true;
  const segments = deep ? [...entry.segments, "**", "*"] : entry.segments;
  const out: string[][] = [];
  const { reason } = entry;
  const tail = reason === undefined ? 0 : segments.length - reason;
  let exact = true;
  const join = (a: string, b: string): string => {
    const both = intersect(a, b);
    if (both === null) exact = false;
    return both ?? a;
  };
  if (anyDepth(folder)) {
    const name = folder[1]!;
    for (const [i, segment] of segments.entries()) {
      if (segment === "**") out.push([...segments.slice(0, i + 1), name, ...segments.slice(i)]);
      else if (i < segments.length - 1 && i + 1 !== reason && compatible(segment, name)) {
        out.push([...segments.slice(0, i), join(segment, name), ...segments.slice(i + 1)]);
      }
    }
  } else {
    const walk = (at: number, level: number, path: string[]): void => {
      if (at === segments.length) return;
      if (level === folder.length) {
        // The rule includes the folder that was the reason for this line.
        if (at === reason) return;
        out.push([...path, ...segments.slice(at)]);
        return;
      }
      const segment = segments[at]!;
      if (segment === "**") {
        walk(at + 1, level, path);
        walk(at, level + 1, [...path, folder[level]!]);
      } else if (compatible(segment, folder[level]!)) {
        walk(at + 1, level + 1, [...path, join(segment, folder[level]!)]);
      }
    };
    walk(0, 0, []);
  }
  if (!exact && entry.include) return null;
  return out.map((list) => ({
    ...entry,
    segments: list,
    match: deep ? "self" : entry.match,
    ...(reason === undefined ? {} : { reason: list.length - tail }),
  }));
}

interface IncludeLines {
  entries: IgnoreEntry[];
  /** AW keeps out more files than git for this rule. */
  wider: boolean;
}

/** The lines of one `!` rule before the lines of the earlier rules, or the reason to drop it. */
function includeEntries(
  rules: Rule[],
  index: number,
  before: IgnoreEntry[],
): IncludeLines | string {
  const rule = rules[index]!;
  const own = entryOf(rule);
  const target = own.segments;
  const guards: IgnoreEntry[] = [];
  let wider = false;
  if (target.slice(1).includes("**")) return NOT_EXACT;
  const parents = own.match === "contents" && !rule.folderOnly ? target : target.slice(0, -1);
  if (anyDepth(target)) {
    const name = target[1]!;
    /** The exclude rules that can ignore a folder that this rule names. */
    const same: string[][] = [];
    for (let e = 0; e < index; e += 1) {
      const other = rules[e]!;
      if (other.include) continue;
      const folder = topLevel(other.segments);
      const later = rules.slice(e + 1, index + 1).filter((r) => r.include);
      if (later.some((r) => covers(r.segments, folder))) continue;
      if (later.slice(0, -1).some((r) => overlaps(r.segments, other.segments))) return NOT_EXACT;
      if (overlaps(folder, target)) {
        same.push(folder);
        if (anyDepth(folder) && other.folderOnly) wider = true;
      } else guards.push({ include: false, segments: folder, match: "contents", folder: true });
    }
    for (const folder of same) {
      const top = intersect(folder.at(-1)!, name);
      if (folder[0] !== "**" && top !== null) {
        if (same.length > 1) wider = true;
        else {
          // `/*` and `!src`: the folder `/src` first, so a `src` in it is not lost.
          const first = [...folder.slice(0, -1), top];
          for (const entry of before) {
            const part = within(entry, first);
            if (part === null) return NOT_EXACT;
            guards.push(...part);
          }
          guards.push({ ...own, segments: first });
        }
      }
      guards.push(
        { include: false, segments: [...folder, name], match: "self", reason: folder.length },
        { include: false, segments: [...folder, "**", name], match: "self", reason: folder.length },
      );
    }
  } else if (parents.every(isLiteral)) {
    if (parents.length > 0 && gitExcludesFolder(rules, parents.map(plain))) return EXCLUDED_FOLDER;
  } else {
    // A pattern in the folders of the path: exact only when no earlier rule ignores such a folder.
    const risky = rules
      .slice(0, index)
      .some(
        (r) =>
          !r.include &&
          (parents.includes("**") ||
            r.segments.includes("**") ||
            parents.some((_p, i) => overlaps(r.segments, parents.slice(0, i + 1)))) &&
          !(
            anyDepth(r.segments) &&
            parents.every((p) => p !== "**" && !compatible(r.segments[1]!, p))
          ),
      );
    if (risky) return NOT_EXACT;
  }
  const inside: IgnoreEntry[] = [];
  const lastName = target.at(-1)!;
  const broad = rules
    .slice(0, index)
    .some((r) => !r.include && anyDepth(r.segments) && r.segments[1] === "*" && !r.folderOnly);
  if (rule.segments.at(-1) !== "**") {
    if (broad && anyDepth(target) && !rule.folderOnly && !isLiteral(lastName)) {
      // `*` then `!*.md`: nothing in a folder with such a name comes back. One line, not a copy of
      // each earlier line, so a long list of file types stays short.
      inside.push({ include: false, segments: target, match: "contents" });
    } else {
      for (const entry of before) {
        const part = within(entry, target);
        if (part === null) return NOT_EXACT;
        inside.push(...part);
      }
    }
  }
  if (rule.folderOnly && anyDepth(target)) {
    // `build` and `!*/`: the engine has no line for "the file `build`, but not the folder".
    wider ||= rules
      .slice(0, index)
      .some(
        (r) =>
          !r.include &&
          !r.folderOnly &&
          !(anyDepth(r.segments) && r.segments[1] === "*") &&
          r.segments.length > 1 &&
          overlaps(r.segments, target),
      );
  }
  return { entries: [...guards, ...inside, own], wider };
}

const keyOf = (e: IgnoreEntry) => `${e.segments.join("/")}\n${e.match}\n${e.reason ?? ""}`;

/** The lines in the opposite order, so a new first line is cheap. An equal older line goes away. */
class Lines {
  readonly #last = new Map<string, IgnoreEntry>();

  get size(): number {
    return this.#last.size;
  }

  addFirst(entries: IgnoreEntry[]): void {
    for (const entry of [...entries].reverse()) {
      const key = keyOf(entry);
      this.#last.delete(key);
      this.#last.set(key, entry);
    }
  }

  list(): IgnoreEntry[] {
    return [...this.#last.values()].reverse();
  }
}

/** A rule has no effect in git when a later rule matches each of its paths. */
function effective(rules: Rule[]): Rule[] {
  return rules.filter(
    (rule, i) =>
      !rules.some(
        (later, at) =>
          at > i && (!later.folderOnly || rule.folderOnly) && covers(later.segments, rule.segments),
      ),
  );
}

const warningOf = (rule: Rule, reason: string): IgnoreWarning => ({
  file: rule.source!,
  line: rule.line,
  rule: rule.text,
  reason,
});

function compile(input: Rule[], warnings: IgnoreWarning[]): IgnoreEntry[] {
  let rules = effective(input);
  // A dropped rule can change the lines of the others: start again without it.
  for (let dropped = 0; ; dropped += 1) {
    const entries = new Lines();
    let again = false;
    const wider: IgnoreWarning[] = [];
    for (const [index, rule] of rules.entries()) {
      if (!rule.include) {
        entries.addFirst([entryOf(rule)]);
        continue;
      }
      const late = (r: Rule, i: number) => i >= index && r.include;
      const lines = includeEntries(rules, index, entries.list());
      if (typeof lines === "string" && dropped < MAX_DROPPED) {
        warnings.push(warningOf(rule, lines));
        rules = effective(rules.filter((_r, i) => i !== index));
        again = true;
        break;
      }
      if (typeof lines === "string" || lines.entries.length + entries.size > MAX_ENTRIES) {
        // The size or the time grows with each `!` rule: drop this one and each later one.
        warnings.push(...rules.filter(late).map((r) => warningOf(r, TOO_MANY)));
        rules = effective(rules.filter((r, i) => !late(r, i)));
        again = true;
        break;
      }
      if (lines.wider) wider.push(warningOf(rule, WIDER));
      entries.addFirst(lines.entries);
    }
    if (!again) {
      warnings.push(...wider);
      return entries.list();
    }
  }
}

/**
 * The lines and the warnings of the 2 ignore files of a folder. A missing file is null. It throws
 * for too many rules: without a rule, a file that the person wants to keep here could sync.
 */
export function compileIgnores(input: {
  gitignore: string | null;
  awignore: string | null;
  /** Only the rules of the files, with no default rule (for the comparison with git). */
  plain?: boolean;
}): CompiledIgnores {
  const warnings: IgnoreWarning[] = [];
  const defaults = (patterns: string[], disposable = false): Rule[] =>
    patterns.map((p) => ({
      include: false,
      segments: ["**", p.toLowerCase()],
      folderOnly: false,
      source: null,
      line: 0,
      text: p,
      disposable,
    }));
  const git = readRules(".gitignore", input.gitignore ?? "", warnings);
  const aw = readRules(".awignore", input.awignore ?? "", warnings);
  if (git.rules.length + aw.rules.length > MAX_RULES) {
    throw new Error(
      `.gitignore and .awignore have more than ${MAX_RULES} rules: make them shorter`,
    );
  }
  const rules = [
    ...git.rules,
    ...(input.plain ? [] : [...defaults(DEFAULT_PATTERNS), ...defaults(DISPOSABLE, true)]),
    ...aw.rules,
  ];
  const entries = compile(rules, warnings);
  warnings.sort((a, b) => (a.file === b.file ? a.line - b.line : a.file < b.file ? 1 : -1));
  return { entries: input.plain ? entries : [...FIXED, ...entries], warnings };
}

// ---- The person -------------------------------------------------------------------------------

/** The rule that ignores one folder at the top, or null for a name that no rule can have. */
export function folderRule(name: string): string | null {
  if (/[\r\n]/.test(name)) return null;
  return `/${name.replace(/[\\*?[]/g, "\\$&")}/`;
}

// ---- Output -----------------------------------------------------------------------------------

/** The first line of an ignore list that AW wrote. */
export const IGNORE_HEADER = "// Written by Agent Workspace. Change .awignore instead.";

/** The lines for the ignore file of the sync engine. */
export function engineLines(entries: IgnoreEntry[]): string[] {
  const lines: string[] = [IGNORE_HEADER];
  const add = (entry: IgnoreEntry, segments: string[]) => {
    const middle = segments.indexOf("**", 1);
    if (middle > 0) {
      // The engine needs one folder or more for `**` in the middle: also the line with no folder.
      add(entry, [...segments.slice(0, middle), ...segments.slice(middle + 1)]);
    }
    const path = segments[0] === "**" ? segments.slice(1).join("/") : `/${segments.join("/")}`;
    // The engine does not open an ignored top folder for `!/docs/**`, but it does for `!/docs/*`.
    // The 2 lines match the same paths.
    const end = entry.match === "self" ? "" : entry.include ? "/*" : "/**";
    lines.push(`${entry.include ? "!" : ""}(?i)${entry.disposable ? "(?d)" : ""}${path}${end}`);
  };
  for (const entry of entries) add(entry, entry.segments);
  return [...new Set(lines)];
}

const PROBE = "\0\0\0";

export interface IgnoreMatcher {
  /** True when the engine does not sync the path (relative, with `/`). */
  ignores(path: string): boolean;
  /** True when no path in this folder can sync, so a walk does not open it. */
  skipsFolder(path: string): boolean;
}

/** The same decision as the engine, for the preview, the search and the copies. */
export function ignoreMatcher(entries: IgnoreEntry[]): IgnoreMatcher {
  const compiled = entries.map((entry) => ({
    entry,
    regex: new RegExp(
      `^${pathSource(entry.segments)}${entry.match === "contents" ? "/.+" : "(?:/.*)?"}$`,
      "s",
    ),
  }));
  const first = (path: string) => compiled.findIndex((c) => c.regex.test(path));
  return {
    ignores(path) {
      const at = first(path.toLowerCase());
      return at >= 0 && !compiled[at]!.entry.include;
    },
    skipsFolder(path) {
      const folder = path.toLowerCase();
      const at = first(`${folder}/${PROBE}`);
      if (at < 0 || compiled[at]!.entry.include) return false;
      const parts = folder.split("/");
      return !compiled.slice(0, at).some(({ entry }) => {
        if (!entry.include) return false;
        const { segments } = entry;
        if (segments.includes("**")) return true;
        return (
          segments.length > parts.length && parts.every((p, i) => segmentMatches(segments[i]!, p))
        );
      });
    },
  };
}
