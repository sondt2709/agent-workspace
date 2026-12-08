// Runs the phone host on a computer with the seed workspace, so the desktop app can show the same
// data (the desktop screenshots of the spike). awd listens on <data>/state/run/awd.sock.
// Run: node scripts/seed-host.ts <data folder>
// Then: AW_HOME=<data folder>/state pnpm --filter @aw/desktop dev
import { startHost } from "../node/src/host.ts";
import { loadHostSettings } from "../node/src/settings.ts";

const data = process.argv[2];
if (!data) throw new Error("Give the data folder: node scripts/seed-host.ts /tmp/awui");
const host = await startHost(loadHostSettings({ DATADIR: data }), {
  on: () => undefined,
  send: () => undefined,
});
console.log(`awd of the seed listens in ${data}/state/run/awd.sock`);
process.on("SIGTERM", () => void host.close().then(() => process.exit(0)));
process.on("SIGINT", () => void host.close().then(() => process.exit(0)));
