// Component tests of the Relay and Discovery rows and dialogs (openspec sync-relay-discovery).
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { SyncNetworkView } from "../../../shared/channels.ts";
import { FakeCallError, installBridge, NETWORK, renderApp } from "../testing.tsx";
import { DevicesPage } from "./Devices.tsx";
import { NetworkRows, newRelayToken } from "./SyncNetwork.tsx";

afterEach(cleanup);

const RELAY =
  "relay://203.0.113.10:22067/?id=AAAAAAA-BBBBBBB-CCCCCCC-DDDDDDD-EEEEEEE-FFFFFFF-GGGGGGG-HHHHHHH";
const DISCOVERY =
  "https://203.0.113.10:8443/?id=HHHHHHH-GGGGGGG-FFFFFFF-EEEEEEE-DDDDDDD-CCCCCCC-BBBBBBB-AAAAAAA";

function argsOf(call: ReturnType<typeof installBridge>, method: string) {
  return call.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
}

function view(overrides: Partial<SyncNetworkView> = {}): SyncNetworkView {
  return { ...NETWORK, ...overrides };
}

const renderRows = () => renderApp(<NetworkRows ws="ws-1" />);

async function openDialog(row: "Relay" | "Discovery") {
  const group = await screen.findByRole("group", { name: row });
  await userEvent.click(within(group).getByRole("button", { name: "Change" }));
  return screen.findByRole("dialog", { name: row });
}

describe("Network rows", () => {
  it("shows None for both choices and the same network line", async () => {
    installBridge({ syncNetwork: () => view() });
    renderRows();
    const relay = await screen.findByRole("group", { name: "Relay" });
    expect(within(relay).getByText("None")).toBeTruthy();
    expect(within(screen.getByRole("group", { name: "Discovery" })).getByText("None")).toBeTruthy();
    expect(screen.getByText("Only devices on the same network sync.")).toBeTruthy();
    expect(screen.queryByText(/AW_SYNC_COMMUNITY/)).toBeNull();
  });

  it("shows no same network line when only the relay is None", async () => {
    installBridge({
      syncNetwork: () => view({ discovery: { choice: "syncthing", address: null } }),
    });
    renderRows();
    const discovery = await screen.findByRole("group", { name: "Discovery" });
    expect(within(discovery).getByText("Syncthing discovery")).toBeTruthy();
    expect(screen.queryByText("Only devices on the same network sync.")).toBeNull();
  });

  it("shows Syncthing relays and Syncthing discovery, with no same network line", async () => {
    installBridge({
      syncNetwork: () =>
        view({
          relay: { choice: "syncthing", address: null, token_set: false },
          discovery: { choice: "syncthing", address: null },
        }),
    });
    renderRows();
    const relay = await screen.findByRole("group", { name: "Relay" });
    expect(within(relay).getByText("Syncthing relays")).toBeTruthy();
    const discovery = screen.getByRole("group", { name: "Discovery" });
    expect(within(discovery).getByText("Syncthing discovery")).toBeTruthy();
    expect(screen.queryByText("Only devices on the same network sync.")).toBeNull();
  });

  it("shows the own relay and the own discovery server with their addresses", async () => {
    installBridge({
      syncNetwork: () =>
        view({
          relay: { choice: "own", address: RELAY, token_set: true },
          discovery: { choice: "own", address: DISCOVERY },
          env_override: true,
        }),
    });
    renderRows();
    const relay = await screen.findByRole("group", { name: "Relay" });
    expect(within(relay).getByText(/Own relay/)).toBeTruthy();
    expect(within(relay).getByText(RELAY)).toBeTruthy();
    const discovery = screen.getByRole("group", { name: "Discovery" });
    expect(within(discovery).getByText(/Own discovery server/)).toBeTruthy();
    expect(within(discovery).getByText(DISCOVERY)).toBeTruthy();
    expect(
      screen.getByText("AW_SYNC_COMMUNITY=off: this device uses no Syncthing server."),
    ).toBeTruthy();
  });

  it("shows the relay state: not listening, then each route", async () => {
    let routes: SyncNetworkView["routes"] = [];
    installBridge({
      syncNetwork: () =>
        view({ relay: { choice: "own", address: RELAY, token_set: true }, routes }),
    });
    const first = renderRows();
    const state = await screen.findByRole("group", { name: "Relay state" });
    expect(within(state).getByText("Not listening yet")).toBeTruthy();
    first.unmount();
    routes = [{ kind: "own", address: RELAY }];
    renderRows();
    const joined = await screen.findByRole("group", { name: "Relay state" });
    expect(within(joined).getByText(/Listening:/)).toBeTruthy();
    expect(within(joined).getByText(RELAY)).toBeTruthy();
    expect(within(joined).queryByText("Not listening yet")).toBeNull();
  });

  it("shows no relay state when the relay is None", async () => {
    installBridge({ syncNetwork: () => view({ routes: [{ kind: "own", address: RELAY }] }) });
    renderRows();
    await screen.findByRole("group", { name: "Relay" });
    expect(screen.queryByRole("group", { name: "Relay state" })).toBeNull();
  });

  it("shows the rows above the device cards of the Devices page", async () => {
    installBridge({
      devices: () => [],
      syncNetwork: () => view({ relay: { choice: "own", address: RELAY, token_set: true } }),
    });
    renderApp(<DevicesPage />, { route: "/w/:ws/devices", url: "/w/ws-1/devices" });
    const relay = await screen.findByRole("group", { name: "Relay" });
    expect(within(relay).getByText(RELAY)).toBeTruthy();
    const empty = screen.getByText("No device record yet");
    expect(relay.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("Relay dialog", () => {
  it("makes a 43-character base64url token", () => {
    const a = newRelayToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newRelayToken()).not.toBe(a);
  });

  it("puts the same new token into the Token field and the command", async () => {
    installBridge({ syncNetwork: () => view() });
    renderRows();
    const dialog = await openDialog("Relay");
    expect(within(dialog).getByText(/never sees file contents/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("radio", { name: /^Own relay/ }));
    const token = within(dialog).getByLabelText<HTMLInputElement>("Token").value;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    await userEvent.click(within(dialog).getByRole("button", { name: "Run your own relay" }));
    const command = within(dialog).getByLabelText("Relay command").textContent;
    expect(command).toContain(`-pools="" \\\n  -token=${token}`);
    expect(command).toContain("syncthing/relaysrv:2.1.7");
    // A new token goes into the field and the command too.
    await userEvent.click(within(dialog).getByRole("button", { name: "New token" }));
    const next = within(dialog).getByLabelText<HTMLInputElement>("Token").value;
    expect(next).not.toBe(token);
    expect(within(dialog).getByLabelText("Relay command").textContent).toContain(`-token=${next}`);
  });

  it("sends the address and the token of the own relay", async () => {
    const call = installBridge({
      syncNetwork: () => view(),
      setSyncNetwork: () =>
        view({ relay: { choice: "own", address: RELAY, token_set: true }, applied: "now" }),
    });
    renderRows();
    const dialog = await openDialog("Relay");
    await userEvent.click(within(dialog).getByRole("radio", { name: /^Own relay/ }));
    await userEvent.type(within(dialog).getByLabelText("Address"), RELAY);
    const token = within(dialog).getByLabelText<HTMLInputElement>("Token").value;
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(argsOf(call, "setSyncNetwork")).toEqual([
        { workspace: "ws-1", body: { relay: { choice: "own", address: RELAY, token } } },
      ]),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the stored token when the person does not change the field", async () => {
    const call = installBridge({
      syncNetwork: () => view({ relay: { choice: "own", address: RELAY, token_set: true } }),
      setSyncNetwork: () => view({ relay: { choice: "own", address: RELAY, token_set: true } }),
    });
    renderRows();
    const dialog = await openDialog("Relay");
    expect(within(dialog).getByLabelText<HTMLInputElement>("Token").value).toBe("");
    expect(
      within(dialog).getByText("A token is stored. Type a new token to replace it."),
    ).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(argsOf(call, "setSyncNetwork")).toEqual([
        { workspace: "ws-1", body: { relay: { choice: "own", address: RELAY } } },
      ]),
    );
  });

  it("sends only the choice for Syncthing relays", async () => {
    const call = installBridge({
      syncNetwork: () => view(),
      setSyncNetwork: () =>
        view({ relay: { choice: "syncthing", address: null, token_set: false } }),
    });
    renderRows();
    const dialog = await openDialog("Relay");
    await userEvent.click(within(dialog).getByRole("radio", { name: /^Syncthing relays/ }));
    expect(within(dialog).queryByLabelText("Token")).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(argsOf(call, "setSyncNetwork")).toEqual([
        { workspace: "ws-1", body: { relay: { choice: "syncthing" } } },
      ]),
    );
  });

  it("shows the message of awd on a bad address and stays open", async () => {
    installBridge({
      syncNetwork: () => view(),
      setSyncNetwork: () => {
        throw new FakeCallError(
          "bad_input",
          "The relay address must be relay://<host>:<port>/?id=<device id>.",
          400,
        );
      },
    });
    renderRows();
    const dialog = await openDialog("Relay");
    await userEvent.click(within(dialog).getByRole("radio", { name: /^Own relay/ }));
    await userEvent.type(within(dialog).getByLabelText("Address"), "https://203.0.113.10:22067");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText(/must be relay:\/\//)).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Relay" })).toBeTruthy();
  });
});

describe("Discovery dialog", () => {
  it("sends the address of the own discovery server", async () => {
    const call = installBridge({
      syncNetwork: () => view(),
      setSyncNetwork: () => view({ discovery: { choice: "own", address: DISCOVERY } }),
    });
    renderRows();
    const dialog = await openDialog("Discovery");
    expect(within(dialog).getByText(/never sees file contents/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("radio", { name: /^Own discovery server/ }));
    expect(within(dialog).queryByLabelText("Token")).toBeNull();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Run your own discovery server" }),
    );
    expect(within(dialog).getByLabelText("Discovery command").textContent).toContain(
      "syncthing/discosrv:2.1.7",
    );
    await userEvent.type(within(dialog).getByLabelText("Address"), DISCOVERY);
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(argsOf(call, "setSyncNetwork")).toEqual([
        { workspace: "ws-1", body: { discovery: { choice: "own", address: DISCOVERY } } },
      ]),
    );
  });
});
