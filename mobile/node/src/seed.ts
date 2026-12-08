// The synthetic seed workspace of the spike (openspec spike-capacitor-mobile): made at the first
// start through the awd service functions, never from a real workspace. Names come from the
// synthetic examples of AGENTS.md (ubuntu-01, demo-api, example.com).
import type { Daemon, Logger } from "@aw/daemon";
import { newId } from "@aw/schema";

const AGENT = "claude@ubuntu-01";

const PROPOSAL = `# Add rate limits to the public API

## Goal
Stop one client from using all the capacity of \`demo-api\`.

## Plan
1. Add a token bucket per API key in \`src/limits.ts\`.
2. Return \`429 Too Many Requests\` with a \`Retry-After\` header.
3. Add the limit of each plan to \`config/plans.yaml\`.

| Plan | Requests per minute |
|---|---|
| Free | 60 |
| Team | 600 |
| Enterprise | 6000 |

## Tests
- A unit test for the bucket refill.
- An e2e test that sends 61 requests and gets one \`429\`.

> The limits apply only to \`/v1/public/*\`. The admin API has no limit.
`;

const TASKS = [
  {
    title: "Add rate limits to the public API",
    first_message: "Clients of example.com send too many requests. Add a limit per API key.",
    proposal: true,
  },
  {
    title: "Fix the flaky login e2e test",
    first_message: "The login e2e test fails 1 of 10 runs on ubuntu-01.",
    question: "The test waits 2 s for the redirect. Do I raise the wait, or wait for the URL?",
  },
  {
    title: "Write the release notes for 2.4",
    first_message: "Collect the merged pull requests since 2.3 and write the notes.",
  },
  {
    title: "Update the Node version in CI to 24",
    first_message: "CI uses Node 22. Move each job to Node 24.",
  },
] as const;

/** Makes the seed when this device has no workspace. Returns false when a workspace exists. */
export async function seedWorkspace(daemon: Daemon, log: Logger, parent: string): Promise<boolean> {
  if (daemon.config.workspaces.length > 0) return false;
  const { workspace } = await daemon.initWorkspace({ parent, name: "Personal", key_prefix: "AW" });
  const service = daemon.workspace(workspace.id);
  await service.addProject({ slug: "demo-api", name: "Demo API" });
  for (const spec of TASKS) {
    const { task } = await service.createTask({
      project: "demo-api",
      title: spec.title,
      first_message: spec.first_message,
    });
    const events: unknown[] = [];
    if ("proposal" in spec) {
      await service.writeTaskFile(`tasks/${task.id}/proposal/v1.md`, PROPOSAL);
      events.push(
        service.newTaskEvent(
          task.id,
          "proposal.proposed",
          { version: 1, file: "proposal/v1.md" },
          AGENT,
        ),
        service.newTaskEvent(
          task.id,
          "gate.opened",
          {
            gate: newId(daemon.clock),
            kind: "approve_proposal",
            version: 1,
            title: "Approve proposal v1",
            text: PROPOSAL,
            options: ["Approve"],
            request_id: null,
            file: "proposal/v1.md",
            decisions: [],
            questions: [],
          },
          AGENT,
        ),
      );
    }
    if ("question" in spec) {
      events.push(
        service.newTaskEvent(
          task.id,
          "gate.opened",
          {
            gate: newId(daemon.clock),
            kind: "question",
            version: 1,
            title: "Wait for the redirect",
            text: spec.question,
            options: ["Raise the wait to 5 s", "Wait for the URL"],
            request_id: null,
            file: null,
            decisions: [],
            questions: [],
          },
          AGENT,
        ),
      );
    }
    if (events.length > 0) await service.appendTaskEvents(task.id, events);
  }
  log.info({ workspace: workspace.id, tasks: TASKS.length }, "The spike seed is ready");
  return true;
}
