// The phone host (openspec spike-capacitor-mobile, design decision 3): awd runs in this Node
// process in the `mobile` role, and each bridge call goes through the call routing of
// `@aw/app-ui/calls` and `AwClient` on the Unix socket of awd, as on the desktop.
import { dispatchCall, type CallDeps, type HostDeps } from "@aw/app-ui/calls";
import { AwConnection } from "@aw/app-ui/connection";
import { AwClient } from "@aw/client";
import { DesktopClient } from "@aw/client/desktop";
import { DoctorClient } from "@aw/client/doctor";
import { IdentityClient } from "@aw/client/identity";
import { InboxClient } from "@aw/client/inbox-api";
import { KnowledgeClient } from "@aw/client/knowledge";
import { SetupClient } from "@aw/client/setup";
import { systemClock } from "@aw/core/clock";
import { createLogger, loadConfig, loadSettings, saveConfig, startServer } from "@aw/daemon";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { pino } from "pino";
import { diagnostics } from "./diagnostics.ts";
import { PhonePrefs } from "./prefs.ts";
import {
  CALL,
  CONNECTION,
  decode,
  DIAG,
  DIAG_RESULT,
  encode,
  EVENT,
  READY,
  RESULT,
  RESYNC,
  type CallMessage,
} from "./protocol.ts";
import { seedWorkspace } from "./seed.ts";
import type { HostSettings } from "./settings.ts";

/** The channel of Capacitor-NodeJS (`require("bridge").channel`), or a fake in the smoke test. */
export interface Transport {
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  send(event: string, ...args: unknown[]): void;
}

function notOnPhone(action: string): never {
  throw new Error(`${action} is not available on the phone`);
}

/** The host actions of the phone: only the stored choices; the computer actions are refused. */
function phoneHost(prefs: PhonePrefs): HostDeps {
  return {
    openPath: () => notOnPhone("Open a file"),
    openablePath: () => notOnPhone("Open a file"),
    openableFolder: () => notOnPhone("Open a folder"),
    showItem: () => notOnPhone("Show a file"),
    settings: () => prefs.settings(),
    setOpenAtLogin: () => notOnPhone("Open at login"),
    setAppearance: (appearance) => prefs.set({ appearance }),
    setProposalTextSize: (px) => prefs.set({ proposal_text_px: px }),
    phraseConfirmed: (user) => prefs.flag(`confirmed:${user}`),
    phraseShown: (user) => prefs.flag(`shown:${user}`),
    confirmPhrase: (user) => prefs.setFlag(`confirmed:${user}`),
    markPhraseShown: (user) => prefs.setFlag(`shown:${user}`),
    copyPhrase: () => notOnPhone("Copy the phrase"),
    savePhrase: () => notOnPhone("Save the phrase to a file"),
    chooseFolder: () => notOnPhone("The folder picker"),
  };
}

export interface RunningHost {
  close(): Promise<void>;
}

/** Starts awd, makes the seed at the first start, then answers the calls of the transport. */
export async function startHost(
  settings: HostSettings,
  transport: Transport,
): Promise<RunningHost> {
  await mkdir(settings.dataDir, { recursive: true });
  const awd = loadSettings(settings.awdEnv, process.platform);
  const log = createLogger(
    awd.logLevel,
    pino.destination({ dest: join(settings.dataDir, "awd.log"), sync: true }),
  );
  // The device of the phone before the first start: role `mobile` (shared/schema deviceRole).
  const config = await loadConfig(awd);
  if (config.device.role !== "mobile") {
    await saveConfig(awd, {
      ...config,
      device: { slug: settings.device.slug, name: settings.device.name, role: "mobile" },
    });
  }
  // No agent sessions, no recursive watcher (no @parcel/watcher prebuild for Android).
  const server = await startServer({ settings: awd, log, sessions: false, watch: false });
  log.info({ node: process.version }, "The phone host started awd");
  if (settings.seed) await seedWorkspace(server.daemon, log, join(settings.dataDir, "workspaces"));

  const client = new AwClient({ socketPath: awd.socketPath });
  const prefs = new PhonePrefs(join(settings.dataDir, "app-prefs.json"));
  const deps: CallDeps = {
    client,
    identity: new IdentityClient(client),
    knowledge: new KnowledgeClient(client),
    desktop: new DesktopClient(client),
    inbox: new InboxClient(client),
    setup: new SetupClient(client),
    doctor: new DoctorClient(client),
    host: phoneHost(prefs),
    connection: () => connection.state,
    // The WebView opens a link itself (mobile/web/src/bridge.ts); Node has no browser.
    openExternal: () => Promise.resolve(),
    terminal: {
      inTerminal: () => notOnPhone("The terminal"),
      orcaWorktree: () => notOnPhone("The terminal"),
    },
  };
  const connection = new AwConnection({
    client,
    clock: systemClock,
    onState: (state) => transport.send(CONNECTION, state),
    onEvent: (message) => transport.send(EVENT, message),
    onResync: () => transport.send(RESYNC),
  });

  transport.on(CALL, (message: unknown) => {
    const { id, method, args } = message as CallMessage;
    void dispatchCall({ method, args: decode(args) }, deps).then((result) => {
      transport.send(RESULT, { id, result: encode(result) });
    });
  });
  transport.on(DIAG, (message: unknown) => {
    const { id } = message as { id: number };
    void diagnostics(server.daemon, awd)
      .then((value) => transport.send(DIAG_RESULT, { id, value }))
      .catch((error: unknown) => transport.send(DIAG_RESULT, { id, error: String(error) }));
  });
  connection.start();
  transport.send(READY, { node: process.version, device: settings.device.slug });
  return {
    async close() {
      await connection.stop();
      await server.close();
    },
  };
}
