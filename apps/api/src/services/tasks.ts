import {
  type Database,
  type EntryRow,
  entries,
  projects,
  type TaskRow,
  type Transaction,
  taskEvents,
  tasks,
  users,
} from "@jejak/db";
import type { Entry } from "@jejak/shared/entries";
import { AppError } from "@jejak/shared/errors";
import { taskKey } from "@jejak/shared/task-ref";
import { addSubtasks, moveTask, openSubtasks, type StatusChange } from "@jejak/shared/task-status";
import {
  type CreateTaskInput,
  type DoneScope,
  MAX_LABEL_CHOICES,
  MAX_OWN_TASKS,
  type NewSubtask,
  type PatchTaskInput,
  type PatchTaskResponse,
  type ProjectTasks,
  RECENTLY_DONE_DAYS,
  type Task,
  type TaskDetail,
  type TaskWithSubtasks,
  type UndoCreateInput,
  type UndoStartInput,
  type UndoStatusInput,
} from "@jejak/shared/tasks";
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  getTableColumns,
  gte,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  type SQL,
  sql,
  sum,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type { Actor, Viewer } from "../types";
import { deleteRunningEntry, resumeStoppedEntry, stopTimerOnTasks, toEntry } from "./entries";
import { forgetAddedSubtasks, type NewEvent, recordEvents, statusEvents } from "./task-events";
import { anyOf, findTask, lockFamily, saveStatusChanges, taskNotFound } from "./task-status";
import { lockActiveUser } from "./users";

const MS_PER_DAY = 86_400_000;
const MAX_DONE_TASKS = 500;

const { description: _description, ...listColumns } = getTableColumns(tasks);

type ListedTaskRow = Omit<TaskRow, "description">;

function minutesUntil(now: Date) {
  return sum(
    sql`greatest(0, round(extract(epoch from (coalesce(${entries.endedAt}, ${now.toISOString()}::timestamptz) - ${entries.startedAt})) / 60))`,
  ).mapWith(Number);
}

async function minutesByTask(db: Database, ids: string[], now: Date): Promise<Map<string, number>> {
  const rows = await db
    .select({ taskId: entries.taskId, minutes: minutesUntil(now) })
    .from(entries)
    .where(anyOf(entries.taskId, ids))
    .groupBy(entries.taskId);

  return new Map(rows.flatMap((row) => (row.taskId ? [[row.taskId, row.minutes ?? 0]] : [])));
}

async function projectKeys(db: Database): Promise<Map<string, string>> {
  const rows = await db.select({ id: projects.id, key: projects.key }).from(projects);
  return new Map(rows.map((project) => [project.id, project.key]));
}

function groupByParent(rows: ListedTaskRow[]): Map<string, ListedTaskRow[]> {
  const groups = new Map<string, ListedTaskRow[]>();

  for (const row of rows) {
    if (row.parentId) {
      groups.set(row.parentId, [...(groups.get(row.parentId) ?? []), row]);
    }
  }

  return groups;
}

export async function describeTasks(
  db: Database,
  rows: ListedTaskRow[],
  now: Date,
): Promise<TaskWithSubtasks[]> {
  if (rows.length === 0) {
    return [];
  }

  const ids = rows.map((row) => row.id);
  const parentIds = rows.flatMap((row) => row.parentId ?? []);
  const [subtaskRows, parentRows, keys] = await Promise.all([
    db.select(listColumns).from(tasks).where(anyOf(tasks.parentId, ids)).orderBy(asc(tasks.number)),
    db.select(listColumns).from(tasks).where(anyOf(tasks.id, parentIds)),
    projectKeys(db),
  ]);
  const minutes = await minutesByTask(db, [...ids, ...subtaskRows.map((row) => row.id)], now);
  const subtasksOf = groupByParent(subtaskRows);
  const parents = new Map(parentRows.map((row) => [row.id, row]));
  const keyOf = (row: ListedTaskRow) => taskKey(keys.get(row.projectId) ?? "", row.number);

  const describe = (row: ListedTaskRow, parent: ListedTaskRow | undefined): Task => {
    const subtasks = subtasksOf.get(row.id) ?? [];
    const tracked = minutes.get(row.id) ?? 0;

    return {
      id: row.id,
      key: keyOf(row),
      projectId: row.projectId,
      parent: parent ? { id: parent.id, key: keyOf(parent), title: parent.title } : null,
      title: row.title,
      status: row.status,
      priority: row.priority,
      labels: row.labels,
      assigneeId: row.assigneeId,
      dueDate: row.dueDate,
      clientTicket: row.clientTicket,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      finishedAt: row.finishedAt?.toISOString() ?? null,
      subtaskCount: subtasks.length,
      doneSubtaskCount: subtasks.filter((subtask) => subtask.status === "done").length,
      trackedMinutes: tracked,
      totalMinutes: subtasks.reduce(
        (total, subtask) => total + (minutes.get(subtask.id) ?? 0),
        tracked,
      ),
    };
  };

  return rows.map((row) => ({
    ...describe(row, row.parentId ? parents.get(row.parentId) : undefined),
    subtasks: (subtasksOf.get(row.id) ?? []).map((subtask) => describe(subtask, row)),
  }));
}

export async function describeWithoutSubtasks(
  db: Database,
  rows: ListedTaskRow[],
  now: Date,
): Promise<Task[]> {
  const described = await describeTasks(db, rows, now);
  return described.map(({ subtasks: _subtasks, ...task }) => task);
}

async function assertProjectExists(db: Database | Transaction, projectId: string): Promise<void> {
  const [project] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, projectId));

  if (!project) {
    throw new AppError("not_found", 404, "Project not found");
  }
}

export async function listProjectTasks(
  db: Database,
  projectId: string,
  done: DoneScope,
  now: Date,
): Promise<ProjectTasks> {
  await assertProjectExists(db, projectId);

  const parentsOf = (...conditions: (SQL | undefined)[]) =>
    and(eq(tasks.projectId, projectId), isNull(tasks.parentId), ...conditions);
  const isDone = eq(tasks.status, "done");
  const recentlyDone = gte(
    tasks.finishedAt,
    new Date(now.getTime() - RECENTLY_DONE_DAYS * MS_PER_DAY),
  );
  const [open, finished, [doneTotal]] = await Promise.all([
    db
      .select(listColumns)
      .from(tasks)
      .where(parentsOf(ne(tasks.status, "done")))
      .orderBy(asc(tasks.number)),
    db
      .select(listColumns)
      .from(tasks)
      .where(parentsOf(isDone, done === "recent" ? recentlyDone : undefined))
      .orderBy(desc(tasks.finishedAt), desc(tasks.number))
      .limit(MAX_DONE_TASKS),
    db.select({ count: count() }).from(tasks).where(parentsOf(isDone)),
  ]);

  return {
    tasks: await describeTasks(db, [...open, ...finished], now),
    hiddenDoneCount: (doneTotal?.count ?? 0) - finished.length,
  };
}

export async function findOpenTasks(
  db: Database,
  matches: SQL | undefined,
  order: SQL[],
  limit: number,
): Promise<ListedTaskRow[]> {
  return db
    .select(listColumns)
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(ne(tasks.status, "done"), isNull(projects.archivedAt), matches))
    .orderBy(...order)
    .limit(limit);
}

export async function listOwnOpenTasks(db: Database, userId: string, now: Date): Promise<Task[]> {
  const rows = await findOpenTasks(
    db,
    eq(tasks.assigneeId, userId),
    [sql`${tasks.dueDate} asc nulls last`, desc(tasks.priority), desc(tasks.createdAt)],
    MAX_OWN_TASKS,
  );

  return describeWithoutSubtasks(db, rows, now);
}

export async function listLabels(db: Database): Promise<string[]> {
  const label = sql<string>`unnest(${tasks.labels})`.as("label");
  const rows = await db
    .selectDistinct({ label })
    .from(tasks)
    .orderBy(sql`label`)
    .limit(MAX_LABEL_CHOICES);

  return rows.map((row) => row.label);
}

export async function getTask(
  db: Database,
  ref: string,
  viewer: Viewer,
  now: Date,
): Promise<TaskDetail> {
  const row = await findTask(db, ref);
  const [task] = row ? await describeTasks(db, [row], now) : [];

  if (!row || !task) {
    throw taskNotFound();
  }

  const ids = [task.id, ...task.subtasks.map((subtask) => subtask.id)];
  const [parent, minutesByPerson] = await Promise.all([
    row.parentId ? findTask(db, row.parentId) : null,
    db
      .select({ userId: entries.userId, minutes: minutesUntil(now) })
      .from(entries)
      .where(
        and(
          anyOf(entries.taskId, ids),
          viewer.role === "owner" ? undefined : eq(entries.userId, viewer.userId),
        ),
      )
      .groupBy(entries.userId),
  ]);

  return {
    ...task,
    description: row.description,
    parentClientTicket: parent?.clientTicket ?? null,
    minutesByPerson: minutesByPerson
      .map(({ userId, minutes }) => ({ userId, minutes: minutes ?? 0 }))
      .sort((a, b) => b.minutes - a.minutes),
  };
}

async function findInactive(tx: Transaction, personIds: string[]): Promise<string[]> {
  const active = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(anyOf(users.id, personIds), users.isActive));
  const activeIds = new Set(active.map((person) => person.id));

  return personIds.filter((id) => !activeIds.has(id));
}

async function assertAssignable(
  tx: Transaction,
  personIds: (string | null | undefined)[],
): Promise<void> {
  const chosen = [...new Set(personIds.flatMap((id) => id ?? []))];

  if (chosen.length > 0 && (await findInactive(tx, chosen)).length > 0) {
    throw new AppError("validation_failed", 400, "This person can't be given a task", [
      { path: ["assigneeId"], message: "must be an active person" },
    ]);
  }
}

async function takeNumbers(tx: Transaction, projectId: string, amount: number): Promise<number> {
  const [project] = await tx
    .update(projects)
    .set({ nextTaskNumber: sql`${projects.nextTaskNumber} + ${amount}` })
    .where(and(eq(projects.id, projectId), isNull(projects.archivedAt)))
    .returning({ next: projects.nextTaskNumber });

  if (!project) {
    await assertProjectExists(tx, projectId);
    throw new AppError("validation_failed", 400, "This project is archived", [
      { path: ["projectId"], message: "is archived" },
    ]);
  }

  return project.next - amount;
}

type ParentOfNew = Pick<TaskRow, "id" | "projectId" | "assigneeId">;

async function insertSubtasks(
  tx: Transaction,
  parent: ParentOfNew,
  subtasks: NewSubtask[],
  from: { number: number; createdBy: string; now: Date },
): Promise<ListedTaskRow[]> {
  if (subtasks.length === 0) {
    return [];
  }

  const inherited = parent.assigneeId ? [parent.assigneeId] : [];
  const canInherit = (await findInactive(tx, inherited)).length === 0;
  const defaultAssignee = canInherit ? parent.assigneeId : null;

  return tx
    .insert(tasks)
    .values(
      subtasks.map((subtask, index) => ({
        projectId: parent.projectId,
        parentId: parent.id,
        number: from.number + index,
        title: subtask.title,
        assigneeId: subtask.assigneeId === undefined ? defaultAssignee : subtask.assigneeId,
        dueDate: subtask.dueDate ?? null,
        createdBy: from.createdBy,
        createdAt: from.now,
        updatedAt: from.now,
      })),
    )
    .returning(listColumns);
}

function createdEvents(rows: Pick<TaskRow, "id">[]): NewEvent[] {
  return rows.map(({ id }) => ({ taskId: id, kind: "created" }));
}

export async function createTask(
  db: Database,
  viewer: Viewer,
  projectId: string,
  input: CreateTaskInput,
  now: Date,
): Promise<TaskDetail> {
  const { subtasks = [], assigneeId = viewer.userId, status = "todo", ...fields } = input;

  const id = await db.transaction(async (tx) => {
    const number = await takeNumbers(tx, projectId, 1 + subtasks.length);
    await assertAssignable(tx, [assigneeId, ...subtasks.map((subtask) => subtask.assigneeId)]);

    const startsDone = status === "done" && subtasks.length === 0;
    const [created] = await tx
      .insert(tasks)
      .values({
        ...fields,
        projectId,
        number,
        assigneeId,
        status: status === "done" && !startsDone ? "in_progress" : status,
        finishedAt: startsDone ? now : null,
        createdBy: viewer.userId,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (!created) {
      throw new AppError("internal", 500, "The task was not saved");
    }

    const from = { number: number + 1, createdBy: viewer.userId, now };
    const inserted = await insertSubtasks(tx, created, subtasks, from);
    await recordEvents(tx, viewer, createdEvents([created, ...inserted]), now);

    return created.id;
  });

  return getTask(db, id, viewer, now);
}

export async function createSubtasks(
  db: Database,
  actor: Actor,
  parentRef: string,
  subtasks: NewSubtask[],
  now: Date,
): Promise<{ subtasks: Task[]; changed: StatusChange[] }> {
  const { rows, changed } = await db.transaction(async (tx) => {
    const found = await findTask(tx, parentRef);

    if (!found) {
      throw taskNotFound();
    }

    if (found.parentId) {
      throw new AppError("validation_failed", 400, "A subtask can't have subtasks of its own");
    }

    const number = await takeNumbers(tx, found.projectId, subtasks.length);
    const family = await lockFamily(tx, found.id);

    if (!family) {
      throw taskNotFound();
    }

    await assertAssignable(
      tx,
      subtasks.map((subtask) => subtask.assigneeId),
    );

    const changes = addSubtasks(family.task);
    const inserted = await insertSubtasks(tx, family.task, subtasks, {
      number,
      createdBy: actor.userId,
      now,
    });
    await saveStatusChanges(tx, changes, now);
    await recordEvents(
      tx,
      actor,
      [
        { taskId: family.task.id, kind: "subtasks", to: String(inserted.length) },
        ...createdEvents(inserted),
        ...statusEvents(changes),
      ],
      now,
    );

    return { rows: inserted, changed: changes };
  });

  return { subtasks: await describeWithoutSubtasks(db, rows, now), changed };
}

function openSubtasksError(open: TaskRow[], projectKey: string): AppError {
  return new AppError("conflict", 409, "This task still has open subtasks", {
    openSubtasks: open.map((subtask) => ({
      id: subtask.id,
      key: taskKey(projectKey, subtask.number),
      title: subtask.title,
      status: subtask.status,
    })),
  });
}

function fieldEvents(
  task: TaskRow,
  { assigneeId, dueDate }: Pick<PatchTaskInput, "assigneeId" | "dueDate">,
): NewEvent[] {
  const events: NewEvent[] = [];

  if (assigneeId !== undefined && assigneeId !== task.assigneeId) {
    events.push({ taskId: task.id, kind: "assignee", from: task.assigneeId, to: assigneeId });
  }

  if (dueDate !== undefined && dueDate !== task.dueDate) {
    events.push({ taskId: task.id, kind: "due_date", from: task.dueDate, to: dueDate });
  }

  return events;
}

// A value that is already the new one counts as expected: that save only lost its answer.
function wasChangedSince(
  task: TaskRow,
  expected: NonNullable<PatchTaskInput["expected"]>,
  next: PatchTaskInput,
): boolean {
  const fields = ["title", "description", "clientTicket", "assigneeId", "dueDate"] as const;

  return fields.some(
    (field) =>
      expected[field] !== undefined &&
      task[field] !== expected[field] &&
      task[field] !== next[field],
  );
}

export async function patchTask(
  db: Database,
  viewer: Viewer,
  ref: string,
  patch: PatchTaskInput,
  now: Date,
): Promise<PatchTaskResponse> {
  const { status, closeSubtasks = false, expected, ...fields } = patch;

  const saved = await db.transaction(async (tx) => {
    await lockActiveUser(tx, viewer.userId);

    const family = await lockFamily(tx, ref);

    if (!family) {
      throw taskNotFound();
    }

    const { task } = family;

    if (expected && wasChangedSince(task, expected, fields)) {
      throw new AppError("conflict", 409, "It was changed elsewhere meanwhile.");
    }

    if (fields.assigneeId !== task.assigneeId) {
      await assertAssignable(tx, [fields.assigneeId]);
    }

    const changed = status ? moveTask(family, status) : [];
    const open = openSubtasks(family);

    if (changed.length > 0 && status === "done" && open.length > 0 && !closeSubtasks) {
      const [project] = await tx
        .select({ key: projects.key })
        .from(projects)
        .where(eq(projects.id, task.projectId));

      throw openSubtasksError(open, project?.key ?? "");
    }

    await saveStatusChanges(tx, changed, now);
    await tx
      .update(tasks)
      .set({ ...fields, updatedAt: now })
      .where(eq(tasks.id, task.id));
    await recordEvents(tx, viewer, [...statusEvents(changed), ...fieldEvents(task, fields)], now);

    const finishedIds = changed.filter((change) => change.to === "done").map(({ id }) => id);
    const stopped: EntryRow | null =
      finishedIds.length > 0 ? await stopTimerOnTasks(tx, viewer.userId, finishedIds, now) : null;

    const replaced = { assigneeId: task.assigneeId, dueDate: task.dueDate };

    return { id: task.id, changed, replaced, stopped };
  });

  return {
    task: await getTask(db, saved.id, viewer, now),
    changed: saved.changed,
    replaced: saved.replaced,
    stopped: saved.stopped && (await toEntry(db, saved.stopped)),
  };
}

type Batch = { parentId: string; createdAt: Date; count: number };

function subtaskBatches(rows: Pick<TaskRow, "parentId" | "createdAt">[]): Batch[] {
  const batches = new Map<string, Batch>();

  for (const { parentId, createdAt } of rows) {
    if (parentId) {
      const key = `${parentId} ${createdAt.getTime()}`;
      const count = (batches.get(key)?.count ?? 0) + 1;
      batches.set(key, { parentId, createdAt, count });
    }
  }

  return [...batches.values()];
}

export async function undoCreate(
  db: Database,
  actor: Actor,
  { ids, changed }: UndoCreateInput,
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    const parentIds = tx.select({ id: tasks.parentId }).from(tasks).where(anyOf(tasks.id, ids));
    await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(inArray(tasks.id, parentIds))
      .orderBy(asc(tasks.id))
      .for("no key update");
    const created = await tx
      .select(listColumns)
      .from(tasks)
      .where(anyOf(tasks.id, ids))
      .orderBy(asc(tasks.id))
      .for("update");
    const isAsCreated = created.every(
      (task) =>
        task.createdBy === actor.userId && task.updatedAt.getTime() === task.createdAt.getTime(),
    );

    if (created.length !== ids.length || !isAsCreated || (await areInUse(tx, ids))) {
      throw new AppError("conflict", 409, "It has changed since, so nothing was undone");
    }

    await tx.delete(tasks).where(anyOf(tasks.id, ids));

    for (const batch of subtaskBatches(created)) {
      await forgetAddedSubtasks(tx, actor, batch, now);
    }

    await putStatusesBack(tx, actor, changed, now);
  });
}

async function areInUse(tx: Transaction, ids: string[]): Promise<boolean> {
  const [use] = await tx
    .select({
      hasTime: exists(tx.select().from(entries).where(anyOf(entries.taskId, ids))),
      hasSubtasks: exists(tx.select().from(tasks).where(anyOf(tasks.parentId, ids))),
      hasHistory: exists(
        tx
          .select()
          .from(taskEvents)
          .where(and(anyOf(taskEvents.taskId, ids), ne(taskEvents.kind, "created"))),
      ),
    })
    .from(sql`(select 1) as one`);

  return Object.values(use ?? {}).some(Boolean);
}

export async function undoStatusChanges(
  db: Database,
  actor: Actor,
  { changed, resumeEntryId }: UndoStatusInput,
  now: Date,
): Promise<void> {
  await db.transaction(async (tx) => {
    await lockActiveUser(tx, actor.userId);
    await putStatusesBack(tx, actor, changed, now);

    if (resumeEntryId) {
      await resumeStoppedEntry(tx, actor.userId, resumeEntryId, now);
    }
  });
}

export async function undoTimerStart(
  db: Database,
  actor: Actor,
  { startedEntryId, stoppedEntryId, changed }: UndoStartInput,
  now: Date,
): Promise<Entry> {
  const { userId } = actor;
  const removed = await db.transaction(async (tx) => {
    await lockActiveUser(tx, userId);
    await putStatusesBack(tx, actor, changed, now);

    const started = await deleteRunningEntry(tx, userId, startedEntryId);

    if (stoppedEntryId) {
      await resumeStoppedEntry(tx, userId, stoppedEntryId, now);
    }

    return started;
  });

  return toEntry(db, removed);
}

async function putStatusesBack(
  tx: Transaction,
  actor: Actor,
  changed: StatusChange[],
  now: Date,
): Promise<void> {
  if (changed.length === 0) {
    return;
  }

  const ids = changed.map((change) => change.id);
  const parentIds = tx.select({ id: tasks.parentId }).from(tasks).where(anyOf(tasks.id, ids));
  // Parents are locked too: an undo of a parent and one of a subtask must see each other.
  const current = await tx
    .select({ id: tasks.id, status: tasks.status })
    .from(tasks)
    .where(or(anyOf(tasks.id, ids), inArray(tasks.id, parentIds)))
    .orderBy(asc(isNotNull(tasks.parentId)), asc(tasks.id))
    .for("no key update");
  const statuses = new Map(current.map((task) => [task.id, task.status]));

  if (changed.some((change) => statuses.get(change.id) !== change.to)) {
    throw new AppError("conflict", 409, "A task has changed since, so nothing was undone");
  }

  const finishedAt = changed.map((change) => finishTimeBefore(change, now)?.toISOString() ?? null);
  const before = sql`unnest(
    ${sql.param(ids)}::uuid[],
    ${sql.param(changed.map((change) => change.from))}::text[],
    ${sql.param(finishedAt)}::timestamptz[]
  ) as before (id, status, finished_at)`;

  await tx.execute(sql`
    update ${tasks}
    set status = before.status, finished_at = before.finished_at, updated_at = ${now.toISOString()}
    from ${before}
    where ${tasks.id} = before.id
  `);
  await assertNoOpenSubtaskUnderDone(tx, ids);

  const reversed = changed.map(({ id, from, to }) => ({ id, from: to, to: from }));
  await recordEvents(tx, actor, statusEvents(reversed), now);
}

async function assertNoOpenSubtaskUnderDone(tx: Transaction, ids: string[]): Promise<void> {
  const parent = alias(tasks, "parent");
  const [stray] = await tx
    .select({ id: tasks.id })
    .from(tasks)
    .innerJoin(parent, eq(parent.id, tasks.parentId))
    .where(
      and(
        ne(tasks.status, "done"),
        eq(parent.status, "done"),
        or(anyOf(tasks.id, ids), anyOf(parent.id, ids)),
      ),
    )
    .limit(1);

  if (stray) {
    throw new AppError(
      "conflict",
      409,
      "That would leave an open subtask under a finished task, so nothing was undone",
    );
  }
}

function finishTimeBefore({ from, finishedAt }: StatusChange, now: Date): Date | null {
  if (from !== "done") {
    return null;
  }

  const finished = finishedAt ? new Date(finishedAt) : now;

  return finished < now ? finished : now;
}

export async function deleteTask(
  db: Database,
  viewer: Viewer,
  ref: string,
  now: Date,
): Promise<void> {
  const task = await findTask(db, ref);

  if (!task) {
    throw taskNotFound();
  }

  if (viewer.role !== "owner" && task.createdBy !== viewer.userId) {
    throw new AppError("forbidden", 403, "Only its creator or the owner can delete a task");
  }

  await db.transaction(async (tx) => {
    const [deleted] = await tx.delete(tasks).where(eq(tasks.id, task.id)).returning({
      parentId: tasks.parentId,
      createdAt: tasks.createdAt,
    });

    if (deleted?.parentId) {
      const { parentId, createdAt } = deleted;
      await forgetAddedSubtasks(tx, viewer, { parentId, createdAt, count: 1 }, now);
    }
  });
}
