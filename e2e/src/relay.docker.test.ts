// The relay journey on 2 awd containers (e2e/compose.yaml with e2e/compose.relay.yaml; openspec
// sync-relay-discovery). The devices pair on the LAN. Each one selects the own relay. Then the test
// disconnects both from the LAN: a task syncs only through the relay. Each step writes one
// "EVIDENCE {json}" line to stdout.
import type { SyncStatusReply } from "@aw/client";
import type { PairingView } from "@aw/client/identity";
import type { SyncNetworkView } from "@aw/client/views";
import { execa } from "execa";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  aw,
  awJson,
  COMPOSE_FILE,
  exec,
  PROJECT,
  waitFor,
  WORKSPACE,
  type Device,
} from "./compose.ts";

const A: Device = "macbook-pro";
const B: Device = "ubuntu-01";
const OVERRIDE = fileURLToPath(new URL("../compose.relay.yaml", import.meta.url));
const TOKEN = "e2e-relay-token-5be81d";

function evidence(step: string, data: Record<string, unknown>): void {
  process.stdout.write(`EVIDENCE ${JSON.stringify({ step, ...data })}\n`);
}

/** `docker compose` with the relay override. */
async function composeRelay(args: string[], input?: string) {
  const result = await execa(
    "docker",
    ["compose", "-f", COMPOSE_FILE, "-f", OVERRIDE, "-p", PROJECT, ...args],
    { reject: false, ...(input === undefined ? {} : { input }) },
  );
  return { code: result.exitCode ?? 1, stdout: result.stdout, stderr: result.stderr };
}

/** Runs `aw <args>` in a device container with a text on stdin. */
async function awWithInput(device: Device, args: string[], input: string) {
  return composeRelay(["exec", "-T", device, "aw", ...args], input);
}

const status = (device: Device) => awJson<SyncStatusReply>(device, ["sync", "status"]);

/** A script for `node -e`: prints GET <path> of the engine REST API (the key of config.xml). */
const ENGINE_GET = `
const fs = require("node:fs");
const http = require("node:http");
const key = /<apikey>([^<]+)<\\/apikey>/.exec(fs.readFileSync("/aw/state/sync/config.xml", "utf8"))[1];
http.get({ socketPath: "/aw/state/run/sync.sock", path: process.argv[1], headers: { "X-API-Key": key } }, (res) => {
  res.pipe(process.stdout);
});
`;

/** The connection type of the engine of a device to a peer, from its REST API. */
async function connectionType(device: Device, peerSyncId: string): Promise<string | null> {
  const result = await exec(device, ["node", "-e", ENGINE_GET, "/rest/system/connections"]);
  if (result.code !== 0) return null;
  const connections = (
    JSON.parse(result.stdout) as {
      connections: Record<string, { connected: boolean; type?: string }>;
    }
  ).connections;
  const peer = connections[peerSyncId];
  return peer?.connected ? (peer.type ?? "") : null;
}

/** The time and the error of the last dial of an address by the engine of a device. */
async function lastDial(device: Device, address: string) {
  const result = await exec(device, ["node", "-e", ENGINE_GET, "/rest/system/status"]);
  if (result.code !== 0) return null;
  const { lastDialStatus } = JSON.parse(result.stdout) as {
    lastDialStatus: Record<string, { when: string; error: string | null }>;
  };
  return lastDialStatus[address] ?? null;
}

let relayAddress = "";

beforeAll(async () => {
  await composeRelay(["down", "-v", "--remove-orphans"]);
  const up = await composeRelay(["up", "-d", "--build"]);
  if (up.code !== 0) throw new Error(`docker compose up failed: ${up.stderr}`);
  for (const device of [A, B]) {
    await waitFor(
      async () => (await status(device)).engine === "running",
      60_000,
      `engine on ${device}`,
    );
  }
  // The relay prints its URI with its id: relay://0.0.0.0:22067/?id=<relay id>&...
  const id = await waitFor(
    async () =>
      /URI: relay:\/\/[^?]+\?id=([A-Z2-7-]{63})/.exec(
        (await composeRelay(["logs", "relay"])).stdout,
      )?.[1],
    60_000,
    "the relay id",
  );
  relayAddress = `relay://relay:22067/?id=${id}`;
}, 900_000);

afterAll(async () => {
  await composeRelay(["down", "-v", "--remove-orphans"]);
});

describe("sync through an own relay", () => {
  let idA = "";
  let idB = "";

  const relayConnection = () =>
    waitFor(
      async () => {
        const type = await connectionType(A, idB);
        return type?.startsWith("relay") ? type : null;
      },
      240_000,
      "a relay connection from A to B",
      2000,
    );

  /** Makes a task on B and waits for it on A. Returns its key. */
  async function syncTask(title: string): Promise<string> {
    const { task } = await awJson<{ task: { id: string; key: string } }>(B, [
      "task",
      "create",
      "--project",
      "demo-api",
      "--title",
      title,
      "--first-message",
      "This task syncs through the relay.",
    ]);
    await waitFor(
      async () =>
        (await exec(A, ["test", "-f", `${WORKSPACE}/tasks/${task.id}/task.yaml`])).code === 0,
      120_000,
      "the task of B on A",
      2000,
    );
    return task.key;
  }

  it("1. pairs ubuntu-01 with macbook-pro on the LAN", async () => {
    expect((await aw(A, ["workspace", "init", WORKSPACE, "--name", "demo"])).code).toBe(0);
    expect((await aw(A, ["project", "add", "demo-api"])).code).toBe(0);
    await waitFor(
      async () =>
        (await exec(A, ["test", "-f", `${WORKSPACE}/tasks/devices/${A}/device.yaml`])).code === 0,
      30_000,
      "the own record of A",
    );
    const offer = await awJson<PairingView>(A, ["device", "add", "--no-wait"]);
    const joined = await awJson<PairingView>(B, [
      "pair",
      offer.code!,
      "--path",
      WORKSPACE,
      "--no-wait",
    ]);
    await waitFor(
      async () =>
        (await aw(A, ["--json", "device", "approve", offer.id, joined.check_code!])).code === 0,
      60_000,
      "the approval of ubuntu-01",
      1000,
    );
    await waitFor(
      async () => (await status(A)).peers.find((p) => p.device === B && p.connected),
      120_000,
      "A connected to B",
    );
    // The join ends when ubuntu-01 has the workspace.
    await waitFor(
      async () => (await aw(B, ["sync", "relay"])).code === 0,
      120_000,
      "the workspace on B",
      1000,
    );
    const records = (await exec(A, ["sh", "-c", `cat ${WORKSPACE}/tasks/devices/*/device.yaml`]))
      .stdout;
    idA = /slug: macbook-pro[\s\S]*?sync_device_id: (\S+)/.exec(records)?.[1] ?? "";
    idB = /slug: ubuntu-01[\s\S]*?sync_device_id: (\S+)/.exec(records)?.[1] ?? "";
    expect(idA).toMatch(/^[A-Z2-7-]{63}$/);
    expect(idB).toMatch(/^[A-Z2-7-]{63}$/);
    evidence("paired", { a: A, b: B });
  });

  it("2. each device selects the own relay and publishes its route with no token", async () => {
    for (const device of [A, B]) {
      const set = await awWithInput(
        device,
        ["--json", "sync", "relay", "own", relayAddress],
        `${TOKEN}\n`,
      );
      expect(set.code, set.stderr).toBe(0);
      expect(set.stdout).not.toContain(TOKEN);
    }
    for (const device of [A, B]) {
      const view = await waitFor(
        async () => {
          const v = await awJson<SyncNetworkView>(device, ["sync", "relay"]);
          return v.routes.length > 0 ? v : null;
        },
        90_000,
        `the relay route of ${device}`,
      );
      expect(view.routes).toEqual([{ kind: "own", address: relayAddress }]);
      const file = await waitFor(
        async () => {
          const r = await exec(A, ["cat", `${WORKSPACE}/tasks/devices/${device}/routes.yaml`]);
          return r.code === 0 ? r.stdout : null;
        },
        60_000,
        `routes.yaml of ${device} on A`,
      );
      expect(file).not.toContain(TOKEN);
      expect(parse(file)).toMatchObject({ kind: "device-routes", slug: device });
      evidence("route", { device, routes: view.routes });
    }
    // No synced file and no AW file has the token. The engine keeps it in its own config.xml and
    // log (local files of the state folder): it needs it to join the relay.
    for (const device of [A, B]) {
      const grep = await exec(device, [
        "grep",
        "-rlF",
        "--",
        TOKEN,
        WORKSPACE,
        "/aw/state/config.yaml",
      ]);
      expect(grep.stdout.trim(), `files with the token on ${device}`).toBe("");
    }
  });

  it("3. syncs a task only through the relay when the devices leave the LAN", async () => {
    for (const device of [A, B]) {
      const name = `${PROJECT}-${device}-1`;
      const off = await execa("docker", ["network", "disconnect", `${PROJECT}_lan`, name], {
        reject: false,
      });
      expect(off.exitCode, off.stderr).toBe(0);
    }
    // Each engine dials the peer through the route of its routes file.
    for (const [device, peer] of [
      [A, idB],
      [B, idA],
    ] as const) {
      const addresses = await waitFor(
        async () => {
          const r = await exec(device, ["node", "-e", ENGINE_GET, `/rest/config/devices/${peer}`]);
          const list =
            r.code === 0 ? (JSON.parse(r.stdout) as { addresses: string[] }).addresses : [];
          return list.includes(relayAddress) ? list : null;
        },
        120_000,
        `the relay route in the peer addresses on ${device}`,
        2000,
      );
      evidence("peer-addresses", {
        device,
        addresses: addresses.filter((a) => !a.startsWith("tcp://")),
      });
    }
    // A link that goes away gives no TCP reset: the engine keeps the old connection until its
    // receive timeout. A pause and a resume close it, so the engine dials again.
    for (const device of [A, B]) {
      expect((await aw(device, ["sync", "pause"])).code).toBe(0);
      expect((await aw(device, ["sync", "resume"])).code).toBe(0);
    }
    const type = await relayConnection();
    evidence("relay-connection", { from: A, to: B, type });
    const key = await syncTask("Through the relay");
    evidence("task-through-relay", { task: key, type });
  });

  // Openspec sync-relay-reconnect: with the engine default, the next dial comes after 10 minutes.
  it("4. connects and syncs again after a restart of the relay", async () => {
    expect((await composeRelay(["stop", "-t", "1", "relay"])).code).toBe(0);
    for (const [device, peer] of [
      [A, idB],
      [B, idA],
    ] as const) {
      await waitFor(
        async () => (await connectionType(device, peer)) === null,
        30_000,
        `${device} lost the relay connection`,
      );
    }
    // The engines dial at once after the lost connection. The relay stays away for these dials.
    await new Promise((resolve) => setTimeout(resolve, 20_000));
    for (const device of [A, B]) {
      evidence("last-dial", { device, dial: await lastDial(device, relayAddress) });
    }
    expect((await composeRelay(["start", "relay"])).code).toBe(0);
    const started = Date.now();
    await relayConnection();
    evidence("relay-restart", { seconds: Math.round((Date.now() - started) / 1000) });
    await syncTask("After the relay restart");
  }, 600_000);
});
