// The Sources page (openspec inbox-topics, spec inbox-sources "Sources page"): one block for each
// topic with its projects and its channels as a vertical list, the read level, Remove, Start and
// Stop, the picker "Add channels", New topic, the topic settings, Delete topic, the items "Direct
// messages and groups" and "Mentions in other channels", and the older forms.
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { installBridge, PROJECT, renderApp, sessionHosts } from "../testing.tsx";
import { everyText, parseEvery, SourcesPage, suggested } from "./Sources.tsx";

afterEach(cleanup);

const ref = { event: "e1", dev: "macbook-pro", hlc: "2026-11-23T09:00:00.000Z#0000" };
const WEB = { ...PROJECT, slug: "web", name: "Web" };
const CONVERSATIONS = [
  { id: "ch-billing", name: "~billing", kind: "channel", last_message_at: null },
  { id: "ch-billing-ops", name: "~billing-ops", kind: "channel", last_message_at: null },
  { id: "ch-api", name: "~api-team", kind: "channel", last_message_at: null },
  { id: "dm-sam", name: "@sam.lee", kind: "direct", last_message_at: null },
];
const TRIAGE = {
  model: "haiku",
  every_min: 15,
  days: [1, 2, 3, 4, 5],
  from: "08:00",
  to: "20:00",
  instruction: "",
  paused: false,
};
const SESSION = {
  every_min: 15,
  days: [1, 2, 3, 4, 5],
  from: "08:00",
  to: "20:00",
  instruction: "",
  paused: false,
};
const SOURCE = {
  source: "mattermost",
  kind: "mattermost",
  name: "Mattermost",
  server_url: "https://chat.example.com",
  credential: "mattermost-alex",
  collector: "ubuntu-01",
  username: "alex",
  read_every_s: 60,
  channels: "selected",
  conversations: [],
  triage: TRIAGE,
  removed: false,
  configured: ref,
  run_requested: null,
};
const API = { id: "ch-api", name: "~api-team", kind: "channel", read: "tagged" };
const BILLING = { id: "ch-billing", name: "~billing", kind: "channel", read: "all" };
const topic = (id: string, name: string, more: Record<string, unknown>) => ({
  id,
  name,
  projects: [],
  channels: [],
  direct: false,
  mentions: false,
  session: { ...SESSION },
  ...more,
});
/** Billing (1 project) runs, API platform (2 projects) is stopped, Direct messages reads DMs. */
const PLAN = {
  topics: [
    topic("billing", "Billing", { projects: ["billing-api"], channels: [BILLING, API] }),
    topic("api-platform", "API platform", {
      projects: ["billing-api", "web"],
      channels: [API],
      session: { ...SESSION, paused: true },
    }),
    topic("direct", "Direct messages", { direct: true }),
  ],
};

const device = (slug: string, name: string, role: string) => ({
  slug,
  name,
  role,
  state: "valid",
  this_device: slug === "macbook-pro",
});
const DEVICES = [
  device("macbook-pro", "MacBook Pro", "local"),
  device("ubuntu-01", "Ubuntu", "remote"),
  device("pixel-9", "Pixel 9", "mobile"),
];

interface Topic {
  id: string;
  name: string;
  projects: string[];
  channels: { id: string; read: string }[];
  direct: boolean;
  mentions: boolean;
  session: typeof SESSION;
}
interface Body {
  topics: Topic[];
  server_url: string;
}

/** A bridge with a stored source that each save changes, and the bodies of the saves. */
function stored(
  start: Record<string, unknown> = PLAN,
  sessions: { topic: string; state: string; cause: string | null; [key: string]: unknown }[] = [],
  extra: Record<string, unknown> = {},
) {
  let value = { ...SOURCE, ...structuredClone(start) };
  let n = 1;
  const bodies: Body[] = [];
  installBridge({
    sources: () => [value],
    sourceStatus: () => ({
      source: "mattermost",
      collector: "ubuntu-01",
      health: {
        last_read_at: null,
        last_batch_at: null,
        waiting: 2,
        triage: "running",
        error: null,
        sessions: sessions.map((x) => ({ waiting: 0, last_batch_at: null, ...x })),
      },
      user: { id: "u1", username: "alex" },
    }),
    sourceConversations: () => CONVERSATIONS,
    credentials: () => [{ name: "mattermost-alex", added: null, imported_on: [] }],
    devices: () => DEVICES,
    sessionHosts: () => sessionHosts(),
    projects: () => [PROJECT, WEB],
    setSource: async (args: { body: Body }) => {
      // A slow save: a second change can come before the first one is back.
      await new Promise((r) => setTimeout(r, 20));
      bodies.push(args.body);
      n += 1;
      value = { ...value, ...structuredClone(args.body), configured: { ...ref, event: `e${n}` } };
      return value;
    },
    ...extra,
  });
  renderApp(<SourcesPage />, { route: "/w/:ws/sources", url: "/w/ws-1/sources" });
  return bodies;
}

const block = async (name: string) => screen.findByRole("region", { name });
const rowsOf = (region: HTMLElement) =>
  within(within(region).getByRole("list")).getAllByRole("listitem");
const pressed = (group: HTMLElement) =>
  within(group)
    .getAllByRole("button")
    .find((b) => b.getAttribute("aria-pressed") === "true")?.textContent;
const byId = (body: Body, id: string) => body.topics.find((t) => t.id === id)!;

describe("Sources page", () => {
  it("shows each topic with its projects, its state and its channels one per row", async () => {
    stored();
    expect(await screen.findByText("Connected as @alex")).toBeTruthy();
    const billing = await block("Billing");
    expect(within(billing).getByText("Running")).toBeTruthy();
    expect(within(billing).getByText("Billing API")).toBeTruthy();
    const rows = rowsOf(billing);
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("billing"),
      expect.stringContaining("api-team"),
    ]);
    expect(within(rows[1]!).getByText("Also in API platform")).toBeTruthy();
    expect(pressed(within(rows[0]!).getByRole("group", { name: "Read level of ~billing" }))).toBe(
      "All",
    );
    const api = await block("API platform");
    expect(within(api).getByText("Stopped")).toBeTruthy();
    expect(within(api).getByText("Billing API")).toBeTruthy();
    expect(within(api).getByText("Web")).toBeTruthy();
    const direct = await block("Direct messages");
    expect(within(direct).getByText("No project")).toBeTruthy();
    expect(rowsOf(direct).map((r) => r.textContent)).toEqual([
      expect.stringContaining("Direct messages and groups"),
    ]);
    // No model: the agent plugin selects it.
    expect(screen.queryByText(/haiku/)).toBeNull();
  });

  it("changes the read level of a channel in one topic only", async () => {
    const bodies = stored();
    const group = within(await block("Billing")).getByRole("group", {
      name: "Read level of ~api-team",
    });
    await userEvent.click(within(group).getByRole("button", { name: "All" }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(byId(bodies[0]!, "billing").channels.find((c) => c.id === "ch-api")?.read).toBe("all");
    expect(byId(bodies[0]!, "api-platform").channels[0]!.read).toBe("tagged");
  });

  it("keeps both changes when the person changes 2 channels quickly", async () => {
    const bodies = stored();
    const billing = await block("Billing");
    const level = (name: string, value: string) =>
      userEvent.click(
        within(within(billing).getByRole("group", { name: `Read level of ${name}` })).getByRole(
          "button",
          { name: value },
        ),
      );
    await level("~api-team", "All");
    await level("~billing", "Tagged");
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(byId(bodies[1]!, "billing").channels.map((c) => [c.id, c.read])).toEqual([
      ["ch-billing", "tagged"],
      ["ch-api", "all"],
    ]);
  });

  it("removes the last item: the block shows No session and Start is disabled", async () => {
    const bodies = stored();
    const direct = await block("Direct messages");
    await userEvent.click(
      within(direct).getByRole("button", {
        name: "Remove Direct messages and groups from Direct messages",
      }),
    );
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(byId(bodies[0]!, "direct").direct).toBe(false);
    await waitFor(() => expect(within(direct).getByText("No session")).toBeTruthy());
    expect(within(direct).getByRole("button", { name: "Start" }).hasAttribute("disabled")).toBe(
      true,
    );
  });

  it("starts and stops a session", async () => {
    const bodies = stored();
    await userEvent.click(
      within(await block("API platform")).getByRole("button", { name: "Start" }),
    );
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(byId(bodies[0]!, "api-platform").session.paused).toBe(false);
    await userEvent.click(within(await block("Billing")).getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(byId(bodies[1]!, "billing").session.paused).toBe(true);
  });

  // Openspec agent-session-link: a session that stopped by itself waits for a person Resume.
  it("shows a session that stopped by itself with its cause, and resumes it on Resume session", async () => {
    const resumed: unknown[] = [];
    const bodies = stored(
      PLAN,
      [{ topic: "billing", state: "crashed", cause: "The agent process of the session exited" }],
      {
        inboxResumeTopic: (args: unknown) => {
          resumed.push(args);
          return { request: "r1" };
        },
      },
    );
    const billing = await block("Billing");
    await within(billing).findByText("Session stopped: The agent process of the session exited");
    expect(within(billing).getByText("Stopped")).toBeTruthy();
    await userEvent.click(within(billing).getByRole("button", { name: "Resume session" }));
    await waitFor(() =>
      expect(resumed).toEqual([{ ws: "ws-1", source: "mattermost", topic: "billing" }]),
    );
    // Resume writes no configuration; the other topics show no Resume.
    expect(bodies).toEqual([]);
    expect(
      within(await block("Direct messages")).queryByRole("button", { name: "Resume session" }),
    ).toBeNull();
  });

  it("adds a topic with 2 projects and the mentions, stopped, with the schedule of the source", async () => {
    const bodies = stored();
    await userEvent.click(await screen.findByRole("button", { name: "New topic" }));
    const dialog = await screen.findByRole("dialog", { name: "New topic" });
    expect(within(dialog).getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(
      true,
    );
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Name" }), "Releases");
    const projects = within(dialog).getByRole("group", { name: "Projects" });
    await userEvent.click(within(projects).getByRole("checkbox", { name: "Billing API" }));
    await userEvent.click(within(projects).getByRole("checkbox", { name: "Web" }));
    await userEvent.click(
      within(within(dialog).getByRole("group", { name: "Also read" })).getByRole("checkbox", {
        name: "Mentions in other channels",
      }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(byId(bodies[0]!, "releases")).toEqual({
      id: "releases",
      name: "Releases",
      projects: ["billing-api", "web"],
      channels: [],
      direct: false,
      mentions: true,
      session: { ...SESSION, paused: true },
    });
    const releases = await block("Releases");
    expect(within(releases).getByText("Stopped")).toBeTruthy();
  });

  it("changes the settings of a topic and keeps its state, then deletes it", async () => {
    const bodies = stored();
    await userEvent.click(
      within(await block("API platform")).getByRole("button", { name: "Settings of API platform" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Topic · API platform" });
    const every = within(dialog).getByRole("textbox", { name: "Every" });
    expect((every as HTMLInputElement).value).toBe("15m");
    await userEvent.clear(every);
    await userEvent.type(every, "1h30m");
    await userEvent.click(
      within(within(dialog).getByRole("group", { name: "Projects" })).getByRole("checkbox", {
        name: "Web",
      }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(byId(bodies[0]!, "api-platform")).toMatchObject({
      projects: ["billing-api"],
      session: { every_min: 90, paused: true },
    });
    expect(byId(bodies[0]!, "billing").session.every_min).toBe(15);
    await userEvent.click(
      within(await block("API platform")).getByRole("button", { name: "Settings of API platform" }),
    );
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete topic" }),
    );
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]!.topics.map((t) => t.id)).toEqual(["billing", "direct"]);
  });

  // Openspec inbox-topic-agent: the computer and the agent.
  const settings = async (name: string) => {
    await userEvent.click(
      within(await block(name)).getByRole("button", { name: `Settings of ${name}` }),
    );
    return screen.findByRole("dialog", { name: `Topic · ${name}` });
  };
  const choose = async (dialog: HTMLElement, label: string, option: string) => {
    await userEvent.click(within(dialog).getByRole("combobox", { name: label }));
    await userEvent.click(await screen.findByRole("option", { name: option }));
  };
  const save = (dialog: HTMLElement) => within(dialog).getByRole("button", { name: "Save" });

  it("goes back to tmux with the cause when the computer of a topic has no Orca", async () => {
    stored();
    const dialog = await settings("API platform");
    await choose(dialog, "Device", "ubuntu-01");
    const radio = (name: string) => within(dialog).getByRole<HTMLInputElement>("radio", { name });
    await userEvent.click(radio("Orca"));
    expect(await within(dialog).findByText("Orca is not available on ubuntu-01.")).toBeTruthy();
    expect(radio("tmux").checked).toBe(true);
    expect(save(dialog).hasAttribute("disabled")).toBe(false);
  });

  it("saves a topic with the session choices of a task, and shows its computer in the block", async () => {
    const bodies = stored();
    const dialog = await settings("API platform");
    await userEvent.click(within(dialog).getByRole("combobox", { name: "Device" }));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual([
      "macbook-pro",
      "ubuntu-01",
    ]);
    await userEvent.click(screen.getByRole("option", { name: "macbook-pro" }));
    // The label has no device name: an info icon explains the field.
    const folder = within(dialog).getByRole("textbox", { name: "Folder" });
    expect(within(dialog).getByLabelText(/^The folder on the selected device/)).toBeTruthy();
    expect(save(dialog).hasAttribute("disabled")).toBe(false);
    await userEvent.type(folder, "reviews");
    expect(save(dialog).hasAttribute("disabled")).toBe(true);
    await userEvent.clear(folder);
    await userEvent.type(folder, "/work/reviews");
    await userEvent.click(within(dialog).getByRole("radio", { name: "Orca" }));
    // The default is the same as in New task, with the warning about the messages.
    expect(within(dialog).getByRole("combobox", { name: "Permissions" }).textContent).toBe(
      "Skip permissions",
    );
    expect(within(dialog).getByText(/Other people write the messages/)).toBeTruthy();
    await choose(dialog, "Permissions", "Default");
    expect(within(dialog).queryByText(/Other people write the messages/)).toBeNull();
    await choose(dialog, "Model", "sonnet");
    const limit = within(dialog).getByRole("textbox", { name: "Time limit of a batch" });
    expect((limit as HTMLInputElement).value).toBe("10m");
    await userEvent.clear(limit);
    await userEvent.type(limit, "45m");
    await userEvent.click(save(dialog));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(byId(bodies[0]!, "api-platform").session).toEqual({
      ...SESSION,
      paused: true,
      device: "macbook-pro",
      folder: "/work/reviews",
      host: "orca",
      permission_mode: "default",
      agent_options: { model: "sonnet" },
      batch_limit_min: 45,
    });
    const api = await block("API platform");
    expect(await within(api).findByText(/every 15m · macbook-pro/)).toBeTruthy();
  });

  it("writes no choice that nobody made, and no empty folder", async () => {
    const bodies = stored({
      topics: [
        topic("billing", "Billing", {
          direct: true,
          session: {
            ...SESSION,
            folder: "/work/reviews",
            batch_limit_min: 45,
          },
        }),
        topic("direct", "Direct messages", { direct: true }),
      ],
    });
    let dialog = await settings("Direct messages");
    expect(within(dialog).getByRole("combobox", { name: "Model" }).textContent).toBe("Default");
    // A person who goes back to the default stores no option.
    await choose(dialog, "Model", "sonnet");
    await choose(dialog, "Model", "Default");
    await userEvent.click(save(dialog));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(byId(bodies[0]!, "direct").session).toEqual(SESSION);
    dialog = await settings("Billing");
    await userEvent.clear(within(dialog).getByRole("textbox", { name: "Folder" }));
    // The default limit is not stored, also when the person types it.
    const limit = within(dialog).getByRole("textbox", { name: "Time limit of a batch" });
    await userEvent.clear(limit);
    await userEvent.type(limit, "10m");
    await userEvent.click(save(dialog));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(byId(bodies[1]!, "billing").session).toEqual(SESSION);
  });

  it("warns when messages wait on the old computer", async () => {
    stored(PLAN, [{ topic: "billing", state: "running", cause: null, waiting: 3 }]);
    await within(await block("Billing")).findByText("Running");
    await screen.findByText(/2 messages wait/);
    const dialog = await settings("Billing");
    expect(within(dialog).queryByText(/messages wait on/)).toBeNull();
    await choose(dialog, "Device", "macbook-pro");
    expect(within(dialog).getByText(/3 messages wait on ubuntu-01/)).toBeTruthy();
    await choose(dialog, "Device", "ubuntu-01");
    expect(within(dialog).queryByText(/messages wait on/)).toBeNull();
  });

  it("follows the collecting device when the person selects it", async () => {
    const bodies = stored({
      topics: [
        topic("direct", "Direct messages", {
          direct: true,
          session: { ...SESSION, device: "macbook-pro" },
        }),
      ],
    });
    const dialog = await settings("Direct messages");
    expect(within(dialog).getByRole("combobox", { name: "Device" }).textContent).toBe(
      "macbook-pro",
    );
    await choose(dialog, "Device", "ubuntu-01");
    await userEvent.click(save(dialog));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(byId(bodies[0]!, "direct").session).toEqual(SESSION);
  });

  it("keeps the saved device and host that no computer reports", async () => {
    const session = {
      ...SESSION,
      device: "mac-mini-lab",
      folder: "/work/reviews",
      host: "orca" as const,
    };
    // No health of a device: the offer has tmux only.
    const bodies = stored(
      { topics: [topic("direct", "Direct messages", { direct: true, session })] },
      [],
      { sessionHosts: () => ({ devices: [] }) },
    );
    const dialog = await settings("Direct messages");
    expect(within(dialog).getByRole("combobox", { name: "Device" }).textContent).toBe(
      "mac-mini-lab",
    );
    const orca = within(dialog).getByRole("radio", { name: "Orca" });
    expect((orca as HTMLInputElement).checked).toBe(true);
    await userEvent.click(save(dialog));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(byId(bodies[0]!, "direct").session).toEqual(session);
  });

  it("shows the running turn with its time, and why the session runs in another way", async () => {
    const working_since = "2026-11-23T09:47:55.000Z";
    const notice = "Orca is off on ubuntu-01, so the session runs in tmux";
    stored(PLAN, [
      { topic: "billing", state: "running", cause: null, working_since, notice },
      { topic: "direct", state: "waiting", cause: "The agent did not end the batch in 10 min." },
    ]);
    const billing = await block("Billing");
    expect(await within(billing).findByText("Working 12m")).toBeTruthy();
    expect(within(billing).getByText(notice)).toBeTruthy();
    expect(
      within(await block("Direct messages")).getByText(
        "The agent did not end the batch in 10 min.",
      ),
    ).toBeTruthy();
  });

  it("adds the channels that the search finds, with the header checkbox", async () => {
    const bodies = stored({ topics: [topic("billing", "Billing", { projects: ["billing-api"] })] });
    const billing = await block("Billing");
    expect(within(billing).getByText("No session")).toBeTruthy();
    await userEvent.click(within(billing).getByRole("button", { name: "Add channels" }));
    const dialog = await screen.findByRole("dialog", { name: /Add channels/ });
    await userEvent.type(
      within(dialog).getByRole("textbox", { name: "Search the channels" }),
      "bill",
    );
    await waitFor(() => expect(within(dialog).queryByText("api-team")).toBeNull());
    expect(within(dialog).getByRole("button", { name: "Add" }).hasAttribute("disabled")).toBe(true);
    await userEvent.click(
      within(dialog).getByRole("checkbox", { name: "Select the shown channels" }),
    );
    expect(within(dialog).getByText("Selected 2")).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(byId(bodies[0]!, "billing").channels.map((c) => [c.id, c.read])).toEqual([
      ["ch-billing", "all"],
      ["ch-billing-ops", "all"],
    ]);
    await waitFor(() =>
      expect(rowsOf(billing).map((r) => r.textContent)).toEqual([
        expect.stringContaining("billing"),
        expect.stringContaining("billing-ops"),
      ]),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows a channel of the topic as checked and adds only the new ones", async () => {
    const bodies = stored();
    await userEvent.click(
      within(await block("Billing")).getByRole("button", { name: "Add channels" }),
    );
    const dialog = await screen.findByRole("dialog", { name: /Add channels/ });
    await userEvent.click(within(dialog).getByText(/^All \d/));
    const there = within(dialog).getByRole("checkbox", { name: "Select ~billing" });
    expect((there as HTMLInputElement).checked).toBe(true);
    expect(there.hasAttribute("disabled")).toBe(true);
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Select ~billing-ops" }));
    await userEvent.click(
      within(
        within(dialog).getByRole("group", { name: "Read level of the new channels" }),
      ).getByRole("button", { name: "Tagged" }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(byId(bodies[0]!, "billing").channels.map((c) => [c.id, c.read])).toEqual([
      ["ch-billing", "all"],
      ["ch-api", "tagged"],
      ["ch-billing-ops", "tagged"],
    ]);
  });

  it("shows the no-result state of the search, and clears it", async () => {
    stored();
    await userEvent.click(
      within(await block("Billing")).getByRole("button", { name: "Add channels" }),
    );
    const dialog = await screen.findByRole("dialog", { name: /Add channels/ });
    const search = within(dialog).getByRole("textbox", { name: "Search the channels" });
    await userEvent.type(search, "zzz");
    expect(await within(dialog).findByText("No channel matches “zzz”.")).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Clear the search" }));
    expect((search as HTMLInputElement).value).toBe("");
  });

  it("shows the topics of the first form and writes them at the first change", async () => {
    const bodies = stored({
      conversations: [
        { id: "ch-billing", name: "~billing", kind: "channel", read: "all", projects: ["web"] },
        { id: "dm-sam", name: "@sam.lee", kind: "direct", read: "all", projects: [] },
      ],
    });
    const web = await block("web");
    expect(rowsOf(web)).toHaveLength(1);
    const direct = await block("Direct messages");
    expect(rowsOf(direct).map((r) => r.textContent)).toEqual([
      expect.stringContaining("Direct messages and groups"),
      expect.stringContaining("@sam.lee"),
    ]);
    await userEvent.click(within(web).getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]!.topics.map((t) => [t.id, t.projects, t.session.paused])).toEqual([
      ["web", ["web"], true],
      ["direct", [], false],
    ]);
    expect(bodies[0]!.topics[0]!.session).not.toHaveProperty("model");
  });

  it("shows the topics of the form of an earlier build", async () => {
    stored({
      projects: [
        {
          project: "billing-api",
          channels: [BILLING],
          session: { ...TRIAGE, model: "sonnet", paused: true },
        },
      ],
      no_project: { direct: false, mentions: true, session: TRIAGE },
    });
    const billing = await block("billing-api");
    expect(within(billing).getByText("Stopped")).toBeTruthy();
    // The project tag shows the name of the project when the projects have loaded.
    expect(await within(billing).findByText("Billing API")).toBeTruthy();
    const direct = await block("Direct messages");
    expect(rowsOf(direct).map((r) => r.textContent)).toEqual([
      expect.stringContaining("Mentions in other channels"),
    ]);
  });

  it("shows one Mattermost box after a save of the server, and keeps the topics", async () => {
    const bodies = stored();
    const server = await screen.findByRole("textbox", { name: /Server/ });
    await userEvent.clear(server);
    await userEvent.type(server, "https://chat2.example.com");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    await waitFor(() =>
      expect(screen.getByRole<HTMLInputElement>("textbox", { name: /Server/ }).value).toBe(
        "https://chat2.example.com",
      ),
    );
    expect(screen.getAllByRole("textbox", { name: /Server/ })).toHaveLength(1);
    expect(bodies[0]!.topics).toHaveLength(3);
  });

  // Spec inbox-sources "Remove a source".
  it("removes the source after a confirm, and shows the Connect form", async () => {
    const bodies = stored();
    await userEvent.click(await screen.findByRole("button", { name: "Remove source" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove Mattermost?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(bodies).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Remove source" }));
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove" }),
    );
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ removed: true, credential: "mattermost-alex" });
    expect(await screen.findByRole("button", { name: "Connect" })).toBeTruthy();
    expect(screen.queryByText("Topics")).toBeNull();
  });

  it("connects with this computer as the collecting device when the devices load late", async () => {
    const call = installBridge({
      sources: () => [],
      credentials: () => [{ name: "mattermost-alex", added: null, imported_on: [] }],
      // The device list comes later than the first show of the form.
      devices: async () => {
        await new Promise((r) => setTimeout(r, 100));
        return [
          {
            slug: "macbook-pro",
            name: "MacBook Pro",
            role: "local",
            state: "valid",
            this_device: true,
          },
        ];
      },
      projects: () => [PROJECT],
      setSource: () => SOURCE,
    });
    renderApp(<SourcesPage />, { route: "/w/:ws/sources", url: "/w/ws-1/sources" });
    await screen.findByRole("button", { name: "Connect" });
    await userEvent.type(screen.getByRole("textbox", { name: /Server/ }), "chat.example.com");
    await userEvent.click(screen.getByRole("combobox", { name: /Token/ }));
    await userEvent.click(await screen.findByRole("option", { name: "mattermost-alex" }));
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: /Collects on/ }).textContent).toContain(
        "MacBook Pro",
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(call.mock.calls.some(([m]) => m === "setSource")).toBe(true));
    const args = call.mock.calls.find(([m]) => m === "setSource")![1] as {
      body: { collector: string | null };
    };
    expect(args.body.collector).toBe("macbook-pro");
  });
});

describe("suggested", () => {
  it("gives the channels with a word of the topic or its projects, else the newest ones", () => {
    const channels = CONVERSATIONS.filter((c) => c.kind === "channel");
    expect(
      suggested(channels, { name: "Money", projects: ["billing-api"] }).map((c) => c.name),
    ).toEqual(["~billing", "~billing-ops"]);
    expect(suggested(channels, { name: "Infra", projects: [] })).toHaveLength(3);
  });
});

describe("parseEvery", () => {
  it.each([
    ["15", 15],
    ["15m", 15],
    ["15 min", 15],
    ["2h", 120],
    ["1h30m", 90],
    ["24h", 1440],
    ["0m", null],
    ["25h", null],
    ["soon", null],
    ["", null],
  ])("%s is %s", (text, minutes) => {
    expect(parseEvery(text)).toBe(minutes);
  });

  it("writes the text back", () => {
    expect([15, 60, 90].map(everyText)).toEqual(["15m", "1h", "1h30m"]);
  });
});
