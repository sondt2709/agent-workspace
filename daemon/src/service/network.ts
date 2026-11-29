// The Relay and Discovery choices of this device for each workspace (openspec sync-relay-discovery):
// the choices in `config.yaml`, the token of an own relay in the keystore, the options of the engine,
// the routes file of this computer and the routes files of the peers. The choices do not sync.
import type { Clock } from "@aw/core";
import { fromBase64, verifyRoutes } from "@aw/identity";
import {
  deviceRoutesV1,
  discoveryAddress,
  relayAddress,
  relayToken,
  type DeviceDocument,
  type DeviceRoutesDocument,
  type NetworkChoiceValue,
} from "@aw/schema";
import { peerAddresses, type RelayRoute, type WorkspaceNetwork } from "@aw/sync-syncthing";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse, stringify } from "yaml";
import type { Logger } from "../log.ts";
import type { AwdConfig } from "../state.ts";
import { invalid, notFound } from "./errors.ts";
import type { IdentityService } from "./identity.ts";
import type { SyncService } from "./sync.ts";
import type { WorkspaceService } from "./workspace.ts";

/** The check of the relay routes of this engine, besides the engine events. */
export const ROUTES_CHECK_MS = 60_000;

export interface NetworkChoices {
  relay: { choice: NetworkChoiceValue; address: string | null };
  discovery: { choice: NetworkChoiceValue; address: string | null };
}

export interface NetworkView {
  workspace: string;
  relay: { choice: NetworkChoiceValue; address: string | null; token_set: boolean };
  discovery: { choice: NetworkChoiceValue; address: string | null };
  env_override: boolean;
  routes: RelayRoute[];
  applied?: "now" | "next_start";
}

export interface NetworkInput {
  relay?: { choice: NetworkChoiceValue; address?: string | undefined; token?: string | undefined };
  discovery?: { choice: NetworkChoiceValue; address?: string | undefined };
}

export interface NetworkServiceDeps {
  identity: IdentityService;
  sync: () => SyncService;
  clock: Clock;
  log: Logger;
  noCommunity: boolean;
  config: () => AwdConfig;
  saveConfig: (config: AwdConfig) => Promise<void>;
  device: () => { slug: string };
  /** The open workspaces. */
  workspaces: () => WorkspaceService[];
  /** Computes the peers again (the routes of a peer changed). */
  refreshPeers: () => Promise<void>;
}

const NONE: NetworkChoices = {
  relay: { choice: "none", address: null },
  discovery: { choice: "none", address: null },
};

/** The routes of this engine that the Relay choice of a workspace gives. */
export function routesOf(choices: NetworkChoices, routes: readonly RelayRoute[]): RelayRoute[] {
  const { relay } = choices;
  if (relay.choice === "syncthing") return routes.filter((r) => r.kind === "syncthing");
  if (relay.choice === "own") {
    return routes.filter((r) => r.kind === "own" && r.address === relay.address);
  }
  return [];
}

export class NetworkService {
  readonly #d: NetworkServiceDeps;
  /** The newest valid routes file of each peer: `<workspace>\n<slug>`. */
  readonly #peerRoutes = new Map<string, DeviceRoutesDocument>();
  #stopped = false;
  #writing: Promise<void> | null = null;
  #writeAgain = false;

  constructor(deps: NetworkServiceDeps) {
    this.#d = deps;
  }

  /** The choices of this device for a workspace. A missing entry is `none`. */
  choices(workspace: string): NetworkChoices {
    const saved = this.#d.config().sync?.workspaces?.[workspace];
    if (!saved) return NONE;
    return {
      relay: { choice: saved.relay.choice, address: saved.relay.address },
      discovery: { choice: saved.discovery.choice, address: saved.discovery.address },
    };
  }

  /** The choices of each registered workspace with the tokens, for the engine options. */
  async networks(): Promise<WorkspaceNetwork[]> {
    const out: WorkspaceNetwork[] = [];
    for (const entry of this.#d.config().workspaces) {
      const choices = this.choices(entry.id);
      const token =
        choices.relay.choice === "own" ? await this.#d.identity.relayToken(entry.id) : null;
      out.push({
        relay: { ...choices.relay, token },
        discovery: choices.discovery,
      });
    }
    return out;
  }

  async view(workspace: string): Promise<NetworkView> {
    this.#known(workspace);
    const choices = this.choices(workspace);
    const tokenSet = (await this.#d.identity.relayToken(workspace)) !== null;
    return {
      workspace,
      relay: { ...choices.relay, token_set: tokenSet },
      discovery: choices.discovery,
      env_override: this.#d.noCommunity,
      routes: routesOf(
        choices,
        await this.#d
          .sync()
          .relayRoutes()
          .catch(() => []),
      ),
    };
  }

  /** Saves the choices of a workspace and gives them to the engine. The token never leaves. */
  async set(workspace: string, input: NetworkInput): Promise<NetworkView> {
    this.#known(workspace);
    const old = this.choices(workspace);
    const next: NetworkChoices = {
      relay: input.relay ? { choice: input.relay.choice, address: null } : old.relay,
      discovery: input.discovery
        ? { choice: input.discovery.choice, address: null }
        : old.discovery,
    };
    let token: string | null | undefined;
    if (input.relay) {
      if (input.relay.choice === "own") {
        const address = relayAddress.safeParse(input.relay.address ?? "");
        if (!address.success) {
          throw invalid("Type the relay address as relay://<host>:<port>/?id=<relay id>", {
            field: "relay.address",
          });
        }
        next.relay.address = address.data;
        if (input.relay.token !== undefined && input.relay.token !== "") {
          const parsed = relayToken.safeParse(input.relay.token);
          if (!parsed.success) {
            throw invalid("The token has 8 to 256 characters: letters, digits and . _ ~ -", {
              field: "relay.token",
            });
          }
          token = parsed.data;
        } else if ((await this.#d.identity.relayToken(workspace)) === null) {
          throw invalid("An own relay needs its token", { field: "relay.token" });
        }
      } else {
        token = null;
      }
    }
    if (input.discovery?.choice === "own") {
      const address = discoveryAddress.safeParse(input.discovery.address ?? "");
      if (!address.success) {
        throw invalid("Type the discovery address as https://<host>:<port>/?id=<server id>", {
          field: "discovery.address",
        });
      }
      next.discovery.address = address.data;
    }
    if (token !== undefined) await this.#d.identity.setRelayToken(workspace, token);
    const config = this.#d.config();
    config.sync = {
      ...config.sync,
      workspaces: {
        ...(config.sync?.workspaces ?? {}),
        [workspace]: { relay: { ...next.relay }, discovery: { ...next.discovery } },
      },
    };
    await this.#d.saveConfig(config);
    this.#d.log.info(
      { workspace, relay: next.relay.choice, discovery: next.discovery.choice },
      "Relay and discovery choices saved",
    );
    const applied = await this.apply();
    await this.#d.refreshPeers();
    return { ...(await this.view(workspace)), applied };
  }

  /** Gives the choices of all workspaces to the engine. */
  async apply(): Promise<"now" | "next_start"> {
    return this.#d.sync().setNetwork(await this.networks());
  }

  #known(workspace: string): void {
    if (!this.#d.config().workspaces.some((w) => w.id === workspace)) {
      throw notFound(`Workspace ${workspace}`);
    }
  }

  // ---- The routes file of this computer -------------------------------------------------------

  /** Writes the routes file of each open workspace when its routes changed. One run at a time. */
  writeRoutes(): Promise<void> {
    if (this.#writing) {
      this.#writeAgain = true;
      return this.#writing;
    }
    this.#writing = (async () => {
      try {
        do {
          this.#writeAgain = false;
          await this.#writeRoutesNow();
        } while (this.#writeAgain && !this.#stopped);
      } finally {
        this.#writing = null;
      }
    })();
    return this.#writing;
  }

  async #writeRoutesNow(): Promise<void> {
    const routes = await this.#d.sync().relayRoutes();
    const me = this.#d.device().slug;
    for (const service of this.#d.workspaces()) {
      if (!service.ready || service.device.role === "mobile") continue;
      const relays = routesOf(this.choices(service.id), routes);
      const path = `tasks/devices/${me}/routes.yaml`;
      const current = await this.#ownFile(service.root, me);
      if (current && JSON.stringify(current.relays) === JSON.stringify(relays)) continue;
      if (!current && relays.length === 0) continue;
      const file = this.#d.identity.signRoutes({
        kind: "device-routes",
        schema: 1,
        slug: me,
        seq: (current?.seq ?? 0) + 1,
        relays,
        updated_at: new Date(this.#d.clock.now()).toISOString(),
      });
      await service.write((files) => files.writeFile(path, stringify(file)), "routes file");
      this.#d.log.info(
        { workspace: service.id, seq: file.seq, relays: relays.map((r) => r.kind) },
        "Routes file written",
      );
    }
  }

  /** The own routes file when it has a valid signature of this device key. */
  async #ownFile(root: string, slug: string): Promise<DeviceRoutesDocument | null> {
    return readRoutes(root, slug, this.#d.identity.device.ed25519);
  }

  // ---- The routes files of the peers ----------------------------------------------------------

  /**
   * The addresses of a peer in a workspace: the record addresses, `dynamic` and the routes of its
   * routes file that the Relay choice of this workspace allows. A routes file counts only with a
   * valid signature of the device key of the record, the same slug and the highest `seq`.
   */
  async peerAddresses(service: WorkspaceService, record: DeviceDocument): Promise<string[]> {
    const key = `${service.id}\n${record.slug}`;
    const read = await readRoutes(service.root, record.slug, record.keys.ed25519);
    // A missing or refused file keeps the last valid file; a lower seq never replaces it.
    const kept = this.#peerRoutes.get(key);
    if (read && (!kept || read.seq >= kept.seq)) this.#peerRoutes.set(key, read);
    const routes = this.#peerRoutes.get(key)?.relays ?? [];
    const choices = this.choices(service.id);
    return peerAddresses(record.addresses, routes, [
      { relay: { choice: choices.relay.choice }, discovery: { choice: choices.discovery.choice } },
    ]);
  }

  /** Writes the own routes on each route event and every ROUTES_CHECK_MS until stop(). */
  loop(): void {
    this.#d.sync().onRoutes((kind) => {
      if (kind === "own") void this.writeRoutes().catch((e: unknown) => this.#fail(e));
      else void this.#d.refreshPeers().catch((e: unknown) => this.#fail(e));
    });
    void (async () => {
      while (!this.#stopped) {
        await this.#d.clock.sleep(ROUTES_CHECK_MS);
        if (this.#stopped) break;
        await this.writeRoutes().catch((e: unknown) => this.#fail(e));
        await this.#d.refreshPeers().catch((e: unknown) => this.#fail(e));
      }
    })();
  }

  #fail(error: unknown): void {
    this.#d.log.warn({ err: error }, "The routes check failed");
  }

  stop(): void {
    this.#stopped = true;
  }
}

/**
 * The routes file of a device in a workspace folder, when it is valid: the schema, the slug of its
 * folder and a valid signature of the ed25519 key. Else null.
 */
export async function readRoutes(
  root: string,
  slug: string,
  ed25519: string,
): Promise<DeviceRoutesDocument | null> {
  const text = await readFile(join(root, "tasks", "devices", slug, "routes.yaml"), "utf8").catch(
    () => null,
  );
  if (text === null) return null;
  let raw: unknown;
  try {
    raw = parse(text) as unknown;
  } catch {
    return null;
  }
  if (!verifyRoutes(raw, fromBase64(ed25519))) return null;
  const parsed = deviceRoutesV1.safeParse(raw);
  if (!parsed.success || parsed.data.slug !== slug) return null;
  return parsed.data;
}
