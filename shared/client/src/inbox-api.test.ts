// The desktop renderer reads inbox-api.ts (shared/app-ui/src/bridge/contract.ts), so it must not load
// @aw/schema or schemas.ts, which have Node code. Its copies of the rules must agree with them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cardTaskBody } from "./inbox-api.ts";
import { createTaskBody } from "./schemas.ts";

const card = { project: "billing-api", title: "Fix the login limit", first_message: "Fix it." };

describe("inbox-api", () => {
  it("imports no module with Node code", () => {
    const text = readFileSync(new URL("./inbox-api.ts", import.meta.url), "utf8");
    // A type import is erased at build time; a value import loads the module.
    expect(text).not.toMatch(/^import (?!type )[^;]*from "@aw\/schema"/m);
    expect(text).not.toMatch(/^import (?!type )[^;]*from "\.\/schemas\.ts"/m);
  });

  it.each([
    [
      "an agent and options",
      {
        assignee: "claude@macbook-pro",
        session_options: {
          agent_options: { model: "sonnet", agent_teams: true },
          permission_mode: "skip",
        },
      },
    ],
    ["a bad agent", { assignee: "Claude" }],
    ["a relative folder", { session_options: { work_in: "folder", folder: "work/api" } }],
    ["a bad option key", { session_options: { agent_options: { "Bad Key": true } } }],
    ["an unknown mode", { session_options: { permission_mode: "all" } }],
  ])("checks %s as the task route does", (_name, extra) => {
    const fromCard = cardTaskBody.safeParse({ ...card, ...extra }).success;
    const fromTask = createTaskBody.safeParse({ ...card, ...extra }).success;
    expect(fromCard).toBe(fromTask);
  });
});
