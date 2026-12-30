// The Inbox of the incoming messages (openspec inbox-mattermost, spec inbox-cards "Desktop Inbox"):
// the rows with the category icon, the filter bar, the card dialog with its keys, the task form
// with the required project, and the reply.
import { RUN_AGAIN_TEXT } from "@aw/client/inbox";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { InboxCard } from "../../../shared/channels.ts";
import {
  cardsByState,
  CHOICES,
  installBridge,
  PROJECT,
  renderApp,
  type Handlers,
} from "../testing.tsx";
import { Inbox } from "./Inbox.tsx";

afterEach(cleanup);

const ref = { event: "e", dev: "ubuntu-01", hlc: "2026-11-23T09:00:00.000Z#0000" };

function card(overrides: Partial<InboxCard>): InboxCard {
  return {
    card: "c1",
    source: "mattermost",
    conversation: { id: "dm-lan", name: "@lan.pham", kind: "direct" },
    thread: null,
    project: null,
    category: "question",
    urgency: "normal",
    title: "Which Node version runs on staging?",
    summary: "Minh asks for the Node version.",
    task: null,
    answer: { text: "Staging runs Node 26.", from: ".nvmrc" },
    messages: [
      {
        id: "m1",
        author: "minh.tran",
        at: "2026-11-23T09:57:00.000Z",
        text: "Which Node version do we run on staging now?",
        url: "https://chat.example.com/acme/pl/m1",
        quote: null,
      },
    ],
    last_message_at: "2026-11-23T09:57:00.000Z",
    read: false,
    done: false,
    added: ref,
    updated_hlc: ref.hlc,
    chat: [],
    replies: [],
    tasks: [],
    topic: null,
    invalid: null,
    ...overrides,
  };
}

const QUESTION = card({});
const ACTION = card({
  card: "c2",
  category: "action",
  urgency: "high",
  title: "Invoice CSV export fails with error 500",
  conversation: { id: "ch-billing", name: "~billing", kind: "channel" },
  project: null,
  answer: null,
  task: { title: "Fix the CSV export", project: null, first_message: "Fix the error 500." },
  last_message_at: "2026-11-23T09:20:00.000Z",
});
const INFO = card({
  card: "c3",
  category: "info",
  urgency: "low",
  title: "Two approvals for each PR",
  project: "billing-api",
  answer: null,
  read: true,
  last_message_at: "2026-11-23T08:00:00.000Z",
});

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
  triage: {
    model: "haiku",
    every_min: 15,
    days: [1, 2, 3, 4, 5],
    from: "08:00",
    to: "20:00",
    instruction: "",
    paused: false,
  },
  removed: false,
  configured: ref,
  run_requested: null,
};

function show(
  handlers: Handlers = {},
  url = "/w/ws-1/inbox",
  cards: InboxCard[] = [QUESTION, ACTION, INFO],
) {
  const call = installBridge({
    inboxCards: cardsByState(() => cards),
    sources: () => [SOURCE],
    sourceStatus: () => ({
      source: "mattermost",
      collector: "ubuntu-01",
      health: null,
      user: null,
    }),
    projects: () => [PROJECT],
    devices: () => [],
    setCardState: (args: { card: string }) => cards.find((c) => c.card === args.card),
    ...handlers,
  });
  const app = renderApp(<Inbox />, { route: "/w/:ws/inbox", url });
  return { call, ...app };
}

const rows = async () =>
  (await screen.findAllByRole("button", { name: /^(Action|Question|Info): / })).map((b) =>
    b.getAttribute("aria-label"),
  );

describe("Inbox list", () => {
  it("sorts the open cards by urgency, with the category as an icon label", async () => {
    show();
    expect(await rows()).toEqual([
      "Action: Invoice CSV export fails with error 500, unread",
      "Question: Which Node version runs on staging?, unread",
      "Info: Two approvals for each PR",
    ]);
    // Each category icon is one 24 × 24 box, so each title starts at the same place.
    for (const label of ["Action", "Question", "Info"]) {
      const icon = screen.getAllByRole("img", { name: label })[0]!;
      expect(getComputedStyle(icon).width).toBe("24px");
      expect(getComputedStyle(icon).height).toBe("24px");
    }
  });

  it("filters by category, by No project, and by unread", async () => {
    const { router } = show();
    await rows();
    await userEvent.click(screen.getByRole("button", { name: "Question 1" }));
    expect(await rows()).toEqual(["Question: Which Node version runs on staging?, unread"]);
    expect(router.state.location.search).toBe("?cat=question");
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    await userEvent.click(screen.getByRole("button", { name: "Project" }));
    const menu = await screen.findByRole("menu", { name: "Projects" });
    await userEvent.click(within(menu).getByRole("menuitemcheckbox", { name: "Billing API" }));
    await userEvent.keyboard("{Escape}");
    await waitFor(async () => expect(await rows()).toEqual(["Info: Two approvals for each PR"]));
    await userEvent.click(screen.getByRole("button", { name: "Clear the project filter" }));
    await userEvent.click(screen.getByRole("button", { name: "Unread 2" }));
    await waitFor(async () => expect((await rows()).length).toBe(2));
  });

  it("shows No source yet with Add a source when no source and no card exist", async () => {
    installBridge({ inboxCards: () => [], sources: () => [] });
    const { router } = renderApp(<Inbox />, { route: "/w/:ws/inbox", url: "/w/ws-1/inbox" });
    await userEvent.click(await screen.findByRole("button", { name: "Add a source" }));
    expect(router.state.location.pathname).toBe("/w/ws-1/sources");
  });
});

// Openspec inbox-topic-agent: the topic of a card, the invalid cards and the unread counts.
describe("Topics and invalid cards", () => {
  const TOPICS = {
    ...SOURCE,
    topics: ["billing", "reviews"].map((id) => ({
      id,
      name: id === "billing" ? "Billing" : "Reviews",
      projects: [],
      channels: [],
      direct: true,
      mentions: false,
      session: { ...SOURCE.triage, paused: false },
    })),
  };
  const NEW = card({ card: "n1", title: "Export fails, fix is in review", topic: "billing" });
  const OLD = card({
    card: "o1",
    title: "Export fails",
    topic: "billing",
    invalid: { reason: "The new card has the fix", replaced_by: "n1", hlc: ref.hlc },
  });
  const CARDS = [
    NEW,
    OLD,
    card({ card: "b2", title: "Second export", topic: "billing" }),
    card({ card: "b3", title: "Done export", topic: "billing", done: true }),
    card({ card: "r1", title: "Review 41", topic: "reviews" }),
    card({ card: "d1", title: "Old topic", topic: "removed-topic", read: true }),
    card({ card: "x1", title: "Card of an earlier version", read: true }),
  ];
  const open = (url = "/w/ws-1/inbox", handlers: Handlers = {}) =>
    show({ sources: () => [TOPICS], ...handlers }, url, CARDS);

  it("shows the topic of each card, and its id when the topic is deleted", async () => {
    open();
    const row = await screen.findByRole("button", { name: "Question: Review 41, unread" });
    expect(within(row).getByText("Reviews · @lan.pham")).toBeTruthy();
    expect(screen.getByText("removed-topic · @lan.pham")).toBeTruthy();
  });

  it("filters by topic, with the unread open cards of each topic", async () => {
    open();
    await rows();
    expect(screen.getByRole("button", { name: "Unread 3" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Topic" }));
    const menu = await screen.findByRole("menu", { name: "Topics" });
    expect(
      within(menu)
        .getAllByRole("menuitemcheckbox")
        .map((r) => r.textContent),
    ).toEqual(["Billing2", "Reviews1", "removed-topic", "No topic"]);
    await userEvent.click(within(menu).getByRole("menuitemcheckbox", { name: /Billing/ }));
    await userEvent.keyboard("{Escape}");
    expect((await rows()).toSorted()).toEqual([
      "Question: Export fails, fix is in review, unread",
      "Question: Second export, unread",
    ]);
    expect(screen.getByRole("button", { name: "Billing" })).toBeTruthy();
  });

  it("hides the invalid cards until the filter Invalid is on", async () => {
    open();
    expect(await rows()).not.toContain("Question: Export fails, unread, invalid");
    await userEvent.click(screen.getByRole("button", { name: "Invalid" }));
    expect(await rows()).toContain("Question: Export fails, unread, invalid");
    // The count has the valid cards only.
    expect(screen.getByRole("button", { name: "Unread 3" })).toBeTruthy();
  });

  it("shows the reason and the new card of an invalid card, and makes it valid again", async () => {
    const { call } = open("/w/ws-1/inbox?invalid=1&card=o1");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Billing")).toBeTruthy();
    expect(within(dialog).getByText(/Invalid: The new card has the fix/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Mark valid" }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("setCardState", {
        ws: "ws-1",
        card: "o1",
        body: { valid: true },
      }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Open the new card" }));
    expect(
      await screen.findByRole("heading", { name: "Export fails, fix is in review" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark valid" })).toBeNull();
  });

  it("shows a stopped topic session with Resume session", async () => {
    const resumed: unknown[] = [];
    const session = { waiting: 3, last_batch_at: null };
    open("/w/ws-1/inbox", {
      sourceStatus: () => ({
        source: "mattermost",
        collector: "ubuntu-01",
        user: null,
        health: {
          last_read_at: null,
          last_batch_at: null,
          waiting: 3,
          triage: "running",
          error: null,
          sessions: [
            { ...session, topic: "billing", state: "crashed", cause: "The agent process exited" },
            { ...session, topic: "reviews", state: "running", cause: null },
          ],
        },
      }),
      inboxResumeTopic: (args: unknown) => {
        resumed.push(args);
        return { request: "r1" };
      },
    });
    await screen.findByText("Session stopped: Billing: The agent process exited");
    expect(screen.getAllByText(/Session stopped/)).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Resume session" }));
    await waitFor(() =>
      expect(resumed).toEqual([{ ws: "ws-1", source: "mattermost", topic: "billing" }]),
    );
  });
});

describe("Card dialog", () => {
  it("opens a card, marks it read, and moves with j", async () => {
    const { call, router } = show();
    await userEvent.click(
      await screen.findByRole("button", { name: /^Question: Which Node version/ }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Which Node version runs on staging?",
    });
    expect(within(dialog).getByText("Staging runs Node 26.")).toBeTruthy();
    expect(within(dialog).getByText("Which Node version do we run on staging now?")).toBeTruthy();
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("setCardState", {
        ws: "ws-1",
        card: "c1",
        body: { read: true },
      }),
    );
    await userEvent.keyboard("j");
    expect(router.state.location.search).toBe("?card=c3");
    await userEvent.keyboard("k");
    expect(router.state.location.search).toBe("?card=c1");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows the messages, the asks and the suggested answer as Markdown", async () => {
    const markdown = card({
      answer: { text: "Use **Node 26**.", from: ".nvmrc" },
      messages: [
        {
          id: "m1",
          author: "minh.tran",
          at: "2026-11-23T09:57:00.000Z",
          text: "Deploy **today**\nSee [the runbook](https://example.com/runbook)\n- `npm ci`",
          url: null,
          quote: null,
        },
      ],
      chat: [
        { kind: "answer", id: "a1", text: "It is in _.nvmrc_.", by: "aw@ubuntu-01", hlc: ref.hlc },
      ],
    });
    show({ inboxCards: cardsByState(() => [markdown]) }, "/w/ws-1/inbox?card=c1");
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("today").tagName).toBe("STRONG");
    expect(within(dialog).getByRole("link", { name: "the runbook" })).toBeTruthy();
    expect(within(dialog).getByText("npm ci").tagName).toBe("CODE");
    // A new line of a chat message is a line break, as in Mattermost.
    expect(within(dialog).getByText("today").parentElement!.querySelector("br")).toBeTruthy();
    expect(within(dialog).getByText("Node 26").tagName).toBe("STRONG");
    expect(within(dialog).getByText(".nvmrc", { selector: "em" })).toBeTruthy();
  });

  it("sends the card to the agent again, once at a time", async () => {
    let chat: InboxCard["chat"] = [];
    const { call } = show(
      {
        inboxCards: cardsByState(() => [card({ chat })]),
        askCard: ({ text }: { text: string }) => {
          chat = [
            { kind: "ask", id: "a1", text, by: "human@macbook-pro", hlc: ref.hlc, answered: false },
          ];
          return card({ chat });
        },
      },
      "/w/ws-1/inbox?card=c1",
    );
    const dialog = await screen.findByRole("dialog");
    const again = () => within(dialog).getByRole("button", { name: "Run again" });
    await userEvent.click(again());
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("askCard", {
        ws: "ws-1",
        card: "c1",
        text: RUN_AGAIN_TEXT,
      }),
    );
    // The agent did not answer yet.
    await waitFor(() => expect(again().hasAttribute("disabled")).toBe(true));
  });

  it("gives the summary and the messages the full width of the dialog", async () => {
    show({}, "/w/ws-1/inbox?card=c1");
    // The dialog role is on the paper (840 px at most). The suggestion box has no other limit.
    const dialog = await screen.findByRole("dialog");
    // No block between the paper and the text limits its width.
    for (const text of ["Minh asks for the Node version.", QUESTION.messages[0]!.text]) {
      for (let el: Element | null = within(dialog).getByText(text); el && el !== dialog;) {
        expect(getComputedStyle(el).maxWidth, text).toMatch(/^(none|)$/);
        el = el.parentElement;
      }
    }
  });

  it("sends the edited reply to the thread", async () => {
    const { call } = show(
      { replyCard: () => ({ reply: "r1", card: QUESTION }) },
      "/w/ws-1/inbox?card=c1",
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: /^Reply/ }));
    const field = within(dialog).getByRole("textbox", { name: "Reply" });
    await userEvent.clear(field);
    await userEvent.type(field, "Node 26, the same as CI.");
    expect(within(dialog).getByText("As @alex · @lan.pham · in the thread")).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("replyCard", {
        ws: "ws-1",
        card: "c1",
        text: "Node 26, the same as CI.",
        in_thread: true,
      }),
    );
  });

  it("asks for a project before it creates the task of a card with no project", async () => {
    const { call } = show(
      { cardTask: () => ({ task: "t1", key: "AW-1", card: ACTION }) },
      "/w/ws-1/inbox?card=c2",
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Choose a project")).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Create task…" }));
    const create = within(dialog).getByRole("button", { name: "Create task" });
    expect(create.hasAttribute("disabled")).toBe(true);
    await userEvent.click(within(dialog).getByRole("combobox", { name: /Project/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Billing API" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Create task" }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("cardTask", {
        ws: "ws-1",
        card: "c2",
        body: {
          title: "Fix the CSV export",
          project: "billing-api",
          first_message: "Fix the error 500.",
          // "Start a session now" with the defaults: the first device of the project.
          assignee: "claude@macbook-pro",
          session_options: {
            permission_mode: "skip",
            work_in: "worktree",
            folder: null,
            switch_branch: true,
            agent_options: {},
          },
        },
      }),
    );
  });

  it("creates the task with no session for Do not start a session (agent-session-link)", async () => {
    const { call } = show(
      {
        cardTask: () => ({ task: "t1", key: "AW-1", card: ACTION }),
        sessionChoices: () => ({ ...CHOICES, start: true, device: "ubuntu-01" }),
      },
      "/w/ws-1/inbox?card=c2",
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create task…" }));
    await userEvent.click(within(dialog).getByRole("combobox", { name: /Project/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Billing API" }));
    const section = within(dialog).getByRole("region", { name: "Agent session" });
    // The last choices of the project: the device ubuntu-01.
    await waitFor(() =>
      expect(within(section).getByRole("combobox", { name: "Device" }).textContent).toBe(
        "ubuntu-01",
      ),
    );
    await userEvent.click(within(section).getByRole("radio", { name: "Do not start a session" }));
    expect(within(section).queryByRole("combobox", { name: "Device" })).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: "Create task" }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("cardTask", {
        ws: "ws-1",
        card: "c2",
        body: {
          title: "Fix the CSV export",
          project: "billing-api",
          first_message: "Fix the error 500.",
        },
      }),
    );
  });

  it("changes the category with the menu", async () => {
    const { call } = show({}, "/w/ws-1/inbox?card=c3");
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Info ▾" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Action/ }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("setCardState", {
        ws: "ws-1",
        card: "c3",
        body: { category: "action" },
      }),
    );
  });

  it("loads the answer of the new card when r opens the reply after j (no draft of the last card)", async () => {
    const second = card({
      card: "c4",
      title: "Which database runs on staging?",
      answer: { text: "Staging runs Postgres 18.", from: null },
      last_message_at: "2026-11-23T09:50:00.000Z",
    });
    show({ inboxCards: cardsByState(() => [QUESTION, second]) }, "/w/ws-1/inbox?card=c1");
    const dialog = await screen.findByRole("dialog");
    await userEvent.keyboard("r");
    expect(within(dialog).getByRole<HTMLTextAreaElement>("textbox", { name: "Reply" }).value).toBe(
      "Staging runs Node 26.",
    );
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await screen.findByRole("button", { name: /^Question: Which Node/ }));
    const again = await screen.findByRole("dialog");
    await userEvent.keyboard("j");
    await within(again).findByText("Which database runs on staging?");
    await userEvent.keyboard("r");
    expect(within(again).getByRole<HTMLTextAreaElement>("textbox", { name: "Reply" }).value).toBe(
      "Staging runs Postgres 18.",
    );
  });

  it("keeps the card when ↓ moves in the category menu", async () => {
    const { router } = show({}, "/w/ws-1/inbox?card=c1");
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Question ▾" }));
    await screen.findByRole("menu");
    await userEvent.keyboard("{ArrowDown}");
    expect(router.state.location.search).toBe("?card=c1");
  });

  it("goes to the next card after Done, when the done card leaves the list", async () => {
    const cards = [card({}), INFO];
    const { router } = show(
      {
        inboxCards: cardsByState(() => cards),
        setCardState: (args: { card: string; body: { done?: boolean } }) => {
          const c = cards.find((x) => x.card === args.card)!;
          if (args.body.done !== undefined) c.done = args.body.done;
          return c;
        },
      },
      "/w/ws-1/inbox?card=c1",
    );
    await screen.findByRole("dialog");
    await userEvent.keyboard("d");
    await waitFor(() => expect(router.state.location.search).toBe("?card=c3"));
  });

  it("keeps Previous and Next when the open card leaves the Unread list", async () => {
    const cards = [card({}), card({ card: "c5", title: "Second unread question" })];
    const { router } = show(
      {
        inboxCards: cardsByState(() => cards),
        setCardState: (args: { card: string; body: { read?: boolean } }) => {
          const c = cards.find((x) => x.card === args.card)!;
          if (args.body.read !== undefined) c.read = args.body.read;
          return c;
        },
      },
      "/w/ws-1/inbox?unread=1&card=c1",
    );
    const dialog = await screen.findByRole("dialog");
    // Opening marks c1 read, so it leaves the list of unread cards.
    await waitFor(() => expect(cards[0]!.read).toBe(true));
    await waitFor(() =>
      expect(
        within(dialog).getByRole("button", { name: "Next (j)" }).hasAttribute("disabled"),
      ).toBe(false),
    );
    await userEvent.keyboard("j");
    expect(new URLSearchParams(router.state.location.search).get("card")).toBe("c5");
  });

  it("changes the project with the project menu", async () => {
    const { call } = show({}, "/w/ws-1/inbox?card=c1");
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Project: No project ▾" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: PROJECT.name }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith("setCardState", {
        ws: "ws-1",
        card: "c1",
        body: { project: PROJECT.slug },
      }),
    );
  });
});

describe("Run now key", () => {
  it("runs on ⇧⌘R, and leaves ⌘R to Sync now", async () => {
    const { call } = show({ inboxRun: () => ({ ok: true }) });
    await rows();
    await userEvent.keyboard("{Meta>}r{/Meta}");
    expect(call).not.toHaveBeenCalledWith("inboxRun", expect.anything());
    await userEvent.keyboard("{Meta>}{Shift>}R{/Shift}{/Meta}");
    await waitFor(() => expect(call).toHaveBeenCalledWith("inboxRun", { ws: "ws-1" }));
  });
});
