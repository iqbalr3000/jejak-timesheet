import { type Database, projects, type TaskRow, type Transaction, tasks } from "@jejak/db";
import { AppError } from "@jejak/shared/errors";
import { parseTaskKey } from "@jejak/shared/task-ref";
import type { StatusChange, TaskFamily, TaskStatus } from "@jejak/shared/task-status";
import { TASK_STATUSES } from "@jejak/shared/task-status";
import { entryTitleFor } from "@jejak/shared/tasks";
import { and, asc, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

type Executor = Database | Transaction;

export type EntrySource = {
  taskId: string;
  projectId: string;
  title: string;
  ticket: string | null;
};

export function anyOf(column: PgColumn, ids: string[]): SQL {
  return sql`${column} = any(${sql.param(ids)}::uuid[])`;
}

export async function findTask(db: Executor, ref: string): Promise<TaskRow | null> {
  const key = parseTaskKey(ref);
  const ofProject = (projectKey: string) =>
    db.select({ id: projects.id }).from(projects).where(eq(projects.key, projectKey));
  const matchesRef = key
    ? and(eq(tasks.number, key.number), inArray(tasks.projectId, ofProject(key.projectKey)))
    : eq(tasks.id, ref);
  const [task] = await db.select().from(tasks).where(matchesRef);

  return task ?? null;
}

export function taskNotFound(): AppError {
  return new AppError("not_found", 404, "Task not found");
}

export function unknownTaskInBody(): AppError {
  return new AppError("validation_failed", 400, "This task doesn't exist", [
    { path: ["taskId"], message: "doesn't exist" },
  ]);
}

export async function lockFamily(
  tx: Transaction,
  ref: string,
): Promise<TaskFamily<TaskRow> | null> {
  const found = await findTask(tx, ref);

  if (!found) {
    return null;
  }

  // Parent before task, everywhere, so two people working on one family can't deadlock.
  const lockOne = async (id: string) => {
    const [row] = await tx.select().from(tasks).where(eq(tasks.id, id)).for("no key update");
    return row ?? null;
  };
  const parent = found.parentId ? await lockOne(found.parentId) : null;
  const task = await lockOne(found.id);

  if (!task) {
    return null;
  }

  const subtasks = await tx
    .select()
    .from(tasks)
    .where(eq(tasks.parentId, task.id))
    .orderBy(asc(tasks.id))
    .for("no key update");

  return { task, parent, subtasks };
}

export function entrySourceOf({
  task,
  parent,
}: Pick<TaskFamily<TaskRow>, "task" | "parent">): EntrySource {
  return {
    taskId: task.id,
    projectId: task.projectId,
    title: entryTitleFor(task.title, parent?.title ?? null),
    ticket: task.clientTicket ?? parent?.clientTicket ?? null,
  };
}

export async function lockEntrySource(tx: Transaction, ref: string): Promise<EntrySource> {
  const found = await findTask(tx, ref);
  // Held until the entry is written, so the task can't be deleted in between.
  const [task] = found
    ? await tx.select().from(tasks).where(eq(tasks.id, found.id)).for("key share")
    : [];

  if (!task) {
    throw unknownTaskInBody();
  }

  const parent = task.parentId ? await findTask(tx, task.parentId) : null;

  return entrySourceOf({ task, parent });
}

export async function saveStatusChanges(
  tx: Transaction,
  changes: StatusChange[],
  now: Date,
): Promise<void> {
  const idsMovingTo = (status: TaskStatus) =>
    changes.filter((change) => change.to === status).map((change) => change.id);

  for (const status of TASK_STATUSES) {
    const ids = idsMovingTo(status);

    if (ids.length > 0) {
      await tx
        .update(tasks)
        .set({ status, finishedAt: status === "done" ? now : null, updatedAt: now })
        .where(anyOf(tasks.id, ids));
    }
  }
}
