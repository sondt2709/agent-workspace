// The routes files of the Relay choice (openspec sync-relay-discovery, sync-network "Routes file"
// and "Relay routes of the peers"): this computer writes its own file, signed with its device key,
// and reads the file of a peer only with a valid signature of the key of its record.
import { fromBase64, newDeviceKey, signRoutes, verifyRoutes } from "@aw/identity";
import type { DeviceDocument } from "@aw/schema";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse, stringify } from "yaml";
import { startTestDaemon, type TestDaemon } from "../testing.ts";
import { routesOf } from "./network.ts";

const RELAY_ID = "AAAAAAA-BBBBBBB-CCCCCCC-DDDDDDD-EEEEEEE-FFFFFFF-GGGGGGG-HHHHHHH";
const OWN = `relay://203.0.113.10:22067/?id=${RELAY_ID}`;
const POOL = `relay://198.51.100.7:443/?id=${RELAY_ID}`;
const TOKEN = "test-relay-token-0001";

let d: TestDaemon | undefined;
afterEach(async () => {
  await d?.close();
  d = undefined;
});

describe("routesOf", () => {
  const routes = [
    { kind: "syncthing" as const, address: POOL },
    { kind: "own" as const, address: OWN },
    { kind: "own" as const, address: `relay://192.0.2.9:22067/?id=${RELAY_ID}` },
  ];
  it("gives the routes of the Relay choice of a workspace", () => {
    const none = { choice: "none" as const, address: null };
    expect(routesOf({ relay: none, discovery: none }, routes)).toEqual([]);
    expect(
      routesOf({ relay: { choice: "syncthing", address: null }, discovery: none }, routes),
    ).toEqual([routes[0]]);
    expect(routesOf({ relay: { choice: "own", address: OWN }, discovery: none }, routes)).toEqual([
      routes[1],
    ]);
  });
});

describe("routes files", () => {
  it("writes the own routes file with no token, signed with the device key", async () => {
    d = await startTestDaemon({ workspace: true });
    const daemon = d.server.daemon;
    await daemon.network.set(daemon.config.workspaces[0]!.id, {
      relay: { choice: "own", address: OWN, token: TOKEN },
    });
    // The engine of the test has no binary: give the routes that a joined relay gives.
    daemon.sync.relayRoutes = () =>
      Promise.resolve([
        { kind: "own", address: OWN },
        { kind: "syncthing", address: POOL },
      ]);
    await daemon.network.writeRoutes();
    const slug = daemon.config.device.slug;
    const path = join(d.folder, "tasks", "devices", slug, "routes.yaml");
    const text = await readFile(path, "utf8");
    expect(text).not.toContain(TOKEN);
    const raw = parse(text) as Record<string, unknown>;
    expect(raw).toMatchObject({
      kind: "device-routes",
      schema: 1,
      slug,
      seq: 1,
      relays: [{ kind: "own", address: OWN }],
    });
    expect(verifyRoutes(raw, fromBase64(daemon.identity.device.ed25519))).toBe(true);

    // The same routes again: no new file. Other routes: seq 2.
    await daemon.network.writeRoutes();
    expect((parse(await readFile(path, "utf8")) as { seq: number }).seq).toBe(1);
    await daemon.network.set(daemon.config.workspaces[0]!.id, { relay: { choice: "syncthing" } });
    await daemon.network.writeRoutes();
    expect(parse(await readFile(path, "utf8"))).toMatchObject({
      seq: 2,
      relays: [{ kind: "syncthing", address: POOL }],
    });
  });

  it("gives a peer only the routes of a file with a valid signature of its record key", async () => {
    d = await startTestDaemon({ workspace: true });
    const daemon = d.server.daemon;
    const ws = daemon.config.workspaces[0]!.id;
    const service = daemon.workspace(ws);
    const peerKey = await newDeviceKey();
    const otherKey = await newDeviceKey();
    const record = {
      slug: "ubuntu-01",
      keys: { ed25519: peerKey.ed25519, x25519: peerKey.x25519 },
      addresses: ["tcp://192.0.2.10:22300"],
    } as DeviceDocument;
    const folder = join(d.folder, "tasks", "devices", "ubuntu-01");
    await mkdir(folder, { recursive: true });
    const fields = {
      kind: "device-routes",
      schema: 1,
      slug: "ubuntu-01",
      seq: 1,
      relays: [{ kind: "own", address: OWN }],
      updated_at: "2026-11-29T12:00:00.000Z",
    };
    const write = (value: unknown) => writeFile(join(folder, "routes.yaml"), stringify(value));

    await daemon.network.set(ws, { relay: { choice: "own", address: OWN, token: TOKEN } });
    // A forged file: signed with another key.
    await write(signRoutes(fields, fromBase64(otherKey.secret.ed25519)));
    expect(await daemon.network.peerAddresses(service, record)).toEqual([
      "tcp://192.0.2.10:22300",
      "dynamic",
    ]);
    // A valid file of the record key.
    await write(signRoutes(fields, fromBase64(peerKey.secret.ed25519)));
    expect(await daemon.network.peerAddresses(service, record)).toEqual([
      "tcp://192.0.2.10:22300",
      "dynamic",
      OWN,
    ]);
    // A later forged file keeps the last valid file.
    await write({ ...fields, relays: [], signature: "AAAA" });
    expect(await daemon.network.peerAddresses(service, record)).toContain(OWN);
    // Relay none on this device: no route.
    await daemon.network.set(ws, { relay: { choice: "none" } });
    expect(await daemon.network.peerAddresses(service, record)).toEqual([
      "tcp://192.0.2.10:22300",
      "dynamic",
    ]);
  });
});
