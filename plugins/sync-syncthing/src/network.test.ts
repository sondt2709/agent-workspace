// The engine options of the Relay and Discovery choices (openspec sync-relay-discovery, sync-network
// and sync-engine "Network options at run time"). No test here contacts a server.
import { describe, expect, it } from "vitest";
import {
  networkOptions,
  peerAddresses,
  relayRoute,
  SYNCTHING_DISCOVERY,
  SYNCTHING_RELAY_POOL,
  type WorkspaceNetwork,
} from "./network.ts";

const LISTEN = "tcp://0.0.0.0:22300";
const RELAY_ID = "6AFLBRG-CI6FHD6-OBHAZ24-IFOR5NV-RUBSAFT-SZKH76N-2TD3TOB-RUQVPQ2";
const OWN_RELAY = `relay://203.0.113.10:22067/?id=${RELAY_ID}`;
const OWN_DISCOVERY = `https://relay.example.com:8443/?id=${RELAY_ID}`;

const none: WorkspaceNetwork = {
  relay: { choice: "none" },
  discovery: { choice: "none" },
};
const syncthing: WorkspaceNetwork = {
  relay: { choice: "syncthing" },
  discovery: { choice: "syncthing" },
};
const own: WorkspaceNetwork = {
  relay: { choice: "own", address: OWN_RELAY, token: "t0ken" },
  discovery: { choice: "own", address: OWN_DISCOVERY },
};

describe("networkOptions", () => {
  it("keeps a device on the same network with no choice", () => {
    for (const networks of [[], [none]]) {
      expect(networkOptions({ listen: LISTEN, networks })).toEqual({
        localAnnounceEnabled: true,
        globalAnnounceEnabled: false,
        globalAnnounceServers: [],
        relaysEnabled: false,
        announceLANAddresses: false,
        natEnabled: false,
        listenAddresses: [LISTEN],
      });
    }
  });

  it("listens on the Syncthing relay pool and uses the Syncthing discovery servers", () => {
    expect(networkOptions({ listen: LISTEN, networks: [syncthing] })).toEqual({
      localAnnounceEnabled: true,
      globalAnnounceEnabled: true,
      globalAnnounceServers: [SYNCTHING_DISCOVERY],
      relaysEnabled: true,
      announceLANAddresses: true,
      natEnabled: false,
      listenAddresses: [LISTEN, SYNCTHING_RELAY_POOL],
    });
    expect(SYNCTHING_RELAY_POOL).toBe("dynamic+https://relays.syncthing.net/endpoint");
    expect(SYNCTHING_DISCOVERY).toBe("default");
  });

  it("listens on an own relay with its token and uses an own discovery server", () => {
    expect(networkOptions({ listen: LISTEN, networks: [own] })).toEqual({
      localAnnounceEnabled: true,
      globalAnnounceEnabled: true,
      globalAnnounceServers: [OWN_DISCOVERY],
      relaysEnabled: true,
      announceLANAddresses: true,
      natEnabled: false,
      listenAddresses: [LISTEN, `${OWN_RELAY}&token=t0ken`],
    });
  });

  it("dials through a relay but never listens on one on the phone", () => {
    const options = networkOptions({ listen: LISTEN, networks: [own], listenOnRelays: false });
    expect(options.listenAddresses).toEqual([LISTEN]);
    expect(options.relaysEnabled).toBe(true);
  });

  it("joins the choices of all workspaces with no duplicate", () => {
    const options = networkOptions({ listen: LISTEN, networks: [syncthing, own, syncthing, none] });
    expect(options.listenAddresses).toEqual([
      LISTEN,
      SYNCTHING_RELAY_POOL,
      `${OWN_RELAY}&token=t0ken`,
    ]);
    expect(options.globalAnnounceServers).toEqual([SYNCTHING_DISCOVERY, OWN_DISCOVERY]);
  });

  it("removes the Syncthing servers with the override of one device, and keeps own servers", () => {
    expect(networkOptions({ listen: LISTEN, networks: [syncthing], noCommunity: true })).toEqual(
      networkOptions({ listen: LISTEN, networks: [none] }),
    );
    const options = networkOptions({
      listen: LISTEN,
      networks: [{ relay: own.relay, discovery: syncthing.discovery }],
      noCommunity: true,
    });
    expect(options.globalAnnounceEnabled).toBe(false);
    expect(options.listenAddresses).toEqual([LISTEN, `${OWN_RELAY}&token=t0ken`]);
  });

  it("does not listen on an own relay that has no token or no address", () => {
    const options = networkOptions({
      listen: LISTEN,
      networks: [{ relay: { choice: "own", address: OWN_RELAY }, discovery: none.discovery }],
    });
    expect(options.listenAddresses).toEqual([LISTEN]);
    expect(options.relaysEnabled).toBe(true);
  });
});

describe("relayRoute", () => {
  it("keeps only the relay id of a listen address", () => {
    expect(relayRoute(`${OWN_RELAY}&token=t0ken`)).toBe(OWN_RELAY);
    expect(
      relayRoute(
        `relay://198.51.100.7:443/?id=${RELAY_ID}&networkTimeout=2m0s&pingInterval=1m0s&statusAddr=%3A22070&providedBy=x`,
      ),
    ).toBe(`relay://198.51.100.7:443/?id=${RELAY_ID}`);
  });

  it("refuses an address that is not a relay with an id", () => {
    expect(relayRoute("tcp://192.0.2.10:22300")).toBeNull();
    expect(relayRoute("relay://203.0.113.10:22067/")).toBeNull();
    expect(relayRoute(SYNCTHING_RELAY_POOL)).toBeNull();
  });
});

describe("peerAddresses", () => {
  const routes = [
    { kind: "syncthing" as const, address: `relay://198.51.100.7:443/?id=${RELAY_ID}` },
    { kind: "own" as const, address: OWN_RELAY },
  ];

  it("gives the record addresses, dynamic and the allowed routes", () => {
    expect(peerAddresses(["tcp://192.0.2.10:22300"], routes, [own])).toEqual([
      "tcp://192.0.2.10:22300",
      "dynamic",
      OWN_RELAY,
    ]);
    expect(peerAddresses(["tcp://192.0.2.10:22300"], routes, [syncthing])).toEqual([
      "tcp://192.0.2.10:22300",
      "dynamic",
      routes[0]!.address,
    ]);
  });

  it("gives no route with Relay none, and dynamic for a record with no address", () => {
    expect(peerAddresses([], routes, [none])).toEqual(["dynamic"]);
    expect(peerAddresses(["tcp://192.0.2.10:22300", "dynamic"], routes, [])).toEqual([
      "tcp://192.0.2.10:22300",
      "dynamic",
    ]);
  });
});
