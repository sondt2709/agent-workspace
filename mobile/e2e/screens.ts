// Takes one screenshot of each spike screen in a running AW renderer over CDP: the Electron window
// of the desktop app or the WebView of the phone app (adb forward to webview_devtools_remote).
// Run: node e2e/screens.ts <target> <out folder> <prefix> [width height] (targets: connect.ts)
// With a width, the page gets that viewport (the desktop at the width of the phone).
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { openPage } from "./connect.ts";

const [url, out, prefix, width, height] = process.argv.slice(2);
if (!url || !out || !prefix) throw new Error("Give the CDP URL, the out folder and the prefix");

interface AwWindow {
  aw: {
    call(
      method: string,
      args: unknown,
    ): Promise<{ ok: boolean; value: { id: string; key?: string }[] }>;
  };
}

const page = await openPage(url);
if (width && height) await page.setViewportSize({ width: Number(width), height: Number(height) });
await mkdir(out, { recursive: true });
const ids: { ws: string; tasks: Record<string, string> } = await page.evaluate(async () => {
  const aw = (window as unknown as AwWindow).aw;
  const ws = (await aw.call("workspaces", {})).value[0]!.id;
  const tasks = (await aw.call("tasks", { ws })).value;
  return {
    ws,
    tasks: Object.fromEntries(tasks.map((t) => [t.key ?? t.id, t.id])),
  };
});

async function shot(name: string, hash: string): Promise<void> {
  await page.evaluate((h) => (location.hash = h), hash);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(out!, `${prefix}-${name}.png`) });
  console.log(`${prefix}-${name}.png`);
}

const w = `/w/${ids.ws}`;
await shot("home", "/");
await shot("inbox", `${w}/inbox`);
await shot("tasks", `${w}/tasks`);
await shot("task-proposal", `${w}/tasks/${ids.tasks["AW-1"]}`);
await shot("task-question", `${w}/tasks/${ids.tasks["AW-2"]}`);
await shot("devices", `${w}/devices`);
await shot("knowledge", `${w}/knowledge`);
await shot("settings", "/settings");
await page.evaluate((h) => (location.hash = h), `${w}/tasks`);
await page.waitForTimeout(800);
const newTask = page.getByRole("button", { name: "New task" });
if (await newTask.isVisible()) {
  await newTask.click();
  await page.getByRole("dialog", { name: "New task" }).waitFor();
  await page.screenshot({ path: join(out, `${prefix}-new-task.png`) });
  console.log(`${prefix}-new-task.png`);
  await page.keyboard.press("Escape");
} else console.log("New task is not visible on this screen width");
process.exit(0);
