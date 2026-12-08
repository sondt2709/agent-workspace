// Bundles the Node project of the phone app into dist/nodejs/ (the `nodeDir` of Capacitor-NodeJS):
// the app has no npm install step, so awd, the call routing and their npm packages go into one file.
//
// The runtime files that awd reads next to its sources (`new URL("../package.json",
// import.meta.url)`, the JSON Schemas of contracts/) keep their repository layout under
// dist/nodejs/repo/: the plugin gives each module the URL of its own source path there.
// Run: node scripts/build-node.ts
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "rolldown";

const MOBILE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = resolve(MOBILE, "..");
const OUT = join(MOBILE, "dist", "nodejs");

/** The files that awd reads at run time, relative to the repository root. */
const RUNTIME_FILES = [
  "daemon/package.json",
  "contracts/schemas",
  "contracts/openapi.yaml",
  "plugins/sync-syncthing/engine",
  "plugins/sync-syncthing/package.json",
];

/**
 * Not in the bundle: `bridge` is a built-in module of Capacitor-NodeJS; the native modules have no
 * Android prebuild and awd loads them only on a computer (keyring, recursive watcher, ws speedups).
 */
const EXTERNAL = ["bridge", "@napi-rs/keyring", "@parcel/watcher", "bufferutil", "utf-8-validate"];

function repoPaths(): Plugin {
  return {
    name: "aw-repo-paths",
    transform(code, id) {
      if (!id.startsWith(REPO + sep) || !code.includes("import.meta")) return null;
      const rel = relative(REPO, id).split(sep).join("/");
      const own = `new URL(${JSON.stringify(`./repo/${rel}`)}, import.meta.url).href`;
      return code
        .replaceAll("import.meta.url", own)
        .replaceAll("import.meta.resolve(", `((s) => "file:///unavailable/" + s)(`);
    },
  };
}

await rm(OUT, { recursive: true, force: true });
await build({
  input: join(MOBILE, "node", "src", "main.ts"),
  platform: "node",
  external: EXTERNAL,
  plugins: [repoPaths()],
  logLevel: "warn",
  output: {
    file: join(OUT, "index.mjs"),
    format: "esm",
    codeSplitting: false,
    // CommonJS packages in an ES module bundle call require() for Node built-ins.
    banner:
      'import { createRequire as __awCreateRequire } from "node:module"; const require = __awCreateRequire(import.meta.url);',
  },
});
for (const path of RUNTIME_FILES) {
  await mkdir(dirname(join(OUT, "repo", path)), { recursive: true });
  await cp(join(REPO, path), join(OUT, "repo", path), { recursive: true });
}
await writeFile(
  join(OUT, "package.json"),
  `${JSON.stringify({ name: "aw-mobile-node", private: true, type: "module", main: "index.mjs" }, null, 2)}\n`,
);
console.log(`Built ${relative(MOBILE, OUT)}`);
