// The Playwright test of the phone app over CDP (openspec spike-capacitor-mobile 5.2 to 5.6).
// It drives the WebView with the role selectors of the desktop tests (GateCard.test.tsx) and reads
// the Node host and the Kotlin plugins through `window.awSpike`. It exits with 1 on a failure.
// Run: node e2e/phone.ts android:<serial>:<adb port> <out.json>
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { openPage } from "./connect.ts";

const [url, out] = process.argv.slice(2);
if (!url || !out) throw new Error("Give the target and the out file");

interface Gate {
  gate: string;
  kind: string;
  task: { id: string; key: string };
}
type Call = (method: string, args: unknown) => Promise<{ ok: boolean; value: unknown }>;
interface SpikeWindow {
  aw: { call: Call };
  awSpike: {
    bridge: { readyMs: Promise<number>; diagnostics(): Promise<unknown> };
    engine: { status(): Promise<unknown> };
    keystore: {
      seal(i: { text: string }): Promise<{ sealed: string }>;
      open(i: { sealed: string }): Promise<{ text: string }>;
    };
  };
}

const page = await openPage(url);
const result: Record<string, unknown> = {};

// 5.2: the Node runtime, node:sqlite and the index against the task files.
const node = await page.evaluate(async () => {
  const s = (window as unknown as SpikeWindow).awSpike;
  return { readyMs: await s.bridge.readyMs, diag: await s.bridge.diagnostics() };
});
result.node = node;
const diag = node.diag as {
  node: string;
  sqlite: { sqlite_version: string; tasks: number };
  workspaces: { indexTasks: number; taskFiles: number }[];
};
assert.match(diag.node, /^v24\./);
assert.ok(diag.sqlite.sqlite_version);
for (const w of diag.workspaces) assert.equal(w.indexTasks, w.taskFiles);

// 5.4: the Kotlin plugins (android/engine controller, Android Keystore).
result.plugins = await page.evaluate(async () => {
  const s = (window as unknown as SpikeWindow).awSpike;
  const sealed = await s.keystore.seal({ text: "synthetic secret" });
  const opened = await s.keystore.open(sealed);
  return { engine: await s.engine.status(), keystoreRoundTrip: opened.text === "synthetic secret" };
});
assert.equal((result.plugins as { keystoreRoundTrip: boolean }).keystoreRoundTrip, true);

// 5.3: the call latency from the WebView through Node to awd and back (50 task calls).
const ids = await page.evaluate(async () => {
  const aw = (window as unknown as SpikeWindow).aw;
  const ws = ((await aw.call("workspaces", {})).value as { id: string }[])[0]!.id;
  const gates = (await aw.call("gates", { ws, query: { state: "open" } })).value as Gate[];
  return { ws, gates };
});
const question = ids.gates.find((g) => g.kind === "question");
assert.ok(question, "The seed has an open question gate");
result.latencyMs = await page.evaluate(
  async ({ ws, task }) => {
    const aw = (window as unknown as SpikeWindow).aw;
    const times: number[] = [];
    for (let i = 0; i < 50; i++) {
      const start = performance.now();
      await aw.call("task", { ws, task });
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    return { p50: times[25], p95: times[47], max: times[49] };
  },
  { ws: ids.ws, task: question.task.id },
);

// 5.3 and 5.6: answer the question gate on the task page with the desktop selector.
await page.evaluate((h) => (location.hash = h), `/w/${ids.ws}/tasks/${question.task.id}`);
await page.getByRole("button", { name: "Wait for the URL" }).click();
const closed = await page.waitForFunction(
  async ({ ws, gate }) => {
    const aw = (window as unknown as SpikeWindow).aw;
    const open = (await aw.call("gates", { ws, query: { state: "open" } })).value as Gate[];
    return open.every((g) => g.gate !== gate);
  },
  { ws: ids.ws, gate: question.gate },
  { timeout: 10_000 },
);
assert.ok(await closed.jsonValue());
result.answered = { task: question.task.key, gate: question.gate, answer: "Wait for the URL" };
await page.screenshot({ path: out.replace(/\.json$/, "-answered.png") });
await writeFile(out, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
process.exit(0);
