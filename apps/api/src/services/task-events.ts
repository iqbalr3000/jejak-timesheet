import {
  type Database,
  notifications,
  projects,
  type TaskEventRow,
  type Transaction,
  taskEvents,
  tasks,
  users,
} from "@jejak/db";
import { AppError } from "@jejak/shared/errors";
import {
  type EventKind,
  findMentions,
  type InboxItem,
  type MarkRead,
  type Notice,
  noticesFor,
  type TaskEvent,
} from "@jejak/shared/task-events";
import { taskKey } from "@jejak/shared/task-ref";
import type { StatusChange } from "@jejak/shared/task-status";
import { and, count, desc, eq, getTableColumns, inArray, isNull, lt, lte, sql } from "drizzle-orm";

import type { Actor } from "../types";
import { anyOf, findTask, taskNotFound } from "./task-status";

const PAGE_SIZE = 50;
const TAKE_BACK_MS = 60_000;

export type NewEvent = {
  taskId: string;
  kind: EventKind;
  body?: string;
  from?: string | null;
  to?: string | null;
};

const REVERSIBLE: EventKind[] = ["status", "assignee", "due_date"];

export function statusEvents(changes: StatusChange[]): NewEvent[] {
  return changes.map(({ id, from, to }) => ({ taskId: id, kind: "status", from, to }));
}

async function dropTakenBack(
  tx: Transaction,
  actor: Actor,
  events: NewEvent[],
  now: Date,
): Promise<NewEvent[]> {
  const reversible = events.filter(({ kind }) => REVERSIBLE.includes(kind));

  if (reversible.length === 0) {
    return events;
  }

  const latest = await tx
    .selectDistinctOn([taskEvents.taskId, taskEvents.kind])
    .from(taskEvents)
    .where(
      and(
        anyOf(taskEvents.taskId, [...new Set(reversible.map(({ taskId }) => taskId))]),
        inArray(taskEvents.kind, REVERSIBLE),
      ),
    )
    .orderBy(taskEvents.taskId, taskEvents.kind, desc(taskEvents.id));
  const oldest = now.getTime() - TAKE_BACK_MS;
  const undoneBy = (event: NewEvent) =>
    latest.find(
      (row) =>
        row.taskId === event.taskId &&
        row.kind === event.kind &&
        row.actorId === actor.userId &&
        row.createdAt.getTime() > oldest &&
        row.fromValue === (event.to ?? null) &&
        row.toValue === (event.from ?? null),
    );
  const undone = reversible.flatMap((event) => undoneBy(event)?.id ?? []);

  if (undone.length > 0) {
    await tx.delete(taskEvents).where(inArray(taskEvents.id, undone));
  }

  return events.filter((event) => !REVERSIBLE.includes(event.kind) || !undoneBy(event));
}

async function notify(tx: Transaction, actor: Actor, rows: TaskEventRow[]): Promise<Notice[]> {
  const about = await tx
    .select({
      id: tasks.id,
      parentId: tasks.parentId,
      assigneeId: tasks.assigneeId,
      createdBy: tasks.createdBy,
    })
    .from(tasks)
    .where(anyOf(tasks.id, [...new Set(rows.map(({ taskId }) => taskId))]));
  const people = await tx
    .select({ id: users.id, name: users.name, isActive: users.isActive })
    .from(users);
  const activeIds = new Set(people.filter(({ isActive }) => isActive).map(({ id }) => id));
  const taskOf = new Map(about.map((task) => [task.id, task]));
  const announced = rows.flatMap((row) => {
    const task = taskOf.get(row.taskId);
    const mentioned = findMentions(row.body ?? "", people).flatMap(({ personIds }) => personIds);

    return task ? [{ id: row.id, kind: row.kind, to: row.toValue, task, mentioned }] : [];
  });
  const notices = noticesFor(announced, actor.userId, activeIds);

  if (notices.length > 0) {
    await tx.insert(notifications).values(notices);
  }

  return notices;
}

export async function recordEvents(
  tx: Transaction,
  actor: Actor,
  events: NewEvent[],
  now: Date,
): Promise<{ rows: TaskEventRow[]; notices: Notice[] }> {
  const kept = await dropTakenBack(tx, actor, events, now);

  if (kept.length === 0) {
    return { rows: [], notices: [] };
  }

  const rows = await tx
    .insert(taskEvents)
    .values(
      kept.map(({ taskId, kind, body, from, to }) => ({
        taskId,
        kind,
        body,
        fromValue: from,
        toValue: to,
        actorId: actor.userId,
        via: actor.via,
        createdAt: now,
      })),
    )
    .returning();

  return { rows, notices: await notify(tx, actor, rows) };
}

export async function forgetAddedSubtasks(
  tx: Transaction,
  actor: Actor,
  subtask: { parentId: string; createdAt: Date; count: number },
  now: Date,
): Promise<void> {
  if (now.getTime() - subtask.createdAt.getTime() >= TAKE_BACK_MS) {
    return;
  }

  const [added] = await tx
    .select()
    .from(taskEvents)
    .where(
      and(
        eq(taskEvents.taskId, subtask.parentId),
        eq(taskEvents.kind, "subtasks"),
        eq(taskEvents.actorId, actor.userId),
        eq(taskEvents.createdAt, subtask.createdAt),
      ),
    )
    .for("update");
  const left = Number(added?.toValue ?? 0) - subtask.count;

  if (added && left > 0) {
    await tx
      .update(taskEvents)
      .set({ toValue: String(left) })
      .where(eq(taskEvents.id, added.id));
  } else if (added) {
    await tx.delete(taskEvents).where(eq(taskEvents.id, added.id));
  }
}

function toEvent(row: TaskEventRow): TaskEvent {
  return {
    id: row.id,
    actorId: row.actorId,
    via: row.via,
    kind: row.kind,
    body: row.body,
    from: row.fromValue,
    to: row.toValue,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listTaskEvents(
  db: Database,
  ref: string,
  before: number | undefined,
): Promise<{ events: TaskEvent[]; hasMore: boolean }> {
  const task = await findTask(db, ref);

  if (!task) {
    throw taskNotFound();
  }

  const rows = await db
    .select()
    .from(taskEvents)
    .where(and(eq(taskEvents.taskId, task.id), before ? lt(taskEvents.id, before) : undefined))
    .orderBy(desc(taskEvents.id))
    .limit(PAGE_SIZE + 1);

  return {
    events: rows.slice(0, PAGE_SIZE).reverse().map(toEvent),
    hasMore: rows.length > PAGE_SIZE,
  };
}

export async function addComment(
  db: Database,
  actor: Actor,
  ref: string,
  body: string,
  now: Date,
): Promise<{ event: TaskEvent; notified: string[] }> {
  return db.transaction(async (tx) => {
    const found = await findTask(tx, ref);
    // Held until the comment is written, so the task can't be deleted in between.
    const [task] = found
      ? await tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.id, found.id)).for("key share")
      : [];

    if (!task) {
      throw taskNotFound();
    }

    const { rows, notices } = await recordEvents(
      tx,
      actor,
      [{ taskId: task.id, kind: "comment", body }],
      now,
    );
    const [row] = rows;

    if (!row) {
      throw new AppError("internal", 500, "The comment was not saved");
    }

    return { event: toEvent(row), notified: notices.map(({ userId }) => userId) };
  });
}

export async function getInbox(
  db: Database,
  userId: string,
  before: number | undefined,
): Promise<{ items: InboxItem[]; unreadCount: number; hasMore: boolean }> {
  const [rows, [unread]] = await Promise.all([
    db
      .select({
        event: getTableColumns(taskEvents),
        reason: notifications.reason,
        readAt: notifications.readAt,
        title: tasks.title,
        number: tasks.number,
        projectKey: projects.key,
      })
      .from(notifications)
      .innerJoin(taskEvents, eq(taskEvents.id, notifications.eventId))
      .innerJoin(tasks, eq(tasks.id, taskEvents.taskId))
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(
        and(
          eq(notifications.userId, userId),
          before ? lt(notifications.eventId, before) : undefined,
        ),
      )
      .orderBy(desc(notifications.eventId))
      .limit(PAGE_SIZE + 1),
    db
      .select({ count: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
  ]);

  return {
    items: rows.slice(0, PAGE_SIZE).map(({ event, reason, readAt, title, number, projectKey }) => ({
      ...toEvent(event),
      reason,
      isRead: readAt !== null,
      task: { id: event.taskId, key: taskKey(projectKey, number), title },
    })),
    unreadCount: unread?.count ?? 0,
    hasMore: rows.length > PAGE_SIZE,
  };
}

export async function markRead(
  db: Database,
  userId: string,
  which: MarkRead,
  now: Date,
): Promise<void> {
  await db
    .update(notifications)
    .set({ readAt: now })
    .where(
      and(
        eq(notifications.userId, userId),
        isNull(notifications.readAt),
        "ids" in which
          ? sql`${notifications.eventId} = any(${sql.param(which.ids)}::bigint[])`
          : lte(notifications.eventId, which.upTo),
      ),
    );
}
