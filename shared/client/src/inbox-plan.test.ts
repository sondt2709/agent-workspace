// The topics of a source (openspec inbox-topics, spec inbox-sources "Collect with read levels",
// scenarios "First form" and "Form of an earlier build").
import type { SourceTriage } from "@aw/schema";
import { describe, expect, it } from "vitest";
import { inboxPlan, sessionOf, topicHasItems, topicId, topicOn } from "./inbox-plan.ts";

const TRIAGE: SourceTriage = {
  model: "haiku",
  every_min: 15,
  days: [1, 2, 3, 4, 5],
  from: "08:00",
  to: "20:00",
  instruction: "Be short.",
  paused: false,
};
const SESSION = sessionOf(TRIAGE, false);
const conv = (
  id: string,
  kind: "channel" | "direct" | "group",
  read: "all" | "tagged" | "off",
  projects: string[] = [],
) => ({ id, name: kind === "channel" ? `~${id}` : `@${id}`, kind, read, projects });

describe("inboxPlan", () => {
  it("changes the first form: one topic for each set of projects, Other, Direct messages", () => {
    const plan = inboxPlan({
      channels: "selected",
      triage: TRIAGE,
      conversations: [
        conv("billing", "channel", "all", ["billing-api"]),
        conv("api-team", "channel", "tagged", ["web", "billing-api"]),
        conv("billing-ops", "channel", "tagged", ["billing-api"]),
        conv("random", "channel", "off", ["web"]),
        conv("town-square", "channel", "all"),
        conv("sam", "direct", "all"),
      ],
    });
    expect(
      plan.topics.map((t) => [t.id, t.name, t.projects, t.channels.map((c) => [c.name, c.read])]),
    ).toEqual([
      [
        "billing-api",
        "billing-api",
        ["billing-api"],
        [
          ["~billing", "all"],
          ["~billing-ops", "tagged"],
        ],
      ],
      ["billing-api-web", "billing-api, web", ["billing-api", "web"], [["~api-team", "tagged"]]],
      ["other", "Other", [], [["~town-square", "all"]]],
      ["direct", "Direct messages", [], [["@sam", "all"]]],
    ]);
    // The session keeps the schedule and the pause; the model is not copied.
    expect(plan.topics[0]!.session).toEqual(SESSION);
    expect(plan.topics[0]!.session).not.toHaveProperty("model");
    expect(plan.topics.at(-1)).toMatchObject({ direct: true, mentions: false });
  });

  it("keeps the direct messages off when the first form set one off, and reads the mentions in mode all", () => {
    const plan = inboxPlan({
      channels: "all",
      triage: { ...TRIAGE, paused: true },
      conversations: [conv("lan", "direct", "off")],
    });
    expect(plan.topics).toHaveLength(1);
    expect(plan.topics[0]).toMatchObject({ id: "direct", direct: false, mentions: true });
    expect(plan.topics[0]!.session.paused).toBe(true);
  });

  it("changes the form of an earlier build: one topic for each project, and Direct messages", () => {
    const plan = inboxPlan({
      channels: "selected",
      triage: TRIAGE,
      conversations: [conv("x", "channel", "all", ["web"])],
      projects: [
        {
          project: "billing-api",
          channels: [{ id: "billing", name: "~billing", kind: "channel", read: "all" }],
          session: { ...TRIAGE, every_min: 30, model: "sonnet", paused: true },
        },
      ],
      no_project: { direct: false, mentions: true, session: TRIAGE },
    });
    expect(plan.topics.map((t) => [t.id, t.projects, t.direct, t.mentions])).toEqual([
      ["billing-api", ["billing-api"], false, false],
      ["direct", [], false, true],
    ]);
    expect(plan.topics[0]!.session).toEqual({ ...SESSION, every_min: 30, paused: true });
  });

  it("keeps the topic form as it is", () => {
    const topics = [
      {
        id: "api",
        name: "API platform",
        projects: ["billing-api", "web"],
        channels: [
          { id: "api-team", name: "~api-team", kind: "channel" as const, read: "tagged" as const },
        ],
        direct: false,
        mentions: false,
        session: SESSION,
      },
    ];
    const plan = inboxPlan({ channels: "all", triage: TRIAGE, conversations: [], topics });
    expect(plan.topics).toEqual(topics);
  });

  it("starts a session only with something to read", () => {
    const t = {
      id: "t",
      name: "T",
      projects: [],
      channels: [],
      direct: false,
      mentions: false,
      session: SESSION,
    };
    expect(topicHasItems(t)).toBe(false);
    expect(topicOn(t)).toBe(false);
    expect(topicOn({ ...t, mentions: true })).toBe(true);
    expect(topicOn({ ...t, mentions: true, session: { ...SESSION, paused: true } })).toBe(false);
  });
});

describe("topicId", () => {
  it("makes a unique slug of a name", () => {
    expect(topicId("API platform", new Set())).toBe("api-platform");
    expect(topicId("API platform", new Set(["api-platform"]))).toBe("api-platform-2");
    expect(topicId("Équipe", new Set())).toBe("equipe");
    expect(topicId("日本", new Set())).toBe("topic");
  });
});
