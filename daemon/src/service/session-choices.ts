// The last session choices of a project (openspec agent-session-link, design decision 7): the
// route `getSessionChoices` runs the pure rule of @aw/client on the person events of the project,
// the project devices and the agents and hosts of their health.
import type { SessionChoices } from "@aw/client";
import { lastSessionChoices, type SessionChoiceEvent } from "@aw/client/session-choices";
import type { EventRow } from "@aw/core";
import type { HealthDocument } from "@aw/schema";
import { notFound } from "./errors.ts";
import type { WorkspaceService } from "./workspace.ts";

/** The health of a device, or null when it has none. */
export function deviceHealth(ws: WorkspaceService, device: string): HealthDocument | null {
  const doc = ws.lastValidDocument(`tasks/devices/${device}/health.yaml`);
  return doc?.kind === "health" ? (doc.value as HealthDocument) : null;
}

export function sessionChoices(ws: WorkspaceService, slug: string): SessionChoices {
  const project = ws.view.projects.find((p) => p.slug === slug);
  if (!project) throw notFound(`Project ${slug}`);
  const views = new Map(ws.view.devices.map((d) => [d.slug, d]));
  // A phone or a revoked device runs no agent.
  const devices = project.devices.filter((slug) => {
    const view = views.get(slug);
    return view?.role !== "mobile" && view?.revoked !== true;
  });
  const health: Record<string, { agents: string[]; hosts: string[] }> = {};
  for (const device of devices) {
    const doc = deviceHealth(ws, device);
    // A health of an older awd has no agents: the agents of the device are not known.
    if (!doc?.agents) continue;
    health[device] = {
      agents: doc.agents.map((a) => a.name),
      hosts: (doc.hosts ?? []).map((h) => h.name),
    };
  }
  const tasks = new Set(project.tasks);
  const events = ws.index
    .find<EventRow>("events", { type: { $in: ["task.created", "task.assigned"] } })
    .filter((row) => row.task !== null && tasks.has(row.task))
    .map((row) => row.event as SessionChoiceEvent);
  return lastSessionChoices({
    project: { slug, devices },
    devices: health,
    test_servers: project.test_servers,
    credentials: ws.view.credentials.map((c) => c.name),
    events,
  });
}
