// The ignore rules of a linked folder (openspec knowledge-linked-folders). Real git is the
// reference: AW must keep out each file that git ignores.
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { compileIgnores, engineLines, folderRule, ignoreMatcher } from "./rules.ts";
import { generateRules, random, TREE } from "./testing/generate.ts";

const run = promisify(execFile);
let base: string;

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), "aw-ignore-"));
});
afterAll(() => rm(base, { recursive: true, force: true }));

let count = 0;
async function repository(files: string[]): Promise<string> {
  const root = join(base, `r${(count += 1)}`);
  await run("git", ["init", "-q", root]);
  for (const folder of new Set(files.map((f) => dirname(f)))) {
    await mkdir(join(root, folder), { recursive: true });
  }
  await Promise.all(files.map((f) => writeFile(join(root, f), "")));
  return root;
}

/** The files that git includes with these rules. */
async function gitIncludes(root: string, rules: string[]): Promise<Set<string>> {
  await writeFile(join(root, ".git", "info", "exclude"), `${rules.join("\n")}\n`);
  const args = ["-c", "core.quotepath=off", "-c", "core.excludesFile=/dev/null", "ls-files", "-o"];
  const { stdout } = await run("git", [...args, "--exclude-standard"], { cwd: root });
  return new Set(stdout.split("\n").filter(Boolean));
}

const plainRules = (rules: string[]) =>
  compileIgnores({ gitignore: rules.join("\n"), awignore: null, plain: true });

describe("the same result as git", () => {
  const FILES = [
    ...["README.md", "debug.log", "keep.log", "app.bin", "docs/plan.md", "docs/a.log"],
    ...["config/.env", "config/app.yaml", "secrets/n.md", "src/main.ts", "src/lib/src/x.ts"],
    ...[
      "build/out.js",
      "build/report.pdf",
      "lib/build",
      "docs/deep/er/b.md",
      "q{1}.txt",
      "[x].txt",
    ],
    ...["a b.txt", "#note.md", "!bang.md", "name ", "x/y/z.txt", "file1.txt", "filea.txt"],
  ];
  // Common rule sets. None of them may give a warning.
  const SETS: Record<string, string[]> = {
    "a file type and one file": ["*.log", "!keep.log"],
    "only some folders": ["/*", "!/src", "!/docs/"],
    "a key file in an included folder": [".env*", "/*", "!/config"],
    "only one file type": ["*", "!*/", "!*.md"],
    "one file type at the top": ["*", "!*.md"],
    "an ignored folder and a file type": ["secrets/", "*.log", "!*.md"],
    "a folder, not a file with its name": ["build/"],
    "a file and a folder with one name": ["build"],
    "one file of an ignored folder": ["build/*", "!build/report.pdf"],
    "a rule with a folder": ["docs/plan.md"],
    "folders at any depth": ["**/src", "docs/**/b.md"],
    "all paths of a folder": ["docs/**", "!docs/plan.md"],
    "special characters": ["q{1}.txt", "\\[x\\].txt", "a\\ b.txt", "\\#note.md", "\\!bang.md"],
    "a class": ["file[0-9].txt"],
    "comments and empty lines": ["# docs/", "", "  ", "*.bin   "],
    "a space at the end": ["name\\ "],
    "one character": ["file?.txt"],
    "one file type and one folder": ["*", "!*.md", "!/docs"],
    "a folder in a folder with its name": ["/*", "!src"],
  };
  let root: string;
  beforeAll(async () => {
    root = await repository(FILES);
  });

  for (const [name, rules] of Object.entries(SETS)) {
    it(name, async () => {
      const git = await gitIncludes(root, rules);
      const { entries, warnings } = plainRules(rules);
      const matcher = ignoreMatcher(entries);
      expect(FILES.filter((f) => !matcher.ignores(f)).sort()).toEqual([...git].sort());
      expect(warnings).toEqual([]);
    });
  }

  it("makes a rule that ignores exactly one folder", async () => {
    const names = ["docs", "a b", "end ", "#x", "!y", "[z]", "q{1}", "s*", "sun", "w?", "b\\c"];
    const root = await repository(names.flatMap((n) => [`${n}/f.md`, `in/${n}/f.md`]));
    for (const name of names) {
      const rule = folderRule(name)!;
      const git = await gitIncludes(root, [rule]);
      const { entries, warnings } = plainRules([rule]);
      expect(warnings).toEqual([]);
      const matcher = ignoreMatcher(entries);
      for (const n of names) {
        // git writes a path with a backslash in quotes.
        if (!n.includes("\\")) expect(git.has(`${n}/f.md`), `git ${rule} ${n}`).toBe(n !== name);
        expect(matcher.ignores(`${n}/f.md`), `${rule} ${n}`).toBe(n === name);
        expect(matcher.ignores(`in/${n}/f.md`), `${rule} in/${n}`).toBe(false);
      }
    }
    expect(folderRule("a\nb")).toBeNull();
  });

  it("keeps out each file that git ignores, for generated rules", async () => {
    // 4 repositories at the same time: most of the time is the start of git.
    const lanes = [11, 22, 33, 44];
    const totals = await Promise.all(
      lanes.map(async (seed) => {
        const next = random(seed);
        const lane = await repository(TREE);
        let used = 0;
        for (let i = 0; i < 120; i += 1) {
          const rules = generateRules(next);
          const git = await gitIncludes(lane, rules);
          const { entries, warnings } = plainRules(rules);
          const matcher = ignoreMatcher(entries);
          const leaks = TREE.filter((f) => !git.has(f) && !matcher.ignores(f));
          expect(leaks, `git ignores these files: ${JSON.stringify(rules)}`).toEqual([]);
          for (const file of TREE) {
            if (file.includes("/") && !matcher.ignores(file))
              expect(matcher.skipsFolder(dirname(file))).toBe(false);
          }
          if (warnings.length > 0) continue;
          used += 1;
          // Known limit: a folder in a folder with the same name can stay out.
          const nested = (f: string) => new Set(f.split("/")).size < f.split("/").length;
          const lost = TREE.filter((f) => git.has(f) && matcher.ignores(f) && !nested(f));
          expect(lost, `git includes these files: ${JSON.stringify(rules)}`).toEqual([]);
        }
        return used;
      }),
    );
    // Most rule sets give no warning, so the test compares both directions.
    expect(totals.reduce((a, b) => a + b, 0)).toBeGreaterThan(300);
  }, 60_000);
});

describe("the rules of a linked folder", () => {
  const ignored = (path: string, gitignore: string | null, awignore: string | null) =>
    ignoreMatcher(compileIgnores({ gitignore, awignore }).entries).ignores(path);

  it("keeps out key files, node_modules and .git with no ignore file", () => {
    for (const path of [
      ".env",
      "app/.env.local",
      "certs/a.pem",
      "x/node_modules/y.js",
      ".git/config",
    ])
      expect(ignored(path, null, null), path).toBe(true);
    for (const path of ["README.md", ".gitignore", "docs/environment.md", "keys/readme.md"])
      expect(ignored(path, null, null), path).toBe(false);
  });

  it("refuses too many rules: a rule that is not used could let a file sync", () => {
    const rules = (count: number) => Array.from({ length: count }, (_, i) => `n${i}`).join("\n");
    expect(() => compileIgnores({ gitignore: rules(1000), awignore: rules(1000) })).not.toThrow();
    expect(() => compileIgnores({ gitignore: rules(1000), awignore: rules(1001) })).toThrow(
      "more than 2000 rules",
    );
  });

  it("drops each later ! rule after 20 that it cannot use, and the files stay out", () => {
    const pairs = Array.from({ length: 60 }, (_, i) => `*.t${i}\n!/a*/keep.t${i}`);
    const { entries, warnings } = compileIgnores({ gitignore: pairs.join("\n"), awignore: null });
    expect(warnings).toHaveLength(60);
    expect(warnings.filter((w) => w.reason.includes("too many rules"))).toHaveLength(40);
    const matcher = ignoreMatcher(entries);
    for (const i of [0, 30, 59]) expect(matcher.ignores(`ab/keep.t${i}`)).toBe(true);
  });

  it("includes a key file only with .awignore", () => {
    expect(ignored("slides.key", "!slides.key", null)).toBe(true);
    expect(ignored("slides.key", null, "!slides.key")).toBe(false);
    expect(ignored("other.key", null, "!slides.key")).toBe(true);
  });

  it("does not include a key file with its folder", () => {
    expect(ignored("config/.env", "/*\n!/config", null)).toBe(true);
    expect(ignored("config/.env", "/*", "!/config")).toBe(true);
    expect(ignored("config/app.yaml", "/*", "!/config")).toBe(false);
  });

  it("lets .awignore win over .gitignore", () => {
    expect(ignored("report.pdf", "*.pdf", "!report.pdf")).toBe(false);
    expect(ignored("notes.md", "!notes.md", "notes.md")).toBe(true);
  });

  it("never syncs .git, and always syncs the ignore files", () => {
    expect(ignored(".git/config", null, "!.git\n!.git/**")).toBe(true);
    expect(ignored("sub/.git/HEAD", null, "!sub/.git/")).toBe(true);
    expect(ignored(".awignore", ".*", ".awignore")).toBe(false);
  });

  it("does not count letter case", () => {
    expect(ignored("Cert.PEM", null, null)).toBe(true);
    expect(ignored("Docs/A.md", "docs/", null)).toBe(true);
  });

  it("names a rule that has no effect, and keeps the file out", () => {
    const { warnings } = compileIgnores({ gitignore: "build/\n", awignore: "\n!build/report.pdf" });
    expect(warnings).toEqual([
      {
        file: ".awignore",
        line: 2,
        rule: "!build/report.pdf",
        reason: "a folder of its path is ignored, so git does not use this rule",
      },
    ]);
    expect(ignored("build/report.pdf", "build/", "!build/report.pdf")).toBe(true);
  });

  it("names a rule that the engine cannot apply exactly", () => {
    const { warnings } = compileIgnores({ gitignore: "*\n!*.md\n!docs", awignore: null });
    expect(warnings.map((w) => [w.line, w.rule, w.reason])).toEqual([
      [3, "!docs", "AW cannot apply this rule exactly as git does, so the files stay out"],
    ]);
  });

  it("skips an ignored folder in a walk, also with an include rule for a file", () => {
    const { entries } = compileIgnores({ gitignore: null, awignore: "!slides.key" });
    expect(ignoreMatcher(entries).skipsFolder("node_modules")).toBe(true);
    expect(ignoreMatcher(entries).skipsFolder("docs")).toBe(false);
  });

  it("writes the lines of the engine, the first match wins", () => {
    const { entries } = compileIgnores({
      gitignore: "*.log\n!keep.log\nbuild/\n/root.txt",
      awignore: null,
      plain: true,
    });
    const lines = engineLines(entries);
    expect(lines[0]).toMatch(/^\/\/ Written by Agent Workspace/);
    expect(lines).toContain("(?i)build/**");
    expect(lines).toContain("(?i)/root.txt");
    expect(lines.indexOf("!(?i)keep.log")).toBeLessThan(lines.indexOf("(?i)*.log"));
  });

  it("stays fast and keeps files out with very many rules", () => {
    const names = Array.from({ length: 400 }, (_v, i) => `n${i}`);
    const gitignore = names.flatMap((n) => [n, `!${n}x`]).join("\n");
    const started = performance.now();
    const { entries, warnings } = compileIgnores({ gitignore, awignore: null });
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(entries.length).toBeLessThan(6_000);
    expect(warnings.length).toBeGreaterThan(0);
  });
});
