// The settings of the phone host: the one module of the Node project that reads `process.env`.
// Capacitor-NodeJS sets `DATADIR` to the private files folder of the app.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

export interface HostSettings {
  /** The private data folder of the app (`filesDir/nodejs/data`). */
  dataDir: string;
  /** The environment of awd: its state folder, no MCP server, the file keystore. */
  awdEnv: Record<string, string | undefined>;
  /** The device of the seed: the phone of the synthetic workspace. */
  device: { slug: string; name: string };
  /** Make the synthetic seed workspace at the first start. */
  seed: boolean;
  logLevel: "info" | "debug";
}

/**
 * The engine binary of the app: `libawsync.so` in the native library folder, next to `libnode.so`.
 * Node does not get the folder from Android, so the path comes from the mapped files of the process.
 */
export function appEngineBinary(maps = "/proc/self/maps"): string | undefined {
  let text: string;
  try {
    text = readFileSync(maps, "utf8");
  } catch {
    return undefined;
  }
  const line = text.split("\n").find((l) => l.endsWith("/libnode.so"));
  if (!line) return undefined;
  return join(dirname(line.slice(line.indexOf("/"))), "libawsync.so");
}

export function loadHostSettings(env: NodeJS.ProcessEnv = process.env): HostSettings {
  const dataDir = env.DATADIR ?? env.AW_SPIKE_DATA ?? join(process.cwd(), "spike-data");
  // On the phone, awd starts the engine of the app (the binary of android/engine).
  const engine = env.AW_SYNC_ENGINE ?? (env.DATADIR ? appEngineBinary() : undefined);
  return {
    dataDir,
    awdEnv: {
      HOME: dataDir,
      AW_HOME: join(dataDir, "state"),
      // The phone runs no agent: no MCP server (design decision 5).
      AW_MCP_PORT: "off",
      // No OS keyring on Android: the 0600 file keystore in the private folder of the app.
      AW_KEYSTORE: "file",
      AW_LOG_LEVEL: env.AW_LOG_LEVEL ?? "info",
      // No community relay and discovery servers: the spike syncs with no device.
      AW_SYNC_COMMUNITY: "off",
      AW_SYNC_ENGINE: engine,
    },
    device: { slug: "pixel-9", name: "Pixel 9" },
    seed: env.AW_SPIKE_SEED !== "off",
    logLevel: env.AW_LOG_LEVEL === "debug" ? "debug" : "info",
  };
}
