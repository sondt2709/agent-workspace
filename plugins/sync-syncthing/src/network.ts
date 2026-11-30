// The engine options of the Relay and Discovery choices of a device (openspec sync-relay-discovery).
// Each device has the 2 choices for each workspace. One engine serves all workspaces, so the options
// are the union of the choices. The Kotlin port is android/engine `Network`.

/** The value of a choice: no server, the Syncthing servers, or an own server. */
export type NetworkChoice = "none" | "syncthing" | "own";

/** The kind of a relay route in a routes file: a Syncthing pool relay or an own relay. */
export type RelayRouteKind = "syncthing" | "own";

export interface RelayRoute {
  kind: RelayRouteKind;
  /** `relay://host:port/?id=<relay id>`, with no other query parameter. */
  address: string;
}

export interface WorkspaceNetwork {
  relay: {
    choice: NetworkChoice;
    /** Relay `own` on a computer: `relay://host:port/?id=<relay id>`. */
    address?: string | null | undefined;
    /** Relay `own` on a computer: the token of the relay. Never in a file or a log line. */
    token?: string | null | undefined;
  };
  discovery: {
    choice: NetworkChoice;
    /** Discovery `own`: `https://host:port/?id=<server id>`. */
    address?: string | null | undefined;
  };
}

/** The relay pool of the Syncthing project: the listen address of the `default` engine config. */
export const SYNCTHING_RELAY_POOL = "dynamic+https://relays.syncthing.net/endpoint";
/** The global discovery servers of the Syncthing project in the engine options. */
export const SYNCTHING_DISCOVERY = "default";

export interface NetworkInput {
  /** The TCP listen address (`AW_SYNC_LISTEN`). */
  listen: string;
  /** The choices of each workspace of this device. */
  networks: readonly WorkspaceNetwork[];
  /** `AW_SYNC_COMMUNITY=off`: no Syncthing server on this device. Own servers stay. */
  noCommunity?: boolean;
  /** A computer listens on its relays; the phone only dials (default true). */
  listenOnRelays?: boolean;
}

export interface NetworkOptions {
  localAnnounceEnabled: true;
  globalAnnounceEnabled: boolean;
  globalAnnounceServers: string[];
  relaysEnabled: boolean;
  announceLANAddresses: boolean;
  natEnabled: false;
  listenAddresses: string[];
}

const unique = (values: string[]) => [...new Set(values)];

/** The choices that count on this device: with the override, a Syncthing choice counts as none. */
function effective(input: NetworkInput): WorkspaceNetwork[] {
  if (!input.noCommunity) return [...input.networks];
  const strip = (choice: NetworkChoice): NetworkChoice =>
    choice === "syncthing" ? "none" : choice;
  return input.networks.map((n) => ({
    relay: { ...n.relay, choice: strip(n.relay.choice) },
    discovery: { ...n.discovery, choice: strip(n.discovery.choice) },
  }));
}

/** The engine options of the choices (`PATCH /rest/config/options`). */
export function networkOptions(input: NetworkInput): NetworkOptions {
  const networks = effective(input);
  const servers: string[] = [];
  const relays: string[] = [];
  for (const { relay, discovery } of networks) {
    if (discovery.choice === "syncthing") servers.push(SYNCTHING_DISCOVERY);
    if (discovery.choice === "own" && discovery.address) servers.push(discovery.address);
    if (relay.choice === "syncthing") relays.push(SYNCTHING_RELAY_POOL);
    if (relay.choice === "own" && relay.address && relay.token) {
      relays.push(`${relay.address}&token=${encodeURIComponent(relay.token)}`);
    }
  }
  const global = servers.length > 0;
  return {
    localAnnounceEnabled: true,
    globalAnnounceEnabled: global,
    globalAnnounceServers: unique(servers),
    relaysEnabled: networks.some((n) => n.relay.choice !== "none"),
    announceLANAddresses: global,
    natEnabled: false,
    listenAddresses: unique([input.listen, ...(input.listenOnRelays === false ? [] : relays)]),
  };
}

const DEVICE_ID = /^[A-Z2-7]{7}(?:-[A-Z2-7]{7}){7}$/;

/**
 * The route of a relay listen address: `relay://host:port/?id=<relay id>`, with no token and no other
 * parameter. null for an address that is not a relay with a valid id.
 */
export function relayRoute(address: string): string | null {
  if (!address.startsWith("relay://")) return null;
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  const id = url.searchParams.get("id") ?? "";
  if (!DEVICE_ID.test(id) || url.hostname === "" || url.port === "") return null;
  return `relay://${url.host}/?id=${id}`;
}

/**
 * The addresses to dial a peer: the record addresses, `dynamic`, then each route of its routes file
 * whose kind a Relay choice of a shared workspace allows. No duplicates.
 */
export function peerAddresses(
  record: readonly string[],
  routes: readonly RelayRoute[],
  networks: readonly WorkspaceNetwork[],
): string[] {
  const allowed = new Set<NetworkChoice>(networks.map((n) => n.relay.choice));
  const relays = routes.filter((r) => allowed.has(r.kind)).map((r) => r.address);
  return unique([...record, "dynamic", ...relays]);
}
