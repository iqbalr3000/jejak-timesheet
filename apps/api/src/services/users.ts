import { type Database, type UserRow, users } from "@jejak/db";
import type { Role } from "@jejak/shared/auth";
import { AppError } from "@jejak/shared/errors";
import type { Settings, SettingsPatch, Theme } from "@jejak/shared/settings";
import { eq } from "drizzle-orm";

function toSettings(row: UserRow | undefined): Settings {
  if (!row?.email) {
    throw new AppError("not_found", 404, "User not found");
  }

  return {
    id: row.id,
    email: row.email,
    role: row.role as Role,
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

  return toSettings(row);
}
