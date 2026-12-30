// aw-hook as a process (openspec session-options): the AW guard answers Claude Code also when the
// spool of the session cannot be written (review finding of check soc-11).
import { execa } from "execa";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { tempDir } from "../testing.ts";

const HOOK = fileURLToPath(new URL("./aw-hook.ts", import.meta.url));

async function runHook(home: string, payload: unknown, event = "PreToolUse") {
  return execa(process.execPath, [HOOK, event], {
    input: JSON.stringify(payload),
    reject: false,
    env: { AW_HOME: home, HOME: home, AW_SESSION: "s1" },
    extendEnv: false,
  });
}

const wrapped = {
  session_id: "00000000-0000-4000-8000-000000000001",
  hook_event_name: "PreToolUse",
  tool_name: "Bash",
  tool_input: { command: 'sh -c "aw gate answer g3 yes"' },
  tool_use_id: "toolu_01",
};

describe("aw-hook PreToolUse", () => {
  it("denies a person command, also when the spool cannot be written", async () => {
    const home = await tempDir("aw-hook-");
    const spool = join(home, "sessions", "s1", "spool");
    await mkdir(spool, { recursive: true });
    const ok = await runHook(home, wrapped);
    expect(ok.stdout).toContain('"permissionDecision":"deny"');
    // A file in place of the spool folder: the write fails.
    const broken = await tempDir("aw-hook-");
    await mkdir(join(broken, "sessions", "s1"), { recursive: true });
    await writeFile(join(broken, "sessions", "s1", "spool"), "not a folder");
    const result = await runHook(broken, wrapped);
    expect(result.stdout).toContain('"permissionDecision":"deny"');
    expect(result.stdout).toContain("AW denied this tool call");
  });
});

// Openspec inbox-topic-agent: nobody watches an Inbox session, so nothing waits for an answer.
describe("aw-hook in an Inbox session", () => {
  async function inboxHome() {
    const home = await tempDir("aw-hook-");
    const dir = join(home, "sessions", "s1");
    await mkdir(join(dir, "spool"), { recursive: true });
    const launch = {
      mode: "new",
      binary: "/usr/bin/claude",
      args: [],
      message_file: join(dir, "first-input.md"),
      socket: join(home, "run", "awd.sock"),
      env: {},
      trust: false,
      state_file: join(home, ".claude.json"),
      backup_dir: join(home, "backups"),
      purpose: "inbox",
    };
    await writeFile(join(dir, "launch.json"), JSON.stringify(launch));
    return { home, spool: join(dir, "spool") };
  }

  it("refuses a question at once and opens no gate", async () => {
    const { home, spool } = await inboxHome();
    const result = await runHook(home, {
      ...wrapped,
      tool_name: "AskUserQuestion",
      tool_input: { questions: [{ question: "Which one?", options: [{ label: "A" }] }] },
    });
    expect(result.stdout).toContain(
      "An Inbox session has no gate. Write the question in the card.",
    );
    const [file] = await readdir(spool);
    const entry = JSON.parse(await readFile(join(spool, file!), "utf8")) as { gate: unknown };
    expect(entry.gate).toBeNull();
  });

  it("refuses a permission request with no awd call, and the turn goes on", async () => {
    const { home } = await inboxHome();
    const result = await runHook(
      home,
      { ...wrapped, tool_input: { command: "npm publish" } },
      "PermissionRequest",
    );
    const reply = JSON.parse(result.stdout) as {
      hookSpecificOutput: { decision: Record<string, unknown> };
    };
    expect(reply.hookSpecificOutput.decision).toMatchObject({ behavior: "deny" });
    expect(reply.hookSpecificOutput.decision.interrupt).not.toBe(true);
    expect(reply.hookSpecificOutput.decision.message).toContain("write the open point in the card");
  });

  it("keeps the AW guard", async () => {
    const { home } = await inboxHome();
    expect((await runHook(home, wrapped)).stdout).toContain("AW denied this tool call");
  });
});
