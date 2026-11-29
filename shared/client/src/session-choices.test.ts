// The shared cases of the last session choices (contracts/fixtures/session-choices/cases.json,
// openspec agent-session-link). The phone runs the same cases in android/control.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { lastSessionChoices, type SessionChoicesInput } from "./session-choices.ts";
import type { SessionChoices } from "./types.ts";

const cases = (
  JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL("../../../contracts/fixtures/session-choices/cases.json", import.meta.url),
      ),
      "utf8",
    ),
  ) as { cases: { name: string; input: SessionChoicesInput; expected: SessionChoices }[] }
).cases;

describe("lastSessionChoices (contracts/fixtures/session-choices/cases.json)", () => {
  it("has cases", () => {
    expect(cases.length).toBeGreaterThan(10);
  });

  it.each(cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(lastSessionChoices(c.input)).toEqual(c.expected);
  });
});
