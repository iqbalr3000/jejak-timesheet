import { type Database, type UserRow, users } from "@jejak/db";
import { AppError } from "@jejak/shared/errors";
import type { Settings, SettingsPatch, Theme } from "@jejak/shared/settings";
import { asc, eq, sql } from "drizzle-orm";

export async function ensureDefaultUser(db: Database): Promise<void> {
  await db.execute(
    sql`insert into users (id) select gen_random_uuid() where not exists (select 1 from users)`,
  );
}

export async function getDefaultUserId(db: Database): Promise<string> {
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .orderBy(asc(users.createdAt))
    .limit(1);

  if (!user) {
    throw new AppError("internal", 500, "No user exists; restart the app to create one");
  }

  return user.id;
}

function toSettings(row: UserRow): Settings {
  return {
    id: row.id,
    name: row.name,
    client: row.client,
    dailyTargetMinutes: row.dailyTargetMinutes,
    workDays: row.workDays,
    timezone: row.timezone,
    theme: row.theme as Theme,
  };
}

export async function getSettings(db: Database, userId: string): Promise<Settings> {
  const [row] = await db.select().from(users).where(eq(users.id, userId));

  if (!row) {
    throw new AppError("not_found", 404, "User not found");
  }

  return toSettings(row);
}

export async function updateSettings(
  db: Database,
  userId: string,
  patch: SettingsPatch,
): Promise<Settings> {
  const [row] = await db
    .update(users)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning();

  if (!row) {
    throw new AppError("not_found", 404, "User not found");
  }

  return toSettings(row);
}
