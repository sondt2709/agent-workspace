// The rule "a failed start waits for a newer person start", with the event order of a race that the
// e2e test "stops the session when a person gives the task to another agent" showed under load.
import type { EventRow } from "@aw/core";
import { describe, expect, it } from "vitest";
import { startFailedFor } from "./start-failure.ts";

function row(
  id: string,
  hlc: string,
  dev: string,
  type: string,
  data: Record<string, unknown>,
): EventRow {
  return {
    id,
    hlc,
    dev,
    type,
    applied: true,
    event: { id, hlc, dev, type, data },
  } as unknown as EventRow;
}

const codex = row("e1", "2026-11-29T10:00:01.000Z#0000", "ubuntu-01", "task.assigned", {
  assignee: "codex@macbook-pro",
});
// A newer person start that merged after AW began the codex start: its HLC is before the comment.
const claude = row("e2", "2026-11-29T10:00:02.000Z#0000", "ubuntu-01", "task.assigned", {
  assignee: "claude@macbook-pro",
});

describe("startFailedFor", () => {
  it("does not block a newer start with the comment of an older start that AW wrote later", () => {
    const comment = row("e3", "2026-11-29T10:00:03.000Z#0000", "macbook-pro", "comment.added", {
      text: "The session did not start on macbook-pro: no agent plugin codex.",
      kind: "start_failed",
      start: "e1",
    });
    const rows = [codex, claude, comment];
    expect(startFailedFor(rows, claude, "macbook-pro")).toBe(false);
    expect(startFailedFor(rows, codex, "macbook-pro")).toBe(true);
  });

  it("reads a comment of an older awd with no start by the event order", () => {
    const comment = row("e3", "2026-11-29T10:00:03.000Z#0000", "macbook-pro", "comment.added", {
      text: "The session did not start on macbook-pro: fake tmux failure.",
      kind: "start_failed",
    });
    expect(startFailedFor([codex, claude, comment], claude, "macbook-pro")).toBe(true);
    const before = row("e0", "2026-11-29T10:00:00.000Z#0000", "macbook-pro", "comment.added", {
      text: "The session did not start on macbook-pro: fake tmux failure.",
      kind: "start_failed",
    });
    expect(startFailedFor([before, codex, claude], claude, "macbook-pro")).toBe(false);
  });

  it("counts only the comments of this device", () => {
    const comment = row("e3", "2026-11-29T10:00:03.000Z#0000", "ubuntu-01", "comment.added", {
      text: "The session did not start on ubuntu-01: no checkout.",
      kind: "start_failed",
      start: "e2",
    });
    expect(startFailedFor([codex, claude, comment], claude, "macbook-pro")).toBe(false);
  });
});
