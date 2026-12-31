import { type Database, type EntryRow, entries, type Transaction } from "@jejak/db";
import type {
  CreateEntryInput,
  DateRange,
  Entry,
  PatchEntryInput,
  TimerStartInput,
  TitleSuggestion,
} from "@jejak/shared/entries";
import { AppError } from "@jejak/shared/errors";
import { addDays } from "@jejak/shared/time";
import { and, asc, desc, eq, gte, ilike, isNull, lt, max, ne, sql } from "drizzle-orm";

import {
  isPgViolation,
  PG_CHECK_VIOLATION,
  PG_EXCLUSION_VIOLATION,
  PG_UNIQUE_VIOLATION,
} from "../lib/pg-error";
import { lockUser } from "./users";

const MAX_TITLE_SUGGESTIONS = 20;

type Executor = Database | Transaction;

export function toEntry(row: EntryRow): Entry {
  return {
    id: row.id,
    title: row.title,
    ticket: row.ticket,
    note: row.note,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
  };
}

function localMidnight(date: string, timeZone: string) {
  return sql`(${date}::timestamp at time zone ${timeZone})`;
}

export async function listEntryRows(
  db: Database,
  userId: string,
  timeZone: string,
  range: DateRange,
): Promise<EntryRow[]> {
  return db
    .select()
    .from(entries)
    .where(
      and(
        eq(entries.userId, userId),
        gte(entries.startedAt, localMidnight(range.from, timeZone)),
        lt(entries.startedAt, localMidnight(addDays(range.to, 1), timeZone)),
      ),
    )
    .orderBy(asc(entries.startedAt));
}

async function findConflict(
  db: Executor,
  userId: string,
  range: { startedAt: Date; endedAt: Date | null; excludeId?: string },
): Promise<Entry | null> {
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

  return row ? toEntry(row) : null;
}

function overlapError(conflict: Entry | null): AppError {
  const conflictDetails = conflict && {
    id: conflict.id,
    title: conflict.title,
    startedAt: conflict.startedAt,
    endedAt: conflict.endedAt,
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
  const values = {
    userId,
    title: input.title,
    ticket: input.ticket ?? null,
    note: input.note ?? "",
    startedAt: input.startedAt,
    endedAt: input.endedAt,
  };

  const [row] = await writeOrExplainOverlap(db, userId, input, () =>
    db.insert(entries).values(values).returning(),
  );

  if (!row) {
    throw new AppError("internal", 500, "The entry was not saved");
  }

  return toEntry(row);
}

async function findOwnedEntry(db: Database, userId: string, id: string): Promise<EntryRow> {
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
    db
      .update(entries)
      .set({ ...patch, updatedAt: now })
      .where(and(eq(entries.id, id), eq(entries.userId, userId)))
      .returning(),
  );

  if (!row) {
    throw new AppError("not_found", 404, "Entry not found");
  }

  return toEntry(row);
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
  return row ? toEntry(row) : null;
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
  userId: string,
  input: TimerStartInput,
  now: Date,
): Promise<{ stopped: Entry | null; started: Entry }> {
  const startNew = () =>
    db.transaction(async (tx) => {
      const user = await lockUser(tx, userId);

      if (!user?.isActive) {
        throw new AppError("unauthorized", 401, "Sign in to continue");
      }

      const stopped = await stopRunningEntry(tx, userId, now);

      const [started] = await tx
        .insert(entries)
        .values({
          userId,
          title: input.title,
          ticket: input.ticket ?? null,
          note: input.note ?? "",
          startedAt: now,
        })
        .returning();

      if (!started) {
        throw new AppError("internal", 500, "The timer was not started");
      }

      return { stopped: stopped ? toEntry(stopped) : null, started: toEntry(started) };
    });

  try {
    return await writeOrExplainOverlap(db, userId, { startedAt: now, endedAt: null }, startNew);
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

  return toEntry(row);
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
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
