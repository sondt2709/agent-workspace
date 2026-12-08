// The Node entry of the phone app. Capacitor-NodeJS runs it in a thread of the app process and
// gives the `bridge` module (its channel to the WebView).
import { startHost, type Transport } from "./host.ts";
import { loadHostSettings } from "./settings.ts";

interface BridgeModule {
  channel: Transport;
}

const { createRequire } = await import("node:module");
// `bridge` is a built-in module of Capacitor-NodeJS (NODE_PATH builtin_modules), not an npm package.
const bridge = createRequire(import.meta.url)("bridge") as BridgeModule;

startHost(loadHostSettings(), bridge.channel).catch((error: unknown) => {
  bridge.channel.send("aw:fatal", String(error instanceof Error ? error.stack : error));
});
