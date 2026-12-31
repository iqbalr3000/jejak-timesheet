import { describe, expect, it } from "vitest";

import { type AnnouncedEvent, findMentions, noticesFor } from "./task-events";

const people = [
  { id: "raka", name: "Raka" },
  { id: "raka-p", name: "Raka Pratama" },
  { id: "nadya", name: "Nadya Putri" },
  { id: "unnamed", name: "" },
];
const mentioned = (text: string, among = people) =>
  findMentions(text, among).flatMap(({ personIds }) => personIds);

describe("findMentions", () => {
  it.each([
    ["the longest name", "@Raka Pratama done?", ["raka-p"]],
    ["a shorter name when the rest differs", "@Raka please look", ["raka"]],
    ["any letter case", "ask @nadya PUTRI", ["nadya"]],
    ["names next to punctuation", "(@Nadya Putri), thanks", ["nadya"]],
    ["several people", "@Raka and @Nadya Putri", ["raka", "nadya"]],
    ["no email address", "mail me@Raka", []],
    ["no longer word", "@Rakabuming", []],
    ["nobody for a lone @", "meet @ 10:00", []],
    ["no name inside a link", "https://medium.com/@raka/post and @Nadya Putri", ["nadya"]],
  ])("finds %s", (_what, text, expected) => {
    expect(mentioned(text)).toEqual(expected);
  });

  it("finds everyone who shares a name", () => {
    const twins = [
      { id: "a", name: "Dimas" },
      { id: "b", name: "Dimas" },
    ];

    expect(mentioned("@Dimas", twins)).toEqual(["a", "b"]);
  });

  it("says where the name stands", () => {
    expect(findMentions("Hi @Raka!", people)).toEqual([{ start: 3, end: 8, personIds: ["raka"] }]);
  });
});

describe("noticesFor", () => {
  const active = new Set(["owner", "nadya", "dimas"]);
  const task = { id: "login", parentId: null, assigneeId: "nadya", createdBy: "owner" };
  const event = (overrides: Partial<AnnouncedEvent>): AnnouncedEvent => ({
    id: 1,
    kind: "status",
    to: "done",
    task,
    mentioned: [],
    ...overrides,
  });
  const told = (events: AnnouncedEvent[], actor: string, activeIds = active) =>
    noticesFor(events, actor, activeIds).map(({ userId, reason }) => `${userId}: ${reason}`);

  it("tells the assignee and the creator about a change, not the person who made it", () => {
    expect(told([event({})], "dimas")).toEqual(["nadya: change", "owner: change"]);
    expect(told([event({})], "nadya")).toEqual(["owner: change"]);
  });

  it("tells someone once when they have several reasons, a mention first", () => {
    const comment = event({ kind: "comment", mentioned: ["nadya", "dimas"] });

    expect(told([comment], "owner")).toEqual(["nadya: mention", "dimas: mention"]);
  });

  it("leaves out people who are no longer active", () => {
    expect(told([event({})], "dimas", new Set(["owner"]))).toEqual(["owner: change"]);
  });

  it("tells the new assignee that the task is theirs", () => {
    const given = event({ kind: "assignee", to: "nadya" });

    expect(told([given], "owner")).toEqual(["nadya: assigned"]);
  });

  it("tells the new assignee that the task is theirs when its status changes too", () => {
    const moved = event({ id: 1, to: "in_review" });
    const given = event({ id: 2, kind: "assignee", to: "nadya" });

    expect(noticesFor([moved, given], "owner", active)).toEqual([
      { userId: "nadya", eventId: 2, reason: "assigned" },
    ]);
  });

  it("tells nobody they were given a task when it lost its assignee", () => {
    const taken = event({ kind: "assignee", to: null, task: { ...task, assigneeId: null } });

    expect(told([taken], "dimas")).toEqual(["owner: change"]);
  });

  it("tells each person once when a task closes with its subtasks", () => {
    const subtask = (id: string, assigneeId: string) =>
      event({ id: 2, task: { id, parentId: "login", assigneeId, createdBy: "owner" } });

    expect(told([event({}), subtask("a", "nadya"), subtask("b", "dimas")], "owner")).toEqual([
      "nadya: change",
      "dimas: change",
    ]);
  });

  it("announces every subtask given to someone who didn't get the parent", () => {
    const created = (id: string, assigneeId: string, parentId: string | null = "login") =>
      event({ kind: "created", to: null, task: { id, parentId, assigneeId, createdBy: "owner" } });
    const events = [
      created("login", "nadya", null),
      created("a", "nadya"),
      created("b", "dimas"),
      created("c", "dimas"),
    ];

    expect(told(events, "owner")).toEqual([
      "nadya: assigned",
      "dimas: assigned",
      "dimas: assigned",
    ]);
  });
});
