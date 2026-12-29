import { type Database, daysOff } from "@jejak/db";
import type { DayOff } from "@jejak/shared/days-off";
import type { DateRange } from "@jejak/shared/entries";
import { AppError } from "@jejak/shared/errors";
import { and, asc, eq, gte, lte } from "drizzle-orm";

const dayOffColumns = { date: daysOff.date, reason: daysOff.reason };

export async function listDaysOff(
  db: Database,
  userId: string,
  range: DateRange,
): Promise<DayOff[]> {
  return db
    .select(dayOffColumns)
    .from(daysOff)
    .where(
      and(eq(daysOff.userId, userId), gte(daysOff.date, range.from), lte(daysOff.date, range.to)),
    )
    .orderBy(asc(daysOff.date));
}

export async function markDayOff(
  db: Database,
  userId: string,
  dayOff: DayOff,
  now: Date,
): Promise<DayOff> {
  const { date, reason } = dayOff;
  const [row] = await db
    .insert(daysOff)
    .values({ userId, date, reason })
    .onConflictDoUpdate({
      target: [daysOff.userId, daysOff.date],
      set: { reason, updatedAt: now },
    })
    .returning(dayOffColumns);

  if (!row) {
    throw new AppError("internal", 500, "The day off was not saved");
  }

  return row;
}

export async function removeDayOff(db: Database, userId: string, date: string): Promise<void> {
  const deleted = await db
    .delete(daysOff)
    .where(and(eq(daysOff.userId, userId), eq(daysOff.date, date)))
    .returning({ date: daysOff.date });

  if (deleted.length === 0) {
    throw new AppError("not_found", 404, "This date is not marked as a day off");
  }
}
