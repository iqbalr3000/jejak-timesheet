import { apiTokens, entries, notifications, projects, taskEvents, users } from "@jejak/db";
import { inboxSchema, taskEventsSchema } from "@jejak/shared/task-events";
import {
  createdSubtasksSchema,
  patchTaskResponseSchema,
  taskDetailSchema,
} from "@jejak/shared/tasks";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { hashToken } from "../src/lib/credentials";
import {
  asMember,
  buildApp,
  call,
  createOtherUser,
  FIXED_NOW,
  insertEntry,
  readTimerStart,
  resetWithDefaultUser,
  testDatabase,
} from "./helpers";

const { db, pool } = testDatabase();
const appAfter = (seconds: number) =>
  buildApp(db, pool, () => new Date(FIXED_NOW.getTime() + seconds * 1000));
const app = appAfter(0);
let ownerId: string;
let memberId: string;
let shopId: string;

afterAll(() => pool.end());
beforeEach(async () => {
  ownerId = await resetWithDefaultUser(db, pool);
  memberId = await createOtherUser(db);
  await db.update(users).set({ name: "Raka Pratama" }).where(eq(users.id, ownerId));
  await db.update(users).set({ name: "Nadya Putri" }).where(eq(users.id, memberId));
  const [shop] = await db.insert(projects).values({ key: "SHOP", name: "Shop" }).returning();
  shopId = shop?.id ?? "";
});

async function createTask(body: Record<string, unknown> = {}, headers = {}) {
  const res = await call(
    app,
    "POST",
    `/projects/${shopId}/tasks`,
    { title: "Login", ...body },
    headers,
  );
  expect(res.status).toBe(201);
  return taskDetailSchema.parse(await res.json());
}

const patch = (ref: string, body: unknown, headers = {}, on = app) =>
  call(on, "PATCH", `/tasks/${ref}`, body, headers);

const comment = (ref: string, body: unknown, headers = {}) =>
  call(app, "POST", `/tasks/${ref}/comments`, { body }, headers);

async function history(ref: string, query = "") {
  const res = await call(app, "GET", `/tasks/${ref}/events${query}`);
  return taskEventsSchema.parse(await res.json());
}

const steps = async (ref: string) =>
  (await history(ref)).events.map(({ kind, from, to }) => [kind, from, to]);

async function inbox(headers = {}, query = "") {
  const res = await call(app, "GET", `/inbox${query}`, undefined, headers);
  return inboxSchema.parse(await res.json());
}

const notices = async (headers = {}) =>
  (await inbox(headers)).items.map(({ reason, kind, task }) => `${task.key} ${kind}: ${reason}`);

const readAllInboxes = () => db.update(notifications).set({ readAt: FIXED_NOW });

describe("POST /api/tasks/:id/comments", () => {
  it("saves the comment and tells the assignee and the creator, once each", async () => {
    await createTask({ assigneeId: memberId });

    const res = await comment("SHOP-1", " The form is ready. @Nadya Putri ", {});

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      event: {
        id: expect.any(Number),
        actorId: ownerId,
        via: null,
        kind: "comment",
        body: "The form is ready. @Nadya Putri",
        from: null,
        to: null,
        createdAt: FIXED_NOW.toISOString(),
      },
      notified: [memberId],
    });
    expect(await notices(asMember)).toEqual([
      "SHOP-1 comment: mention",
      "SHOP-1 created: assigned",
    ]);
    expect(await notices()).toEqual([]);
  });

  it("tells the creator about a comment on a task someone else works on", async () => {
    await createTask({ assigneeId: memberId });

    await comment("SHOP-1", "Which copy do we use?", asMember);

    expect(await notices()).toEqual(["SHOP-1 comment: comment"]);
  });

  it("doesn't tell someone who is no longer active", async () => {
    await createTask({ assigneeId: memberId });
    await db.update(users).set({ isActive: false }).where(eq(users.id, memberId));

    const res = await comment("SHOP-1", "@Nadya Putri?");

    expect(await res.json()).toMatchObject({ notified: [] });
  });

  it("doesn't tell someone else whose name is the start of an inactive person's", async () => {
    await createTask();
    const [nadya] = await db
      .insert(users)
      .values({ email: "nadya@jejak.test", name: "Nadya" })
      .returning();
    await db.update(users).set({ isActive: false }).where(eq(users.id, memberId));

    const full = await comment("SHOP-1", "@Nadya Putri?");
    const short = await comment("SHOP-1", "@Nadya?");

    expect(await full.json()).toMatchObject({ notified: [] });
    expect(await short.json()).toMatchObject({ notified: [nadya?.id] });
  });

  it.each([
    ["an empty text", { body: "  " }],
    ["a text that is too long", { body: "x".repeat(5001) }],
    ["someone else's name on it", { body: "Hi", actorId: "3f1c0a52-7c39-4a8e-9a53-0d3f0f6f9a11" }],
  ])("refuses %s", async (_what, body) => {
    await createTask();

    expect((await call(app, "POST", "/tasks/SHOP-1/comments", body)).status).toBe(400);
    expect(await steps("SHOP-1")).toHaveLength(1);
  });

  it("answers 404 for an unknown task", async () => {
    expect((await comment("SHOP-9", "Hello")).status).toBe(404);
    expect((await call(app, "GET", "/tasks/SHOP-9/events")).status).toBe(404);
  });
});

describe("the history of a task", () => {
  it("starts with who created it, also for each subtask", async () => {
    await createTask({ subtasks: [{ title: "Form" }, { title: "Validation" }] }, asMember);

    expect(await steps("SHOP-1")).toEqual([["created", null, null]]);
    expect((await history("SHOP-2")).events).toMatchObject([
      { kind: "created", actorId: memberId },
    ]);
  });

  it("records status, assignee and due date, but no other field", async () => {
    await createTask();

    await patch("SHOP-1", { status: "in_review", assigneeId: memberId, dueDate: "2026-12-29" });
    await patch("SHOP-1", { title: "Sign in", description: "Text", priority: 3, labels: ["Bug"] });

    expect(await steps("SHOP-1")).toEqual([
      ["created", null, null],
      ["status", "todo", "in_review"],
      ["assignee", ownerId, memberId],
      ["due_date", null, "2026-12-29"],
    ]);
  });

  it("records nothing when a value stays the same", async () => {
    await createTask({ dueDate: "2026-12-29" });

    await patch("SHOP-1", { status: "todo", assigneeId: ownerId, dueDate: "2026-12-29" });

    expect(await steps("SHOP-1")).toHaveLength(1);
  });

  it("records added subtasks and the parent they reopen", async () => {
    await createTask({ status: "done" });

    await call(app, "POST", "/tasks/SHOP-1/subtasks", {
      subtasks: [{ title: "a" }, { title: "b" }],
    });

    expect(await steps("SHOP-1")).toEqual([
      ["created", null, null],
      ["subtasks", null, "2"],
      ["status", "done", "in_progress"],
    ]);
  });

  it("records the move when a timer starts, on the parent too", async () => {
    await createTask({ subtasks: [{ title: "Form" }] });

    await call(app, "POST", "/timer/start", { taskId: "SHOP-2" });

    expect((await steps("SHOP-1")).at(-1)).toEqual(["status", "todo", "in_progress"]);
    expect((await steps("SHOP-2")).at(-1)).toEqual(["status", "todo", "in_progress"]);
  });

  it("keeps no trace of a change that was refused", async () => {
    await createTask({ subtasks: [{ title: "Form" }] });

    const res = await patch("SHOP-1", { status: "done", dueDate: "2026-12-29" });

    expect(res.status).toBe(409);
    expect(await steps("SHOP-1")).toHaveLength(1);
  });

  it("rolls events and notices back with a change that fails halfway", async () => {
    await createTask({ assigneeId: memberId });
    await call(app, "POST", "/timer/start", { taskId: "SHOP-1" });
    const done = await patch("SHOP-1", { status: "done" }, {}, appAfter(30));
    const { changed, stopped } = patchTaskResponseSchema.parse(await done.json());
    await call(appAfter(40), "POST", "/timer/start", { title: "Something else" });
    const before = [await history("SHOP-1"), await inbox(asMember)];

    const res = await call(appAfter(50), "POST", "/tasks/undo-status", {
      changed,
      resumeEntryId: stopped?.id,
    });

    expect(res.status).toBe(409);
    expect([await history("SHOP-1"), await inbox(asMember)]).toEqual(before);
  });

  it("names the API token that made the change", async () => {
    await createTask();
    const tokenHash = hashToken("jejak_events_token");
    await db.insert(apiTokens).values({ userId: ownerId, name: "Claude", tokenHash });

    await patch(
      "SHOP-1",
      { status: "in_review" },
      { cookie: "", authorization: "Bearer jejak_events_token" },
    );

    expect((await history("SHOP-1")).events.map(({ via }) => via)).toEqual([null, "Claude"]);
  });

  it("comes in pages without a gap or a repeat", async () => {
    const { id } = await createTask();
    await db.insert(taskEvents).values(
      Array.from({ length: 119 }, (_, index) => ({
        taskId: id,
        actorId: ownerId,
        kind: "comment" as const,
        body: `Comment ${index + 1}`,
      })),
    );

    const newest = await history("SHOP-1");
    const middle = await history("SHOP-1", `?before=${newest.events[0]?.id}`);
    const oldest = await history("SHOP-1", `?before=${middle.events[0]?.id}`);

    expect([newest, middle, oldest].map(({ hasMore }) => hasMore)).toEqual([true, true, false]);
    const ids = [oldest, middle, newest].flatMap(({ events }) =>
      events.map(({ id: event }) => event),
    );
    expect(new Set(ids).size).toBe(120);
    expect(ids).toEqual(ids.toSorted((a, b) => a - b));
  });
});

describe("taking a change back", () => {
  it("within a minute leaves no trace, in the history or in an Inbox", async () => {
    await createTask({ assigneeId: memberId });
    await readAllInboxes();
    const res = await patch("SHOP-1", { status: "in_review" });
    const { changed } = patchTaskResponseSchema.parse(await res.json());
    expect((await inbox(asMember)).unreadCount).toBe(1);

    await call(appAfter(59), "POST", "/tasks/undo-status", { changed });

    expect(await steps("SHOP-1")).toHaveLength(1);
    expect((await inbox(asMember)).unreadCount).toBe(0);
  });

  it("after a minute is a change of its own", async () => {
    await createTask({ assigneeId: memberId });
    const res = await patch("SHOP-1", { status: "in_review" });
    const { changed } = patchTaskResponseSchema.parse(await res.json());

    await call(appAfter(61), "POST", "/tasks/undo-status", { changed });

    expect((await steps("SHOP-1")).slice(1)).toEqual([
      ["status", "todo", "in_review"],
      ["status", "in_review", "todo"],
    ]);
  });

  it("covers the assignee and the due date", async () => {
    await createTask();
    await patch("SHOP-1", { assigneeId: memberId, dueDate: "2026-12-29" });

    await patch("SHOP-1", { assigneeId: ownerId }, {}, appAfter(5));
    await patch("SHOP-1", { dueDate: null }, {}, appAfter(5));

    expect(await steps("SHOP-1")).toHaveLength(1);
    expect(await notices(asMember)).toEqual([]);
  });

  it("covers starting a timer", async () => {
    await createTask();
    const { started, changed } = await readTimerStart(
      await call(app, "POST", "/timer/start", { taskId: "SHOP-1" }),
    );

    await call(app, "POST", "/timer/undo-start", { startedEntryId: started.id, changed });

    expect(await steps("SHOP-1")).toHaveLength(1);
  });

  it("covers a list of subtasks that is removed again", async () => {
    await createTask();
    const res = await call(app, "POST", "/tasks/SHOP-1/subtasks", {
      subtasks: [{ title: "a" }, { title: "b" }],
    });
    const { subtasks } = createdSubtasksSchema.parse(await res.json());

    await call(app, "DELETE", `/tasks/${subtasks[0]?.id}`);
    expect((await steps("SHOP-1")).at(-1)).toEqual(["subtasks", null, "1"]);
    await call(app, "DELETE", `/tasks/${subtasks[1]?.id}`);

    expect(await steps("SHOP-1")).toEqual([["created", null, null]]);
  });

  it.each([
    [59, "1"],
    [60, "2"],
  ])("%i seconds later leaves %s added subtasks in the history", async (seconds, left) => {
    await createTask();
    await call(app, "POST", "/tasks/SHOP-1/subtasks", {
      subtasks: [{ title: "a" }, { title: "b" }],
    });

    await call(appAfter(seconds), "DELETE", "/tasks/SHOP-2");

    expect((await steps("SHOP-1")).at(-1)).toEqual(["subtasks", null, left]);
  });

  it("keeps the subtasks someone else added in the history", async () => {
    await createTask();
    await call(
      app,
      "POST",
      "/tasks/SHOP-1/subtasks",
      { subtasks: [{ title: "a" }, { title: "b" }] },
      asMember,
    );

    expect((await call(app, "DELETE", "/tasks/SHOP-2")).status).toBe(204);

    expect((await steps("SHOP-1")).at(-1)).toEqual(["subtasks", null, "2"]);
  });

  it("refuses a list that changes nothing or names a task twice", async () => {
    const { id } = await createTask();
    const same = { id, from: "todo", to: "todo" };
    const real = { id, from: "todo", to: "done" };
    const undo = (changed: unknown[]) => call(app, "POST", "/tasks/undo-status", { changed });

    expect((await undo([same])).status).toBe(400);
    expect((await undo([real, real])).status).toBe(400);
    expect(await steps("SHOP-1")).toHaveLength(1);
  });

  it("doesn't erase someone else's change", async () => {
    await createTask();
    await patch("SHOP-1", { status: "in_review" });

    await patch("SHOP-1", { status: "todo" }, asMember);

    expect(await steps("SHOP-1")).toHaveLength(3);
  });
});

describe("the Inbox", () => {
  it("tells people about their tasks, newest first", async () => {
    await createTask({ assigneeId: memberId });
    await patch("SHOP-1", { status: "in_review" });

    expect((await inbox(asMember)).items).toMatchObject([
      {
        kind: "status",
        to: "in_review",
        reason: "change",
        isRead: false,
        actorId: ownerId,
        task: { key: "SHOP-1", title: "Login" },
      },
      { kind: "created", reason: "assigned" },
    ]);
  });

  it("still says a task is theirs after its status, changed with it, is put back", async () => {
    await createTask();
    const res = await patch("SHOP-1", { status: "in_review", assigneeId: memberId });
    const { changed } = patchTaskResponseSchema.parse(await res.json());
    expect(await notices(asMember)).toEqual(["SHOP-1 assignee: assigned"]);

    await call(app, "POST", "/tasks/undo-status", { changed });

    expect(await notices(asMember)).toEqual(["SHOP-1 assignee: assigned"]);
  });

  it("tells each person once when a task closes with its subtasks", async () => {
    await createTask({ assigneeId: memberId, subtasks: [{ title: "a" }, { title: "b" }] });
    await readAllInboxes();

    await patch("SHOP-1", { status: "done", closeSubtasks: true });

    expect((await inbox(asMember)).unreadCount).toBe(1);
  });

  it("marks one item, or everything up to one, as read", async () => {
    await createTask({ assigneeId: memberId });
    await comment("SHOP-1", "One");
    await comment("SHOP-1", "Two");
    const [newest] = (await inbox(asMember)).items;

    await call(app, "POST", "/inbox/read", { ids: [newest?.id] }, asMember);
    const afterOne = await inbox(asMember);
    await comment("SHOP-1", "Three");
    await call(app, "POST", "/inbox/read", { upTo: newest?.id }, asMember);
    const afterAll = await inbox(asMember);

    expect(afterOne.unreadCount).toBe(2);
    expect(afterOne.items.map(({ isRead }) => isRead)).toEqual([true, false, false]);
    expect(afterAll.unreadCount).toBe(1);
    expect(afterAll.items.map(({ isRead }) => isRead)).toEqual([false, true, true, true]);
  });

  it("can't be read or marked by someone else", async () => {
    await createTask({ assigneeId: memberId });
    const [item] = (await inbox(asMember)).items;

    expect((await inbox()).items).toEqual([]);
    const res = await call(app, "POST", "/inbox/read", { ids: [item?.id] });
    await call(app, "POST", "/inbox/read", { upTo: item?.id });

    expect(res.status).toBe(204);
    expect((await inbox(asMember)).unreadCount).toBe(1);
  });

  it.each([{}, { ids: [] }, { upTo: 0 }, { upTo: 1, userId: "x" }, { ids: ["1"] }])(
    "refuses to mark %o",
    async (body) => {
      expect((await call(app, "POST", "/inbox/read", body)).status).toBe(400);
    },
  );

  it("comes in pages", async () => {
    await createTask({ assigneeId: memberId });

    for (let index = 0; index < 55; index += 1) {
      await comment("SHOP-1", `Comment ${index}`);
    }

    const first = await inbox(asMember);
    const second = await inbox(asMember, `?before=${first.items.at(-1)?.id}`);

    expect([first.items.length, first.hasMore, first.unreadCount]).toEqual([50, true, 56]);
    expect([second.items.length, second.hasMore]).toEqual([6, false]);
  });

  it("needs a session", async () => {
    expect((await call(app, "GET", "/inbox", undefined, { cookie: "" })).status).toBe(401);
  });
});

describe("deleting a task", () => {
  it("takes its history and notices along, and keeps the hours", async () => {
    const task = await createTask({ assigneeId: memberId });
    await comment("SHOP-1", "Hello");
    await insertEntry(db, {
      userId: memberId,
      projectId: shopId,
      taskId: task.id,
      startedAt: "2026-12-15T02:00:00Z",
      endedAt: "2026-12-15T03:00:00Z",
    });

    expect((await call(app, "DELETE", "/tasks/SHOP-1")).status).toBe(204);

    expect(await db.select().from(taskEvents)).toEqual([]);
    expect(await db.select().from(notifications)).toEqual([]);
    expect(await db.select().from(entries)).toHaveLength(1);
  });
});
