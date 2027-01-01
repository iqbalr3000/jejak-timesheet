import {
  type Database,
  type EntryRow,
  entries,
  projects,
  type Transaction,
  tasks,
  users,
} from "@jejak/db";
import {
  type CreateEntryInput,
  type DateRange,
  type Entry,
  type EntryFilter,
  EVERYONE,
  NO_PROJECT,
  type PatchEntryInput,
  type TimerStartInput,
  type TimerStartResponse,
  type TitleSuggestion,
} from "@jejak/shared/entries";
import { AppError } from "@jejak/shared/errors";
import { taskKey } from "@jejak/shared/task-ref";
import { startTask } from "@jejak/shared/task-status";
import { addDays } from "@jejak/shared/time";
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  max,
  ne,
  sql,
} from "drizzle-orm";

import { escapeLike } from "../lib/escape-like";
import {
  isPgViolation,
  PG_CHECK_VIOLATION,
  PG_EXCLUSION_VIOLATION,
  PG_UNIQUE_VIOLATION,
} from "../lib/pg-error";
import type { Actor } from "../types";
import { assertProjectAcceptsTime } from "./projects";
import { recordEvents, statusEvents } from "./task-events";
import {
  anyOf,
  type EntrySource,
  entrySourceOf,
  lockEntrySource,
  lockFamily,
  saveStatusChanges,
  unknownTaskInBody,
} from "./task-status";
import { lockActiveUser } from "./users";

const MAX_TITLE_SUGGESTIONS = 20;

type Executor = Database | Transaction;

async function findTaskKeys(db: Database, rows: EntryRow[]): Promise<Map<string, string>> {
  const taskIds = [...new Set(rows.flatMap((row) => row.taskId ?? []))];

  if (taskIds.length === 0) {
    return new Map();
  }

  const found = await db
    .select({ id: tasks.id, number: tasks.number, projectKey: projects.key })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(anyOf(tasks.id, taskIds));

  return new Map(found.map((task) => [task.id, taskKey(task.projectKey, task.number)]));
}

export async function toEntries(db: Database, rows: EntryRow[]): Promise<Entry[]> {
  const keys = await findTaskKeys(db, rows);

  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    title: row.title,
    ticket: row.ticket,
    note: row.note,
    projectId: row.projectId,
    taskId: row.taskId,
    taskKey: row.taskId ? (keys.get(row.taskId) ?? null) : null,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
  }));
}

export async function toEntry(db: Database, row: EntryRow): Promise<Entry> {
  const [entry] = await toEntries(db, [row]);

  if (!entry) {
    throw new AppError("internal", 500, "The entry could not be read");
  }

  return entry;
}

function localMidnight(date: string) {
  return sql`(${date}::timestamp at time zone ${users.timezone})`;
}

function matchesFilter(db: Database, { project, client }: EntryFilter) {
  if (project === NO_PROJECT) {
    return isNull(entries.projectId);
  }

  if (project) {
    return eq(entries.projectId, project);
  }

  if (client) {
    const ofClient = db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.clientId, client));

    return inArray(entries.projectId, ofClient);
  }

  return undefined;
}

export async function listEntryRows(
  db: Database,
  person: string,
  range: DateRange & EntryFilter,
): Promise<EntryRow[]> {
  return db
    .select(getTableColumns(entries))
    .from(entries)
    .innerJoin(users, eq(users.id, entries.userId))
    .where(
      and(
        person === EVERYONE ? undefined : eq(users.id, person),
        gte(entries.startedAt, localMidnight(range.from)),
        lt(entries.startedAt, localMidnight(addDays(range.to, 1))),
        matchesFilter(db, range),
      ),
    )
    .orderBy(asc(entries.startedAt), asc(entries.id));
}

async function findConflict(
  db: Executor,
  userId: string,
  range: { startedAt: Date; endedAt: Date | null; excludeId?: string },
): Promise<EntryRow | null> {
  const candidate = sql`tstzrange(${range.startedAt.toISOString()}::timestamptz, ${range.endedAt?.toISOString() ?? "infinity"}::timestamptz, '[)')`;
  const [row] = await db
    .select()
    .from(entries)
    .where(
      and(
        eq(entries.userId, userId),
        range.excludeId ? ne(entries.id, range.excludeId) : undefined,
        sql`tstzrange(${entries.startedAt}, coalesce(${entries.endedAt}, 'infinity'), '[)') && ${candidate}`,
      ),
    )
    .limit(1);

  return row ?? null;
}

function overlapError(conflict: EntryRow | null): AppError {
  const conflictDetails = conflict && {
    id: conflict.id,
    title: conflict.title,
    startedAt: conflict.startedAt.toISOString(),
    endedAt: conflict.endedAt?.toISOString() ?? null,
  };

  return new AppError(
    "overlap",
    409,
    conflict ? `This overlaps “${conflict.title}”` : "This overlaps another entry",
    { conflict: conflictDetails },
  );
}

async function writeOrExplainOverlap<T>(
  db: Database,
  userId: string,
  range: { startedAt: Date; endedAt: Date | null; excludeId?: string },
  write: () => Promise<T>,
): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isPgViolation(error, PG_EXCLUSION_VIOLATION, "entries_no_overlap")) {
      throw overlapError(await findConflict(db, userId, range));
    }

    if (isPgViolation(error, PG_CHECK_VIOLATION, "entries_ends_after_start")) {
      throw new AppError("validation_failed", 400, "The end must be after the start", [
        { path: ["endedAt"], message: "must be after the start" },
      ]);
    }

    throw error;
  }
}

export async function createEntry(
  db: Database,
  userId: string,
  input: CreateEntryInput,
): Promise<Entry> {
  const { startedAt, endedAt, note = "" } = input;

  const [row] = await writeOrExplainOverlap(db, userId, input, () =>
    db.transaction(async (tx) => {
      const source = input.taskId ? await lockEntrySource(tx, input.taskId) : null;
      const origin = await entryOrigin(tx, input, source);

      return tx
        .insert(entries)
        .values({ userId, ...origin, note, startedAt, endedAt })
        .returning();
    }),
  );

  if (!row) {
    throw new AppError("internal", 500, "The entry was not saved");
  }

  return toEntry(db, row);
}

function assertProjectOfTask(projectId: string | null | undefined, taskProjectId: string): void {
  if (projectId !== undefined && projectId !== taskProjectId) {
    throw new AppError("validation_failed", 400, "The task belongs to another project", [
      { path: ["projectId"], message: "must be the task's project" },
    ]);
  }
}

async function entryOrigin(
  tx: Transaction,
  input: Pick<CreateEntryInput, "title" | "ticket" | "projectId">,
  source: EntrySource | null,
) {
  const title = input.title ?? source?.title;

  if (title === undefined) {
    throw new AppError("validation_failed", 400, "Invalid request", [
      { path: ["title"], message: "is required" },
    ]);
  }

  if (source) {
    assertProjectOfTask(input.projectId, source.projectId);
  }

  const projectId = source?.projectId ?? input.projectId ?? null;

  if (projectId) {
    await assertProjectAcceptsTime(tx, projectId);
  }

  return {
    title,
    ticket: input.ticket === undefined ? (source?.ticket ?? null) : input.ticket,
    projectId,
    taskId: source?.taskId ?? null,
  };
}

async function findOwnedEntry(db: Executor, userId: string, id: string): Promise<EntryRow> {
  const [row] = await db
    .select()
    .from(entries)
    .where(and(eq(entries.id, id), eq(entries.userId, userId)));

  if (!row) {
    throw new AppError("not_found", 404, "Entry not found");
  }

  return row;
}

function assertNotInFuture(field: "startedAt" | "endedAt", value: Date, now: Date): void {
  if (value > now) {
    const verb = field === "startedAt" ? "start" : "stop";

    throw new AppError("validation_failed", 400, `A running timer can't ${verb} in the future`, [
      { path: [field], message: "must not be in the future" },
    ]);
  }
}

export async function patchEntry(
  db: Database,
  userId: string,
  id: string,
  patch: PatchEntryInput,
  now: Date,
): Promise<Entry> {
  const existing = await findOwnedEntry(db, userId, id);
  const startedAt = patch.startedAt ?? existing.startedAt;
  const endedAt = patch.endedAt ?? existing.endedAt;

  if (existing.endedAt === null && patch.startedAt) {
    assertNotInFuture("startedAt", patch.startedAt, now);
  }

  if (existing.endedAt === null && patch.endedAt) {
    assertNotInFuture("endedAt", patch.endedAt, now);
  }

  const [row] = await writeOrExplainOverlap(db, userId, { startedAt, endedAt, excludeId: id }, () =>
    db.transaction(async (tx) => {
      const link = await linkAfterPatch(tx, existing, patch);

      return tx
        .update(entries)
        .set({ ...patch, ...link, updatedAt: now })
        .where(and(eq(entries.id, id), eq(entries.userId, userId)))
        .returning();
    }),
  );

  if (!row) {
    throw new AppError("not_found", 404, "Entry not found");
  }

  return toEntry(db, row);
}

async function linkAfterPatch(
  tx: Transaction,
  existing: EntryRow,
  patch: PatchEntryInput,
): Promise<{ taskId?: string | null; projectId?: string | null }> {
  const source = patch.taskId ? await lockEntrySource(tx, patch.taskId) : null;
  const keepsTask = patch.taskId === undefined && existing.taskId !== null;
  const taskProjectId = keepsTask ? existing.projectId : source?.projectId;

  if (taskProjectId) {
    assertProjectOfTask(patch.projectId, taskProjectId);
  }

  const projectId = source ? source.projectId : patch.projectId;

  if (projectId && projectId !== existing.projectId) {
    await assertProjectAcceptsTime(tx, projectId);
  }

  return { taskId: source ? source.taskId : patch.taskId, projectId };
}

export async function deleteEntry(db: Database, userId: string, id: string): Promise<void> {
  const deleted = await db
    .delete(entries)
    .where(and(eq(entries.id, id), eq(entries.userId, userId)))
    .returning({ id: entries.id });

  if (deleted.length === 0) {
    throw new AppError("not_found", 404, "Entry not found");
  }
}

async function findRunning(db: Executor, userId: string): Promise<EntryRow | null> {
  const [row] = await db
    .select()
    .from(entries)
    .where(and(eq(entries.userId, userId), isNull(entries.endedAt)));

  return row ?? null;
}

export async function getRunningEntry(db: Database, userId: string): Promise<Entry | null> {
  const row = await findRunning(db, userId);
  return row ? toEntry(db, row) : null;
}

export async function stopRunningEntry(
  tx: Transaction,
  userId: string,
  now: Date,
): Promise<EntryRow | undefined> {
  const [stopped] = await tx
    .update(entries)
    .set({ endedAt: now, updatedAt: now })
    .where(and(eq(entries.userId, userId), isNull(entries.endedAt)))
    .returning();

  return stopped;
}

export async function deleteUnstartedTimer(
  tx: Transaction,
  userId: string,
  now: Date,
): Promise<void> {
  await tx
    .delete(entries)
    .where(and(eq(entries.userId, userId), isNull(entries.endedAt), gte(entries.startedAt, now)));
}

export async function startTimer(
  db: Database,
  actor: Actor,
  input: TimerStartInput,
  now: Date,
): Promise<TimerStartResponse> {
  const { userId } = actor;
  const startNew = () =>
    db.transaction(async (tx) => {
      await lockActiveUser(tx, userId);

      const family = input.taskId ? await lockFamily(tx, input.taskId) : null;

      if (input.taskId && !family) {
        throw unknownTaskInBody();
      }

      const origin = await entryOrigin(tx, input, family && entrySourceOf(family));

      if (family && (await findRunning(tx, userId))?.taskId === family.task.id) {
        throw new AppError("conflict", 409, "Your timer is already running on this task");
      }

      const stopped = await stopRunningEntry(tx, userId, now);

      const [started] = await tx
        .insert(entries)
        .values({ userId, ...origin, note: input.note ?? "", startedAt: now })
        .returning();

      if (!started) {
        throw new AppError("internal", 500, "The timer was not started");
      }

      const changed = family ? startTask(family) : [];
      await saveStatusChanges(tx, changed, now);
      await recordEvents(tx, actor, statusEvents(changed), now);

      return { stopped, started, changed };
    });

  try {
    const { stopped, started, changed } = await writeOrExplainOverlap(
      db,
      userId,
      { startedAt: now, endedAt: null },
      startNew,
    );

    return {
      stopped: stopped ? await toEntry(db, stopped) : null,
      started: await toEntry(db, started),
      changed,
    };
  } catch (error) {
    if (isPgViolation(error, PG_UNIQUE_VIOLATION, "entries_one_running")) {
      throw new AppError("overlap", 409, "Another timer started at the same moment; try again");
    }

    throw error;
  }
}

export async function stopTimer(
  db: Database,
  userId: string,
  endedAt: Date | undefined,
  now: Date,
): Promise<Entry> {
  const running = await findRunning(db, userId);

  if (!running) {
    throw new AppError("no_running_timer", 409, "No timer is running");
  }

  const end = endedAt ?? now;
  assertNotInFuture("endedAt", end, now);

  if (end <= running.startedAt) {
    throw new AppError("validation_failed", 400, "The end must be after the start", [
      { path: ["endedAt"], message: "must be after the start" },
    ]);
  }

  const [row] = await writeOrExplainOverlap(
    db,
    userId,
    { startedAt: running.startedAt, endedAt: end, excludeId: running.id },
    () =>
      db
        .update(entries)
        .set({ endedAt: end, updatedAt: now })
        .where(and(eq(entries.id, running.id), eq(entries.userId, userId), isNull(entries.endedAt)))
        .returning(),
  );

  if (!row) {
    throw new AppError("no_running_timer", 409, "No timer is running");
  }

  return toEntry(db, row);
}

export async function stopTimerOnTasks(
  tx: Transaction,
  userId: string,
  taskIds: string[],
  now: Date,
): Promise<EntryRow | null> {
  const [stopped] = await tx
    .update(entries)
    .set({
      endedAt: sql`greatest(${now.toISOString()}::timestamptz, ${entries.startedAt} + interval '1 millisecond')`,
      updatedAt: now,
    })
    .where(and(eq(entries.userId, userId), isNull(entries.endedAt), anyOf(entries.taskId, taskIds)))
    .returning();

  return stopped ?? null;
}

export async function deleteRunningEntry(
  tx: Transaction,
  userId: string,
  entryId: string,
): Promise<EntryRow> {
  await findOwnedEntry(tx, userId, entryId);

  const [deleted] = await tx
    .delete(entries)
    .where(and(eq(entries.id, entryId), eq(entries.userId, userId), isNull(entries.endedAt)))
    .returning();

  if (!deleted) {
    throw new AppError("conflict", 409, "This timer was stopped already, so nothing was undone");
  }

  return deleted;
}

export async function resumeStoppedEntry(
  tx: Transaction,
  userId: string,
  entryId: string,
  now: Date,
): Promise<EntryRow> {
  const stopped = await findOwnedEntry(tx, userId, entryId);

  if (await findRunning(tx, userId)) {
    throw new AppError("conflict", 409, "A timer is already running");
  }

  const [later] = await tx
    .select({ id: entries.id })
    .from(entries)
    .where(and(eq(entries.userId, userId), gt(entries.startedAt, stopped.startedAt)))
    .limit(1);

  if (later) {
    throw new AppError("conflict", 409, "There is a later entry, so this timer can't run on");
  }

  assertNotInFuture("startedAt", stopped.startedAt, now);

  const [resumed] = await tx
    .update(entries)
    .set({ endedAt: null, updatedAt: now })
    .where(eq(entries.id, stopped.id))
    .returning()
    .catch((error: unknown) => {
      const wasOvertaken =
        isPgViolation(error, PG_EXCLUSION_VIOLATION, "entries_no_overlap") ||
        isPgViolation(error, PG_UNIQUE_VIOLATION, "entries_one_running");

      throw wasOvertaken
        ? new AppError("conflict", 409, "Another entry was saved just now, so it can't run on")
        : error;
    });

  if (!resumed) {
    throw new AppError("not_found", 404, "Entry not found");
  }

  return resumed;
}

export async function resumeTimer(
  db: Database,
  userId: string,
  entryId: string,
  now: Date,
): Promise<Entry> {
  const resumed = await db.transaction(async (tx) => {
    await lockActiveUser(tx, userId);
    return resumeStoppedEntry(tx, userId, entryId, now);
  });

  return toEntry(db, resumed);
}

export async function listTitles(
  db: Database,
  userId: string,
  query: string | undefined,
): Promise<TitleSuggestion[]> {
  const lastUsed = max(entries.startedAt);

  return db
    .select({ title: entries.title, ticket: entries.ticket })
    .from(entries)
    .where(
      and(
        eq(entries.userId, userId),
        query ? ilike(entries.title, `%${escapeLike(query)}%`) : undefined,
      ),
    )
    .groupBy(entries.title, entries.ticket)
    .orderBy(desc(lastUsed))
    .limit(MAX_TITLE_SUGGESTIONS);
}
