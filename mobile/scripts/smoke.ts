// Smoke test of the phone host on a computer: starts awd in the mobile role in a temp folder with a
// fake channel, then runs the calls of the spike scope through `@aw/app-ui/calls`.
// Run: node scripts/smoke.ts
import type { CallMethod, CallResult, CallValue } from "@aw/app-ui/channels";
import { EventEmitter } from "node:events";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startHost, type Transport } from "../node/src/host.ts";
import { CALL, DIAG, DIAG_RESULT, READY, RESULT } from "../node/src/protocol.ts";
import { loadHostSettings } from "../node/src/settings.ts";

const dir = await mkdtemp(join(tmpdir(), "aw-spike-"));
const toNode = new EventEmitter();
const toWeb = new EventEmitter();
const transport: Transport = {
  on: (event, listener) => toNode.on(event, listener),
  send: (event, ...args) => toWeb.emit(event, ...args),
};
let next = 1;

function call<M extends CallMethod>(method: M, args: unknown): Promise<CallResult<CallValue<M>>> {
  const id = next++;
  return new Promise((resolve) => {
    const onResult = (m: { id: number; result: CallResult<CallValue<M>> }) => {
      if (m.id !== id) return;
      toWeb.off(RESULT, onResult);
      resolve(m.result);
    };
    toWeb.on(RESULT, onResult);
    toNode.emit(CALL, { id, method, args });
  });
}

function value<T>(result: CallResult<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

const ready = new Promise((resolve) => toWeb.once(READY, resolve));
const host = await startHost(loadHostSettings({ DATADIR: dir }), transport);
console.log("ready", await ready);
const ws = value(await call("workspaces", {}))[0]!;
console.log("workspace", ws.name, ws.id);
const tasks = value(await call("tasks", { ws: ws.id }));
console.log(
  "tasks",
  tasks.map((t) => `${t.key} ${t.title} gates=${t.gates.length}`),
);
const gates = value(await call("gates", { ws: ws.id, query: { state: "open" } }));
console.log(
  "open gates",
  gates.map((g) => `${g.kind} ${g.gate}`),
);
const proposal = gates.find((g) => g.kind === "approve_proposal")!;
const times: number[] = [];
for (let i = 0; i < 50; i++) {
  const start = performance.now();
  value(await call("task", { ws: ws.id, task: proposal.task.id }));
  times.push(performance.now() - start);
}
times.sort((a, b) => a - b);
console.log("task call ms p50", times[25]!.toFixed(1), "p95", times[47]!.toFixed(1));
const answer = await call("answerGate", {
  ws: ws.id,
  gate: proposal.gate,
  body: { answer: "Approve" },
});
console.log("answerGate", answer.ok, answer.ok ? "" : answer.error.code);
const logDir = join(ws.path, "tasks", proposal.task.id, "log");
for (const file of await readdir(logDir)) {
  const lines = (await readFile(join(logDir, file), "utf8")).trim().split("\n");
  console.log("log", file, "last:", lines.at(-1)!.slice(0, 160));
}
const diag = await new Promise((resolve) => {
  toWeb.once(DIAG_RESULT, resolve);
  toNode.emit(DIAG, { id: 1 });
});
console.log("diag", JSON.stringify(diag));
const bad = await call("tasks", { ws: 3 });
console.log("invalid call", bad.ok, bad.ok ? "" : bad.error.code);
await host.close();
await rm(dir, { recursive: true, force: true });
