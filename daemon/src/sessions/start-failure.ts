// The rule "a failed start waits for a newer person start" (openspec agent-session-link, spec
// agent-sessions "Start again after a person assignment"). A `start_failed` comment names the
// person start that failed (`start`, the event id), so a comment that AW writes after a newer
// start merged does not block that newer start. A comment of an older awd has no `start`: it
// counts for each person start that sorts before it.
import { compareOrder, type EventRow } from "@aw/core";

function data(row: EventRow): Record<string, unknown> {
  return (row.event as { data?: Record<string, unknown> }).data ?? {};
}

/** True when a `start_failed` comment of `device` belongs to the person start `start`. */
export function startFailedFor(
  rows: readonly EventRow[],
  start: EventRow,
  device: string,
): boolean {
  return rows.some((r) => {
    if (r.type !== "comment.added" || r.dev !== device) return false;
    const comment = data(r);
    if (comment.kind !== "start_failed") return false;
    if (typeof comment.start === "string") return comment.start === start.id;
    return compareOrder(r, start) > 0;
  });
}
