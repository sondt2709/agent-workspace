// Puts the pinned Node runtime (node-runtime.json) into Capacitor-NodeJS before the Android build.
// The plugin has no option for its libnode, so this script replaces the files of its libnode/
// folder (bin/<abi>/libnode.so and include/node/) after a sha256 check of the release zip.
// Run: node scripts/node-runtime.ts [cache folder]
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const MOBILE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pin = JSON.parse(await readFile(join(MOBILE, "node-runtime.json"), "utf8")) as {
  version: string;
  url: string;
  sha256: string;
  abis: string[];
};
const cache = resolve(process.argv[2] ?? join(MOBILE, "dist", "node-runtime-cache"));
const zip = join(cache, `nodejs-mobile-android-${pin.version}.zip`);
const libnode = join(MOBILE, "node_modules", "capacitor-nodejs", "android", "libnode");

async function sha256(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

await mkdir(cache, { recursive: true });
const exists = await stat(zip).then(
  () => true,
  () => false,
);
if (!exists) {
  const response = await fetch(pin.url);
  if (!response.ok) throw new Error(`The download failed: ${response.status} ${pin.url}`);
  await writeFile(zip, new Uint8Array(await response.arrayBuffer()));
}
const actual = await sha256(zip);
if (actual !== pin.sha256) {
  await rm(zip, { force: true });
  throw new Error(`The sha256 of ${zip} is ${actual}, not the pin ${pin.sha256}`);
}
const out = join(cache, pin.version);
await rm(out, { recursive: true, force: true });
await run("unzip", ["-q", "-o", zip, "bin/*", "include/*", "-d", out]);
// Unlink each file first: the files of node_modules can be hard links into the pnpm store.
for (const abi of pin.abis) {
  await rm(join(libnode, "bin", abi, "libnode.so"), { force: true });
  await cp(join(out, "bin", abi, "libnode.so"), join(libnode, "bin", abi, "libnode.so"));
}
await rm(join(libnode, "include"), { recursive: true, force: true });
await cp(join(out, "include"), join(libnode, "include"), { recursive: true });
await writeFile(join(libnode, "AW_RUNTIME"), `${pin.version} ${pin.sha256}\n`);
console.log(`Node ${pin.version} (sha256 ${pin.sha256}) is in ${libnode}`);
