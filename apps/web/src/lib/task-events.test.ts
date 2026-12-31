import type { InboxItem, TaskEvent } from "@jejak/shared/task-events";
import { describe, expect, it } from "vitest";

import {
  commentParts,
  completeMention,
  eventText,
  noticeText,
  peopleToMention,
} from "./task-events";

const raka = { id: "raka", name: "Raka Pratama" };
const nadya = { id: "nadya", name: "Nadya Putri" };
const people = [raka, nadya, { id: "new", name: "" }];
const nameOf = (id: string) => people.find((person) => person.id === id)?.name ?? "Someone";

function makeEvent(values: Partial<TaskEvent>): TaskEvent {
  return {
    id: 1,
    actorId: raka.id,
    via: null,
    kind: "comment",
    body: null,
    from: null,
    to: null,
    createdAt: "2026-12-31T02:00:00.000Z",
    ...values,
  };
}

const makeItem = (values: Partial<InboxItem>): InboxItem => ({
  ...makeEvent(values),
  reason: "change",
  isRead: false,
  task: { id: "1", key: "SHOP-1", title: "Login" },
  ...values,
});

describe("eventText", () => {
  it.each<[Partial<TaskEvent>, string]>([
    [{ kind: "created" }, "created this task"],
    [{ kind: "subtasks", to: "5" }, "added 5 subtasks"],
    [{ kind: "subtasks", to: "1" }, "added 1 subtask"],
    [{ kind: "status", to: "in_review" }, "moved this to In review"],
    [{ kind: "assignee", to: "nadya" }, "assigned this to Nadya Putri"],
    [{ kind: "assignee", to: null }, "removed the assignee"],
    [{ kind: "due_date", to: "2026-12-29" }, "changed the due date to 29 Dec"],
    [{ kind: "due_date", to: null }, "removed the due date"],
  ])("puts %o in words", (event, words) => {
    expect(eventText(makeEvent(event), nameOf)).toBe(words);
  });
});

describe("noticeText", () => {
  it.each<[Partial<InboxItem>, string]>([
    [{ kind: "comment", reason: "mention" }, "mentioned you"],
    [{ kind: "comment", reason: "comment" }, "commented"],
    [{ kind: "created", reason: "assigned" }, "assigned this to you"],
    [{ kind: "assignee", to: "raka", reason: "change" }, "assigned this to Raka Pratama"],
  ])("says why %o is in the Inbox", (item, words) => {
    expect(noticeText(makeItem(item), nameOf)).toBe(words);
  });
});

describe("commentParts", () => {
  it("marks names and shortens links", () => {
    const comment = "@Nadya Putri see https://github.com/acme/shop/pull/12, thanks";

    expect(commentParts(comment, people)).toEqual([
      { text: "@Nadya Putri", isMention: true },
      { text: " see " },
      { text: "shop #12", url: "https://github.com/acme/shop/pull/12" },
      { text: ", thanks" },
    ]);
  });

  it("leaves a name nobody has as plain text", () => {
    expect(commentParts("@Dimas hello", people)).toEqual([{ text: "@Dimas hello" }]);
  });
});

describe("peopleToMention", () => {
  const offered = (text: string, caret = text.length) =>
    peopleToMention(text, caret, people).map(({ id }) => id);

  it.each<[string, string[]]>([
    ["Hello @", ["raka", "nadya"]],
    ["@na", ["nadya"]],
    ["@PUT", ["nadya"]],
    ["@nadya p", ["nadya"]],
    ["@Nadya Putri ", []],
    ["mail raka@", []],
    ["Hello", []],
    ["@\n", []],
  ])("after %j offers %j", (text, ids) => {
    expect(offered(text)).toEqual(ids);
  });

  it("looks at the text before the caret", () => {
    expect(offered("@na is late", 3)).toEqual(["nadya"]);
  });
});

describe("completeMention", () => {
  it("replaces what was typed and keeps the rest", () => {
    expect(completeMention("Ask @na today", 7, "Nadya Putri")).toEqual({
      text: "Ask @Nadya Putri today",
      caret: 17,
    });
  });
});
