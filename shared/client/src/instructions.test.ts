import { INSTRUCTIONS_LIMIT, instructionsPath } from "@aw/schema";
import { describe, expect, it } from "vitest";
import * as desktop from "./instructions.ts";

describe("project instructions for the desktop", () => {
  it("has the path and the limit of @aw/schema", () => {
    expect(desktop.INSTRUCTIONS_LIMIT).toBe(INSTRUCTIONS_LIMIT);
    expect(desktop.instructionsPath("billing-api")).toBe(instructionsPath("billing-api"));
  });
});
