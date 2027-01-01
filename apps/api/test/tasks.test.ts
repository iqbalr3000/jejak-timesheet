import { entries, projects, tasks, users } from "@jejak/db";
import type { TaskStatus } from "@jejak/shared/task-status";
import {
  createdSubtasksSchema,
  openSubtasksDetailsSchema,
  patchTaskResponseSchema,
  projectTasksSchema,
  searchResultsSchema,
  taskDetailSchema,
  taskSchema,
} from "@jejak/shared/tasks";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import {
  asMember,
  buildApp,
  call,
  createOtherUser,
  FIXED_NOW,
  insertEntry,
  readEntry,
  readError,
  readIssuePaths,
  readTimerStart,
  resetWithDefaultUser,
  testDatabase,
  waitForBlockedQueries,
} from "./helpers";

const { db, pool } = testDatabase();
const app = buildApp(db, pool);
const UNKNOWN_ID = "3f1c0a52-7c39-4a8e-9a53-0d3f0f6f9a11";
let ownerId: string;
let memberId: string;
let shopId: string;

afterAll(() => pool.end());
beforeEach(async () => {
  ownerId = await resetWithDefaultUser(db, pool);
  memberId = await createOtherUser(db);
  shopId = await insertProject("SHOP");
});

async function insertProject(key: string): Promise<string> {
  const [project] = await db
    .insert(projects)
    .values({ key, name: `Project ${key}` })
    .returning();

  if (!project) {
    throw new Error("project was not inserted");
  }

  return project.id;
}

const readTask = async (res: Response) => taskDetailSchema.parse(await res.json());
const readPatch = async (res: Response) => patchTaskResponseSchema.parse(await res.json());
const readTasks = async (res: Response) => z.array(taskSchema).parse(await res.json());
const readBoard = async (res: Response) => projectTasksSchema.parse(await res.json());

async function createTask(body: Record<string, unknown> = {}, headers = {}) {
  const res = await call(
    app,
    "POST",
    `/projects/${shopId}/tasks`,
    { title: "Login", ...body },
    headers,
  );
  expect(res.status).toBe(201);
  return readTask(res);
}

const createFamily = (body: Record<string, unknown> = {}) =>
  createTask({ subtasks: [{ title: "Login form" }, { title: "Form validation" }], ...body });

const setStatus = (ref: string, status: TaskStatus, extra: Record<string, unknown> = {}) =>
  call(app, "PATCH", `/tasks/${ref}`, { status, ...extra });

async function statuses(): Promise<Record<string, string>> {
  const rows = await db.select().from(tasks).orderBy(asc(tasks.number));
  return Object.fromEntries(rows.map((row) => [`SHOP-${row.number}`, row.status]));
}

const startOn = (taskId: string, headers = {}) =>
  call(app, "POST", "/timer/start", { taskId }, headers);

const deactivate = (id: string) =>
  db.update(users).set({ isActive: false }).where(eq(users.id, id));

const allEntries = () => db.select().from(entries).orderBy(asc(entries.startedAt));

function insertHour(taskId: string | null, userId = ownerId, day = "2026-12-15") {
  return insertEntry(db, {
    userId,
    taskId,
    projectId: shopId,
    startedAt: `${day}T02:00:00Z`,
    endedAt: `${day}T03:00:00Z`,
  });
}

const tomorrowPatch = (ref: string, body: unknown) =>
  call(
    buildApp(db, pool, () => new Date(FIXED_NOW.getTime() + 86_400_000)),
    "PATCH",
    `/tasks/${ref}`,
    body,
    asMember,
  );

async function insertHourOn(ref: string) {
  const { id } = await readTask(await call(app, "GET", `/tasks/${ref}`));
  return insertHour(id, memberId);
}

describe("POST /api/projects/:id/tasks", () => {
  it("assigns a new task to its creator and starts it in To do", async () => {
    const task = await createTask({}, asMember);

    expect(task).toMatchObject({
      key: "SHOP-1",
      title: "Login",
      status: "todo",
      priority: 0,
      labels: [],
      assigneeId: memberId,
      createdBy: memberId,
      finishedAt: null,
    });
  });

  it("numbers the subtasks after their parent and gives them its assignee", async () => {
    const task = await createTask({
      assigneeId: memberId,
      subtasks: [
        { title: "Form" },
        { title: "Endpoint", assigneeId: ownerId },
        { title: "Text", assigneeId: null },
      ],
    });

    expect(task.subtasks.map(({ key, assigneeId }) => ({ key, assigneeId }))).toEqual([
      { key: "SHOP-2", assigneeId: memberId },
      { key: "SHOP-3", assigneeId: ownerId },
      { key: "SHOP-4", assigneeId: null },
    ]);
  });

  it("saves nothing when one subtask is not valid", async () => {
    await deactivate(memberId);

    const res = await call(app, "POST", `/projects/${shopId}/tasks`, {
      title: "Login",
      subtasks: [{ title: "Form" }, { title: "Endpoint", assigneeId: memberId }],
    });

    expect(res.status).toBe(400);
    expect(await db.$count(tasks)).toBe(0);
    expect((await createTask()).key).toBe("SHOP-1");
  });

  it("gives two tasks created at once different numbers", async () => {
    const created = await Promise.all([createFamily(), createFamily()]);
    const keys = created.flatMap((task) => [task.key, ...task.subtasks.map(({ key }) => key)]);

    expect(new Set(keys).size).toBe(6);
  });

  it("never gives a deleted task's number to another", async () => {
    await createTask();
    await call(app, "DELETE", "/tasks/SHOP-1");

    expect((await createTask()).key).toBe("SHOP-2");
  });

  it("opens a task created as Done when it has subtasks", async () => {
    expect((await createFamily({ status: "done" })).status).toBe("in_progress");
  });

  it("rejects a task in an archived project", async () => {
    await db.update(projects).set({ archivedAt: FIXED_NOW }).where(eq(projects.id, shopId));

    const res = await call(app, "POST", `/projects/${shopId}/tasks`, { title: "Login" });

    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown project", async () => {
    const res = await call(app, "POST", `/projects/${UNKNOWN_ID}/tasks`, { title: "Login" });

    expect(res.status).toBe(404);
  });

  it.each(["createdBy", "number", "projectId", "parentId"])(
    "doesn't accept %s from the caller",
    async (field) => {
      const res = await call(app, "POST", `/projects/${shopId}/tasks`, {
        title: "Login",
        [field]: UNKNOWN_ID,
      });

      expect(res.status).toBe(400);
    },
  );

  it("rejects 51 subtasks", async () => {
    const subtasks = Array.from({ length: 51 }, () => ({ title: "Part" }));
    const res = await call(app, "POST", `/projects/${shopId}/tasks`, { title: "Login", subtasks });

    expect(res.status).toBe(400);
  });
});

describe("POST /api/tasks/:id/subtasks", () => {
  const addTo = (ref: string, titles: string[]) =>
    call(app, "POST", `/tasks/${ref}/subtasks`, { subtasks: titles.map((title) => ({ title })) });

  it("adds them to the parent and leaves a To do parent as it is", async () => {
    await createTask();

    const res = await addTo("SHOP-1", ["Form", "Endpoint"]);
    const body = createdSubtasksSchema.parse(await res.json());

    expect(res.status).toBe(201);
    expect(body.changed).toEqual([]);
    expect(body.subtasks.map(({ key, parent }) => [key, parent?.key])).toEqual([
      ["SHOP-2", "SHOP-1"],
      ["SHOP-3", "SHOP-1"],
    ]);
  });

  it("reopens a parent that was Done", async () => {
    await createTask({ status: "done" });

    await addTo("SHOP-1", ["Form"]);

    expect(await statuses()).toEqual({ "SHOP-1": "in_progress", "SHOP-2": "todo" });
    expect((await readTask(await call(app, "GET", "/tasks/SHOP-1"))).finishedAt).toBeNull();
  });

  it("rejects a subtask of a subtask", async () => {
    await createFamily();

    expect((await addTo("SHOP-2", ["Deeper"])).status).toBe(400);
    expect(await db.$count(tasks)).toBe(3);
  });

  it("leaves a new subtask unassigned when its parent's assignee is inactive", async () => {
    await createTask({ assigneeId: memberId });
    await deactivate(memberId);

    const body = createdSubtasksSchema.parse(await (await addTo("SHOP-1", ["Form"])).json());

    expect(body.subtasks[0]?.assigneeId).toBeNull();
  });

  it("can't be put under a parent in another project, even by the database", async () => {
    const task = await createTask();
    const otherProjectId = await insertProject("MOB");

    await expect(
      db.insert(tasks).values({
        projectId: otherProjectId,
        parentId: task.id,
        number: 1,
        title: "Stray",
        createdBy: ownerId,
      }),
    ).rejects.toThrow();
  });
});

describe("GET /api/projects/:id/tasks", () => {
  async function finishDaysAgo(ref: string, days: number, milliseconds = 0) {
    const finishedAt = new Date(FIXED_NOW.getTime() - days * 86_400_000 - milliseconds);
    await db
      .update(tasks)
      .set({ finishedAt })
      .where(eq(tasks.number, Number(ref.split("-")[1])));
  }

  it("returns parents with their subtasks inside, and time with subtasks", async () => {
    const task = await createFamily();
    await insertHour(task.id);
    await insertHour(task.subtasks[0]?.id ?? null, memberId);

    const { tasks: listed } = await readBoard(await call(app, "GET", `/projects/${shopId}/tasks`));

    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ trackedMinutes: 60, totalMinutes: 120, subtaskCount: 2 });
    expect(listed[0]?.subtasks.map(({ key, trackedMinutes }) => [key, trackedMinutes])).toEqual([
      ["SHOP-2", 60],
      ["SHOP-3", 0],
    ]);
  });

  it("counts a running timer up to now", async () => {
    const task = await createTask();
    await insertEntry(db, {
      userId: memberId,
      taskId: task.id,
      projectId: shopId,
      startedAt: "2026-12-16T05:35:00Z",
      endedAt: null,
    });

    const { tasks: listed } = await readBoard(await call(app, "GET", `/projects/${shopId}/tasks`));

    expect(listed[0]?.trackedMinutes).toBe(25);
  });

  it("shows tasks finished in the last 14 days and counts the older ones", async () => {
    await createTask({ status: "done" });
    await createTask({ status: "done" });
    await finishDaysAgo("SHOP-1", 14);
    await finishDaysAgo("SHOP-2", 14, 1);

    const recent = await readBoard(await call(app, "GET", `/projects/${shopId}/tasks`));

    expect(recent.tasks.map(({ key }) => key)).toEqual(["SHOP-1"]);
    expect(recent.hiddenDoneCount).toBe(1);
  });

  it("shows every finished task when asked for all", async () => {
    await createTask({ status: "done" });
    await finishDaysAgo("SHOP-1", 200);

    const all = await readBoard(await call(app, "GET", `/projects/${shopId}/tasks?done=all`));

    expect(all.tasks.map(({ key }) => key)).toEqual(["SHOP-1"]);
    expect(all.hiddenDoneCount).toBe(0);
  });
});

describe("GET /api/tasks/:id", () => {
  it("shows the owner who logged what", async () => {
    const task = await createFamily();
    await insertHour(task.id);
    await insertHour(task.subtasks[0]?.id ?? null, memberId);
    await insertHour(task.id, memberId, "2026-12-14");

    const detail = await readTask(await call(app, "GET", "/tasks/SHOP-1"));

    expect(detail.minutesByPerson).toEqual([
      { userId: memberId, minutes: 120 },
      { userId: ownerId, minutes: 60 },
    ]);
  });

  it("shows a member the total, and only their own part", async () => {
    const task = await createTask();
    await insertHour(task.id);
    await insertHour(task.id, memberId);

    const detail = await readTask(await call(app, "GET", "/tasks/SHOP-1", undefined, asMember));

    expect(detail.totalMinutes).toBe(120);
    expect(detail.minutesByPerson).toEqual([{ userId: memberId, minutes: 60 }]);
  });

  it("finds a task by its id and by its number in any case", async () => {
    const task = await createTask();

    expect((await readTask(await call(app, "GET", `/tasks/${task.id}`))).key).toBe("SHOP-1");
    expect((await readTask(await call(app, "GET", "/tasks/shop-1"))).id).toBe(task.id);
  });

  it.each([UNKNOWN_ID, "SHOP-99", "NOPE-1", "not-a-task"])("returns 404 for %s", async (ref) => {
    expect((await call(app, "GET", `/tasks/${ref}`)).status).toBe(404);
  });
});

describe("GET /api/tasks", () => {
  it("lists the caller's open tasks and subtasks with their parent", async () => {
    await createTask({ subtasks: [{ title: "Form", assigneeId: memberId }] });
    await createTask({ assigneeId: memberId, status: "done" });

    const own = await readTasks(await call(app, "GET", "/tasks?assignee=me", undefined, asMember));

    expect(own.map(({ key, parent }) => [key, parent?.title])).toEqual([["SHOP-2", "Login"]]);
  });

  it("leaves out tasks of archived projects", async () => {
    await createTask();
    await db.update(projects).set({ archivedAt: FIXED_NOW });

    expect(await readTasks(await call(app, "GET", "/tasks?assignee=me"))).toEqual([]);
  });

  it("searches everyone's open tasks, the caller's first", async () => {
    await createTask({ title: "Login page", assigneeId: ownerId });
    await createTask({ title: "Login endpoint", assigneeId: memberId });
    await createTask({ title: "Login text", status: "done" });

    const found = await readTasks(await call(app, "GET", "/tasks?q=login", undefined, asMember));

    expect(found.map(({ key }) => key)).toEqual(["SHOP-2", "SHOP-1"]);
  });
});

describe("GET /api/tasks/labels", () => {
  it("returns each label in use once", async () => {
    await createTask({ labels: ["Bug", "Backend"] });
    await createTask({ labels: ["Bug"] });

    expect(await (await call(app, "GET", "/tasks/labels")).json()).toEqual(["Backend", "Bug"]);
  });
});

describe("GET /api/search", () => {
  const search = async (query: string) => {
    const res = await call(app, "GET", `/search?q=${encodeURIComponent(query)}`);
    return searchResultsSchema.parse(await res.json());
  };

  it("finds projects by name and tasks by title, finished ones last", async () => {
    await createTask({ title: "Shop window", status: "done" });
    await createTask({ title: "Shop sign" });

    const found = await search("shop");

    expect(found.projects.map(({ key }) => key)).toEqual(["SHOP"]);
    expect(found.tasks.map(({ key }) => key)).toEqual(["SHOP-2", "SHOP-1"]);
  });

  it("offers projects and open tasks before anything is typed", async () => {
    await createTask({ title: "Finished", status: "done" });
    await createTask({ title: "Open" });

    const found = await search("");

    expect(found.projects.map(({ key }) => key)).toEqual(["SHOP"]);
    expect(found.tasks.map(({ title }) => title)).toEqual(["Open", "Finished"]);
  });

  it("leaves out archived projects and their tasks", async () => {
    await createTask({ title: "Shop window" });
    await db.update(projects).set({ archivedAt: FIXED_NOW });

    expect(await search("shop")).toEqual({ projects: [], tasks: [] });
    expect(await search("")).toEqual({ projects: [], tasks: [] });
  });

  it("puts the exact number first", async () => {
    for (let index = 0; index < 11; index++) {
      await createTask({ title: "Part" });
    }

    expect((await search("shop-1")).tasks.map(({ key }) => key).slice(0, 1)).toEqual(["SHOP-1"]);
  });

  it("treats % as a character, not a wildcard", async () => {
    await createTask({ title: "Discount" });
    await createTask({ title: "Discount of 10%" });

    expect((await search("%")).tasks.map(({ title }) => title)).toEqual(["Discount of 10%"]);
  });
});

describe("PATCH /api/tasks/:id", () => {
  it("changes only the fields that were sent", async () => {
    await createTask({ priority: 3, labels: ["Bug"], clientTicket: "ACME-41" });

    const { task } = await readPatch(
      await call(app, "PATCH", "/tasks/SHOP-1", { title: "Sign in" }),
    );

    expect(task).toMatchObject({
      title: "Sign in",
      priority: 3,
      labels: ["Bug"],
      clientTicket: "ACME-41",
    });
  });

  it("sets the finish time on Done and clears it on leaving", async () => {
    await createTask();

    const done = await readPatch(await setStatus("SHOP-1", "done"));
    const reopened = await readPatch(await setStatus("SHOP-1", "todo"));

    expect(done.task.finishedAt).toBe(FIXED_NOW.toISOString());
    expect(reopened.task.finishedAt).toBeNull();
  });

  it("lists the open subtasks instead of closing a parent", async () => {
    await createFamily();
    await setStatus("SHOP-2", "done");

    const res = await setStatus("SHOP-1", "done");
    const error = await readError(res);

    expect(res.status).toBe(409);
    expect(error.code).toBe("conflict");
    expect(openSubtasksDetailsSchema.parse(error.details).openSubtasks).toEqual([
      expect.objectContaining({ key: "SHOP-3", title: "Form validation" }),
    ]);
    expect((await statuses())["SHOP-1"]).toBe("todo");
  });

  it("closes a parent with its open subtasks when told to", async () => {
    const family = await createFamily();

    const { changed } = await readPatch(await setStatus("SHOP-1", "done", { closeSubtasks: true }));

    expect(changed).toHaveLength(3);
    expect(changed).toContainEqual({ id: family.id, from: "todo", to: "done" });
    expect(Object.values(await statuses())).toEqual(["done", "done", "done"]);
  });

  it("moves a To do parent along with its subtask", async () => {
    await createFamily();

    await setStatus("SHOP-2", "in_review");

    expect(await statuses()).toEqual({
      "SHOP-1": "in_progress",
      "SHOP-2": "in_review",
      "SHOP-3": "todo",
    });
  });

  it("stops the mover's own timer on a finished task", async () => {
    const task = await createTask();
    const running = await insertEntry(db, {
      userId: ownerId,
      taskId: task.id,
      projectId: shopId,
      startedAt: "2026-12-16T05:00:00Z",
      endedAt: null,
    });

    const { stopped } = await readPatch(await setStatus("SHOP-1", "done"));

    expect(stopped).toMatchObject({ id: running.id, endedAt: FIXED_NOW.toISOString() });
  });

  it("keeps someone else's timer running", async () => {
    const task = await createTask();
    await insertEntry(db, {
      userId: memberId,
      taskId: task.id,
      projectId: shopId,
      startedAt: "2026-12-16T05:00:00Z",
      endedAt: null,
    });

    const { stopped } = await readPatch(await setStatus("SHOP-1", "done"));

    expect(stopped).toBeNull();
    expect((await allEntries())[0]?.endedAt).toBeNull();
  });

  it("keeps the mover's timer running on another task", async () => {
    await createTask();
    const other = await createTask();
    await insertEntry(db, {
      userId: ownerId,
      taskId: other.id,
      projectId: shopId,
      startedAt: "2026-12-16T05:00:00Z",
      endedAt: null,
    });

    await setStatus("SHOP-1", "done");

    expect((await allEntries())[0]?.endedAt).toBeNull();
  });

  it("rejects giving a task to an inactive person", async () => {
    await createTask();
    await deactivate(memberId);

    const res = await call(app, "PATCH", "/tasks/SHOP-1", { assigneeId: memberId });

    expect(res.status).toBe(400);
    expect(readIssuePaths((await readError(res)).details)).toEqual([["assigneeId"]]);
  });

  it("still edits a task that an inactive person already has", async () => {
    await createTask({ assigneeId: memberId });
    await deactivate(memberId);

    const res = await call(app, "PATCH", "/tasks/SHOP-1", { assigneeId: memberId, priority: 2 });

    expect((await readPatch(res)).task).toMatchObject({ assigneeId: memberId, priority: 2 });
  });

  it("doesn't move a task to another project", async () => {
    await createTask();
    const projectId = await insertProject("MOB");

    expect((await call(app, "PATCH", "/tasks/SHOP-1", { projectId })).status).toBe(400);
  });
});

describe("POST /api/tasks/undo-status", () => {
  const undo = (body: unknown, headers = {}) =>
    call(app, "POST", "/tasks/undo-status", body, headers);

  it("puts every status back and lets the stopped timer run on", async () => {
    await createFamily();
    const { started } = await readTimerStart(await startOn("SHOP-2"));
    const later = buildApp(db, pool, () => new Date(FIXED_NOW.getTime() + 60_000));
    const before = await statuses();
    const { changed, stopped } = await readPatch(
      await call(later, "PATCH", "/tasks/SHOP-1", { status: "done", closeSubtasks: true }),
    );
    expect(stopped?.id).toBe(started.id);

    const res = await undo({ changed, resumeEntryId: stopped?.id });

    expect(res.status).toBe(204);
    expect(await statuses()).toEqual(before);
    expect((await allEntries()).map(({ id, endedAt }) => [id, endedAt])).toEqual([
      [started.id, null],
    ]);
  });

  it("puts nothing back when one task has changed since", async () => {
    await createFamily();
    const { changed } = await readPatch(await setStatus("SHOP-1", "done", { closeSubtasks: true }));
    await setStatus("SHOP-3", "in_review");
    const before = await statuses();

    const res = await undo({ changed });

    expect(res.status).toBe(409);
    expect(await statuses()).toEqual(before);
  });

  it("puts no status back when the timer can't run on", async () => {
    await createTask();
    await insertHour(null);
    const other = await insertHour(null, memberId);
    const { changed } = await readPatch(await setStatus("SHOP-1", "done"));

    const res = await undo({ changed, resumeEntryId: other.id });

    expect(res.status).toBe(404);
    expect(await statuses()).toEqual({ "SHOP-1": "done" });
  });

  it("brings back the original finish time of a task reopened by mistake", async () => {
    await createTask({ status: "done" });
    const finishedAt = new Date("2026-11-01T03:00:00Z");
    await db.update(tasks).set({ finishedAt });
    const { changed } = await readPatch(await setStatus("SHOP-1", "todo"));

    await undo({ changed });

    const task = await readTask(await call(app, "GET", "/tasks/SHOP-1"));
    expect(task).toMatchObject({ status: "done", finishedAt: finishedAt.toISOString() });
  });

  it("never takes a finish time in the future", async () => {
    const task = await createTask();
    const changed = [
      { id: task.id, from: "done", to: "todo", finishedAt: "2030-01-01T00:00:00.000Z" },
    ];

    await undo({ changed });

    const restored = await readTask(await call(app, "GET", "/tasks/SHOP-1"));
    expect(restored.finishedAt).toBe(FIXED_NOW.toISOString());
  });
});

describe("undoing in a family that changed meanwhile", () => {
  const undo = (changed: unknown) => call(app, "POST", "/tasks/undo-status", { changed });

  it("doesn't reopen a subtask under a parent someone finished", async () => {
    await createTask({ subtasks: [{ title: "Form" }] });
    const { changed } = await readPatch(await setStatus("SHOP-2", "done"));
    await call(app, "PATCH", "/tasks/SHOP-1", { status: "done" }, asMember);

    expect((await undo(changed)).status).toBe(409);
    expect(await statuses()).toEqual({ "SHOP-1": "done", "SHOP-2": "done" });
  });

  it("doesn't finish a parent that got an open subtask", async () => {
    await createTask({ status: "done" });
    const { changed } = await readPatch(await setStatus("SHOP-1", "todo"));
    await call(app, "POST", "/tasks/SHOP-1/subtasks", { subtasks: [{ title: "Form" }] }, asMember);

    expect((await undo(changed)).status).toBe(409);
    expect(await statuses()).toEqual({ "SHOP-1": "todo", "SHOP-2": "todo" });
  });

  it("puts back only one of two undos that don't fit together, at the same moment", async () => {
    const parent = await createTask({ subtasks: [{ title: "Form" }] });
    const finishedSubtask = await readPatch(await setStatus("SHOP-2", "done"));
    await setStatus("SHOP-1", "done");
    const reopenedParent = await readPatch(await setStatus("SHOP-1", "in_progress"));
    const other = await pool.connect();

    try {
      await other.query("begin");
      await other.query("select id from tasks where id = $1 for update", [parent.id]);
      const undos = [undo(finishedSubtask.changed), undo(reopenedParent.changed)];
      await waitForBlockedQueries(pool, 2);
      await other.query("commit");

      const answers = (await Promise.all(undos)).map(({ status }) => status);
      expect(answers.sort()).toEqual([204, 409]);
    } finally {
      other.release();
    }
  });
});

describe("PATCH /api/tasks/:id with the values it expects", () => {
  it("puts a value back that nobody changed", async () => {
    await createTask({ dueDate: "2026-12-29" });
    await call(app, "PATCH", "/tasks/SHOP-1", { assigneeId: null, dueDate: null });

    const res = await call(app, "PATCH", "/tasks/SHOP-1", {
      assigneeId: ownerId,
      expected: { assigneeId: null },
    });

    expect(await readPatch(res)).toMatchObject({ task: { assigneeId: ownerId, dueDate: null } });
  });

  it.each([
    [{ assigneeId: "member" }, { assigneeId: null }],
    [{ dueDate: "2027-01-05" }, { dueDate: null }],
  ])("changes nothing after someone else set %o", async (theirs, expected) => {
    await createTask({ assigneeId: null });
    const change = "assigneeId" in theirs ? { assigneeId: memberId } : theirs;
    await call(app, "PATCH", "/tasks/SHOP-1", change, asMember);
    const before = await db.select().from(tasks);

    const res = await call(app, "PATCH", "/tasks/SHOP-1", {
      assigneeId: ownerId,
      dueDate: "2026-12-29",
      expected,
    });

    expect(res.status).toBe(409);
    expect(await db.select().from(tasks)).toEqual(before);
  });

  it.each([
    [{ title: "Theirs" }, { title: "Login" }],
    [{ description: "Theirs" }, { description: "" }],
    [{ clientTicket: "ACME-1" }, { clientTicket: "" }],
  ])("doesn't write over a text someone else saved as %o", async (theirs, expected) => {
    await createTask();
    await call(app, "PATCH", "/tasks/SHOP-1", theirs, asMember);
    const [field = ""] = Object.keys(theirs);

    const res = await call(app, "PATCH", "/tasks/SHOP-1", { [field]: "MINE-1", expected });

    expect(res.status).toBe(409);
    expect(await readTask(await call(app, "GET", "/tasks/SHOP-1"))).toMatchObject(theirs);
  });

  it("accepts a text that was saved already, when only its answer got lost", async () => {
    await createTask();
    const save = { title: "Sign in", expected: { title: "Login" } };
    await call(app, "PATCH", "/tasks/SHOP-1", save);

    expect((await call(app, "PATCH", "/tasks/SHOP-1", save)).status).toBe(200);
  });

  it("only takes fields it can compare", async () => {
    await createTask();

    const res = await call(app, "PATCH", "/tasks/SHOP-1", { expected: { status: "todo" } });

    expect(res.status).toBe(400);
  });

  it("answers with the values it replaced, whatever the caller's screen showed", async () => {
    await createTask({ dueDate: "2026-12-29" });
    await call(app, "PATCH", "/tasks/SHOP-1", { dueDate: "2027-01-05" }, asMember);

    const res = await call(app, "PATCH", "/tasks/SHOP-1", { dueDate: "2027-01-09" });

    expect((await readPatch(res)).replaced).toEqual({ assigneeId: ownerId, dueDate: "2027-01-05" });
  });
});

describe("POST /api/tasks/undo-create", () => {
  const undo = (ids: string[], changed: unknown[] = [], headers = {}) =>
    call(app, "POST", "/tasks/undo-create", { ids, changed }, headers);

  async function addThree() {
    await createTask({ status: "done" });
    const res = await call(app, "POST", "/tasks/SHOP-1/subtasks", {
      subtasks: ["a", "b", "c"].map((title) => ({ title })),
    });
    const { subtasks, changed } = createdSubtasksSchema.parse(await res.json());

    return { ids: subtasks.map(({ id }) => id), changed };
  }

  it("removes the whole list and closes the parent it reopened", async () => {
    const { ids, changed } = await addThree();

    expect((await undo(ids, changed)).status).toBe(204);

    expect(await statuses()).toEqual({ "SHOP-1": "done" });
    const events = await (await call(app, "GET", "/tasks/SHOP-1/events")).json();
    expect(events).toMatchObject({ events: [{ kind: "created" }] });
  });

  it("corrects the history of every parent it removes subtasks from", async () => {
    const added: string[] = [];
    await createTask();
    await createTask();

    for (const ref of ["SHOP-1", "SHOP-2"]) {
      const res = await call(app, "POST", `/tasks/${ref}/subtasks`, {
        subtasks: [{ title: "a" }, { title: "b" }],
      });
      added.push(...createdSubtasksSchema.parse(await res.json()).subtasks.map(({ id }) => id));
    }

    expect((await undo(added)).status).toBe(204);

    for (const ref of ["SHOP-1", "SHOP-2"]) {
      const events = await (await call(app, "GET", `/tasks/${ref}/events`)).json();
      expect(events).toMatchObject({ events: [{ kind: "created" }] });
    }
  });

  it("rejects a task that is named twice", async () => {
    const task = await createTask();

    expect((await undo([task.id, task.id])).status).toBe(400);
    expect(await db.$count(tasks)).toBe(1);
  });

  it("removes a task that was just added", async () => {
    const task = await createTask();

    expect((await undo([task.id])).status).toBe(204);
    expect(await db.$count(tasks)).toBe(0);
  });

  it.each<[string, () => Promise<unknown>]>([
    ["has a comment", () => call(app, "POST", "/tasks/SHOP-3/comments", { body: "Hi" }, asMember)],
    ["was changed", () => tomorrowPatch("SHOP-3", { title: "Better" })],
    ["has time", () => insertHourOn("SHOP-3")],
    ["was deleted", () => call(app, "DELETE", "/tasks/SHOP-3")],
  ])("removes nothing when one of them %s", async (_what, use) => {
    const { ids, changed } = await addThree();
    await use();
    const before = await statuses();

    expect((await undo(ids, changed)).status).toBe(409);
    expect(await statuses()).toEqual(before);
  });

  it("removes nothing when a new task already has subtasks", async () => {
    const task = await createTask({ subtasks: [{ title: "Form" }] });

    expect((await undo([task.id])).status).toBe(409);
    expect(await db.$count(tasks)).toBe(2);
  });

  it("is refused for tasks someone else created, also for the owner", async () => {
    const task = await createTask({}, asMember);

    expect((await undo([task.id])).status).toBe(409);
    expect(await db.$count(tasks)).toBe(1);
  });

  it("waits for a comment that is being written, and then keeps the task", async () => {
    const task = await createTask();
    const other = await pool.connect();

    try {
      await other.query("begin");
      await other.query("select id from tasks where id = $1 for key share", [task.id]);
      await other.query(
        "insert into task_events (task_id, actor_id, kind, body, created_at) values ($1, $2, 'comment', 'Hi', now())",
        [task.id, memberId],
      );
      const undoing = undo([task.id]);
      await waitForBlockedQueries(pool, 1);
      await other.query("commit");

      expect((await undoing).status).toBe(409);
      expect(await db.$count(tasks)).toBe(1);
    } finally {
      other.release();
    }
  });
});

describe("finishing a task in the moment its timer started", () => {
  it("stops the timer after the shortest possible time", async () => {
    await createTask();
    await startOn("SHOP-1");

    const { stopped } = await readPatch(await setStatus("SHOP-1", "done"));

    expect(stopped?.endedAt).toBe(new Date(FIXED_NOW.getTime() + 1).toISOString());
  });
});

describe("the limits of long lists", () => {
  const insertMany = (count: number, labels: string) =>
    pool.query(
      `insert into tasks (project_id, number, title, assignee_id, created_by, labels)
       select $1, n, 'Task ' || n, $2, $2, ${labels} from generate_series(1, $3::int) n`,
      [shopId, ownerId, count],
    );

  it("shows at most 500 own tasks and 200 labels", async () => {
    await insertMany(501, "array['Label ' || n]");

    const own = await readTasks(await call(app, "GET", "/tasks?assignee=me"));
    const labels = await (await call(app, "GET", "/tasks/labels")).json();

    expect(own).toHaveLength(500);
    expect(labels).toHaveLength(200);
  });

  it("finds at most 8 tasks", async () => {
    await insertMany(9, "'{}'");

    const found = await call(app, "GET", "/search?q=task");

    expect(searchResultsSchema.parse(await found.json()).tasks).toHaveLength(8);
    expect(await readTasks(await call(app, "GET", "/tasks?q=task"))).toHaveLength(8);
  });
});

describe("POST /api/timer/undo-start", () => {
  const later = buildApp(db, pool, () => new Date(FIXED_NOW.getTime() + 60_000));

  async function switchToLogin() {
    await createTask();
    const first = await readTimerStart(
      await call(app, "POST", "/timer/start", { title: "Call with the client" }),
    );
    const second = await readTimerStart(
      await call(later, "POST", "/timer/start", { taskId: "SHOP-1", note: "Long note" }),
    );
    expect(second.stopped?.id).toBe(first.started.id);

    return {
      first: first.started,
      second: second.started,
      body: {
        startedEntryId: second.started.id,
        stoppedEntryId: second.stopped?.id,
        changed: second.changed,
      },
    };
  }

  const undoStart = (body: unknown, headers = {}) =>
    call(later, "POST", "/timer/undo-start", body, headers);

  it("removes the new timer, runs the old one on and puts the task back", async () => {
    const { first, second, body } = await switchToLogin();

    const res = await undoStart(body);

    expect(await readEntry(res)).toMatchObject({ id: second.id, note: "Long note" });
    expect((await allEntries()).map(({ id, endedAt }) => [id, endedAt])).toEqual([
      [first.id, null],
    ]);
    expect(await statuses()).toEqual({ "SHOP-1": "todo" });
  });

  it("keeps the new timer running when the task has changed since", async () => {
    const { second, body } = await switchToLogin();
    await setStatus("SHOP-1", "in_review");

    const res = await undoStart(body);

    expect(res.status).toBe(409);
    expect((await allEntries()).filter((entry) => entry.endedAt === null)).toEqual([
      expect.objectContaining({ id: second.id }),
    ]);
    expect(await statuses()).toEqual({ "SHOP-1": "in_review" });
  });

  it("doesn't remove an entry that was stopped already", async () => {
    const { body } = await switchToLogin();
    const muchLater = buildApp(db, pool, () => new Date(FIXED_NOW.getTime() + 120_000));
    await call(muchLater, "POST", "/timer/stop", {});

    const res = await call(muchLater, "POST", "/timer/undo-start", body);

    expect(res.status).toBe(409);
    expect(await db.$count(entries)).toBe(2);
  });

  it("doesn't reach someone else's timer", async () => {
    const { body } = await switchToLogin();

    const res = await undoStart(body, asMember);

    expect(res.status).toBe(404);
    expect(await db.$count(entries)).toBe(2);
  });
});

describe("POST /api/timer/resume", () => {
  const resume = (entryId: string) => call(app, "POST", "/timer/resume", { entryId });

  it("lets the last entry run on from its original start", async () => {
    const entry = await insertHour(null);

    const resumed = await readEntry(await resume(entry.id));

    expect(resumed).toMatchObject({
      id: entry.id,
      startedAt: "2026-12-15T02:00:00.000Z",
      endedAt: null,
    });
  });

  it("refuses while another timer runs", async () => {
    const entry = await insertHour(null);
    await call(app, "POST", "/timer/start", { title: "Other" });

    expect((await resume(entry.id)).status).toBe(409);
  });

  it("refuses when there is a later entry", async () => {
    const entry = await insertHour(null);
    await insertHour(null, ownerId, "2026-12-16");

    expect((await resume(entry.id)).status).toBe(409);
  });

  it("says so when another entry is being saved after it", async () => {
    const last = await insertHour(null);
    const other = await pool.connect();

    try {
      await other.query("begin");
      await other.query(
        `insert into entries (user_id, title, note, started_at, ended_at)
         values ($1, 'Later', '', '2026-12-15T05:00:00Z', '2026-12-15T06:00:00Z')`,
        [ownerId],
      );
      const resuming = call(app, "POST", "/timer/resume", { entryId: last.id });
      await waitForBlockedQueries(pool, 1);
      await other.query("commit");
      const res = await resuming;

      expect(res.status).toBe(409);
      expect((await readError(res)).code).toBe("conflict");
    } finally {
      other.release();
    }
  });

  it("doesn't find someone else's entry", async () => {
    const entry = await insertHour(null, memberId);

    expect((await resume(entry.id)).status).toBe(404);
    expect((await allEntries())[0]?.endedAt).not.toBeNull();
  });
});

describe("DELETE /api/tasks/:id", () => {
  it("keeps the hours of the task and its subtasks, without the link", async () => {
    const task = await createFamily();
    await insertHour(task.id);
    await insertHour(task.subtasks[0]?.id ?? null, memberId);
    const before = await allEntries();
    expect(before.every((entry) => entry.taskId !== null)).toBe(true);

    const res = await call(app, "DELETE", "/tasks/SHOP-1");

    expect(res.status).toBe(204);
    expect(await db.$count(tasks)).toBe(0);
    expect(await allEntries()).toEqual(before.map((entry) => ({ ...entry, taskId: null })));
  });

  it("is refused for a member who didn't create the task", async () => {
    await createTask();

    const res = await call(app, "DELETE", "/tasks/SHOP-1", undefined, asMember);

    expect(res.status).toBe(403);
    expect(await db.$count(tasks)).toBe(1);
  });

  it("is allowed for the member who created it, and for the owner", async () => {
    await createTask({}, asMember);
    await createTask({}, asMember);

    expect((await call(app, "DELETE", "/tasks/SHOP-1", undefined, asMember)).status).toBe(204);
    expect((await call(app, "DELETE", "/tasks/SHOP-2")).status).toBe(204);
  });
});

describe("POST /api/timer/start with a task", () => {
  it("copies title, ticket and project, and moves a To do task", async () => {
    const task = await createTask({ clientTicket: "ACME-41" });

    const { started, changed } = await readTimerStart(await startOn("SHOP-1"));

    expect(started).toMatchObject({
      title: "Login",
      ticket: "ACME-41",
      projectId: shopId,
      taskId: task.id,
      taskKey: "SHOP-1",
    });
    expect(changed).toEqual([{ id: task.id, from: "todo", to: "in_progress" }]);
  });

  it("uses the parent's title and ticket for a subtask, and moves both", async () => {
    await createFamily({ clientTicket: "ACME-41" });

    const { started } = await readTimerStart(await startOn("SHOP-3"));

    expect(started).toMatchObject({ title: "Login: Form validation", ticket: "ACME-41" });
    expect(await statuses()).toEqual({
      "SHOP-1": "in_progress",
      "SHOP-2": "todo",
      "SHOP-3": "in_progress",
    });
  });

  it("prefers the subtask's own ticket", async () => {
    await createFamily({ clientTicket: "ACME-41" });
    await call(app, "PATCH", "/tasks/SHOP-2", { clientTicket: "ACME-42" });

    expect((await readTimerStart(await startOn("SHOP-2"))).started.ticket).toBe("ACME-42");
  });

  it.each(["in_review", "done"] as const)("leaves a task that is %s", async (status) => {
    await createTask({ status });

    expect((await readTimerStart(await startOn("SHOP-1"))).changed).toEqual([]);
  });

  it("moves no task when the timer can't start", async () => {
    await createFamily();
    await insertEntry(db, {
      userId: ownerId,
      startedAt: "2026-12-16T05:30:00Z",
      endedAt: "2026-12-16T07:00:00Z",
    });

    const res = await startOn("SHOP-2");

    expect(res.status).toBe(409);
    expect(new Set(Object.values(await statuses()))).toEqual(new Set(["todo"]));
  });

  it("refuses a second timer on the same task and keeps the first running", async () => {
    const task = await createTask();
    const running = await insertEntry(db, {
      userId: ownerId,
      taskId: task.id,
      projectId: shopId,
      startedAt: "2026-12-16T05:00:00Z",
      endedAt: null,
    });

    const res = await startOn("SHOP-1");

    expect((await readError(res)).code).toBe("conflict");
    expect((await allEntries()).map(({ id, endedAt }) => [id, endedAt])).toEqual([
      [running.id, null],
    ]);
  });

  it.each([{ title: "Other" }, { ticket: "ACME-1" }, { projectId: null }])(
    "rejects %o next to a task",
    async (extra) => {
      await createTask();

      const res = await call(app, "POST", "/timer/start", { taskId: "SHOP-1", ...extra });

      expect(res.status).toBe(400);
    },
  );

  it("rejects an unknown task", async () => {
    const res = await startOn("SHOP-9");

    expect(res.status).toBe(400);
    expect(readIssuePaths((await readError(res)).details)).toEqual([["taskId"]]);
  });

  it("lets two people start on parts of one task at once", async () => {
    await createFamily();
    const blocker = await pool.connect();

    try {
      await blocker.query("begin");
      await blocker.query("select 1 from tasks where number = 1 for update");
      const starts = Promise.all([startOn("SHOP-2"), startOn("SHOP-3", asMember)]);
      await waitForBlockedQueries(pool, 2);
      await blocker.query("commit");

      expect((await starts).map((res) => res.status)).toEqual([201, 201]);
    } finally {
      blocker.release();
    }

    expect((await statuses())["SHOP-1"]).toBe("in_progress");
  });

  it.each([
    {
      change: "is given the task",
      send: () => call(app, "PATCH", "/tasks/SHOP-1", { assigneeId: memberId }),
    },
    {
      change: "is the assignee of new subtasks on it",
      send: () =>
        call(app, "POST", "/tasks/SHOP-1/subtasks", {
          subtasks: [{ title: "Form", assigneeId: memberId }],
        }),
    },
  ])("lets someone start while that person $change", async ({ send }) => {
    await createTask();
    const blocker = await pool.connect();

    try {
      await blocker.query("begin");
      await blocker.query("select 1 from tasks where number = 1 for update");
      const changed = send();
      await waitForBlockedQueries(pool, 1);
      const started = startOn("SHOP-1", asMember);
      await waitForBlockedQueries(pool, 2);
      await blocker.query("commit");

      expect((await changed).ok).toBe(true);
      expect((await started).status).toBe(201);
    } finally {
      blocker.release();
    }
  });
});

describe("entries with a task", () => {
  const times = { startedAt: "2026-12-15T02:00:00Z", endedAt: "2026-12-15T03:00:00Z" };

  it("take what isn't sent from the task, and leave its status alone", async () => {
    await createTask({ clientTicket: "ACME-41" });

    const res = await call(app, "POST", "/entries", { taskId: "SHOP-1", ...times });

    expect(await readEntry(res)).toMatchObject({
      title: "Login",
      ticket: "ACME-41",
      projectId: shopId,
      taskKey: "SHOP-1",
    });
    expect(await statuses()).toEqual({ "SHOP-1": "todo" });
  });

  it("need a title when there is no task", async () => {
    const res = await call(app, "POST", "/entries", times);

    expect(readIssuePaths((await readError(res)).details)).toEqual([["title"]]);
  });

  it("can't be in another project than the task", async () => {
    await createTask();
    const projectId = await insertProject("MOB");

    const res = await call(app, "POST", "/entries", { taskId: "SHOP-1", projectId, ...times });

    expect(res.status).toBe(400);
    expect(await db.$count(entries)).toBe(0);
  });

  it("keep their title and ticket when linked afterwards", async () => {
    await createTask({ clientTicket: "ACME-41" });
    const entry = await insertEntry(db, {
      userId: ownerId,
      title: "Old title",
      ticket: "OLD-1",
      ...times,
    });

    const res = await call(app, "PATCH", `/entries/${entry.id}`, { taskId: "SHOP-1" });

    expect(await readEntry(res)).toMatchObject({
      title: "Old title",
      ticket: "OLD-1",
      projectId: shopId,
      taskKey: "SHOP-1",
    });
    expect((await readTask(await call(app, "GET", "/tasks/SHOP-1"))).totalMinutes).toBe(60);
  });

  it("can't move to another project while they have a task", async () => {
    const task = await createTask();
    const entry = await insertHour(task.id);

    const res = await call(app, "PATCH", `/entries/${entry.id}`, { projectId: null });

    expect(res.status).toBe(400);
  });

  it("can drop the task and change project in one go", async () => {
    const task = await createTask();
    const entry = await insertHour(task.id);
    const patch = { taskId: null, projectId: null };

    const res = await call(app, "PATCH", `/entries/${entry.id}`, patch);

    expect(await readEntry(res)).toMatchObject({ taskId: null, taskKey: null, projectId: null });
  });

  it("don't change when the task is renamed", async () => {
    await createTask({ clientTicket: "ACME-41" });
    await call(app, "POST", "/entries", { taskId: "SHOP-1", ...times });
    const before = await allEntries();

    await call(app, "PATCH", "/tasks/SHOP-1", { title: "Sign in", clientTicket: "ACME-99" });

    expect(await allEntries()).toEqual(before);
  });
});

describe("a project's short code", () => {
  const rename = (key: string) => call(app, "PATCH", `/projects/${shopId}`, { key, name: "Shop" });

  it("can change until the first task exists", async () => {
    expect((await rename("STORE")).status).toBe(200);
  });

  it("can't change after that, while other fields still can", async () => {
    await createTask();

    expect((await rename("STORE")).status).toBe(409);
    expect((await rename("SHOP")).status).toBe(200);
  });
});
