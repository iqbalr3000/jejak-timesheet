import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().default(""),
    client: text("client").notNull().default(""),
    dailyTargetMinutes: integer("daily_target_minutes").notNull().default(240),
    workDays: smallint("work_days").array().notNull().default(sql`'{1,2,3,4,5}'`),
    timezone: text("timezone").notNull().default("Asia/Jakarta"),
    theme: text("theme").notNull().default("system"),
    createdAt,
    updatedAt,
  },
  (table) => [
    check("users_name_length", sql`char_length(${table.name}) <= 100`),
    check("users_client_length", sql`char_length(${table.client}) <= 100`),
    check("users_daily_target_range", sql`${table.dailyTargetMinutes} between 30 and 1440`),
    check(
      "users_work_days_valid",
      sql`cardinality(${table.workDays}) >= 1 and ${table.workDays} <@ '{1,2,3,4,5,6,7}'::smallint[]`,
    ),
    check("users_theme_valid", sql`${table.theme} in ('system', 'light', 'dark')`),
  ],
);

export const entries = pgTable(
  "entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    ticket: text("ticket"),
    note: text("note").notNull().default(""),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("entries_one_running").on(table.userId).where(sql`${table.endedAt} is null`),
    index("entries_user_started_idx").on(table.userId, table.startedAt),
    check("entries_ends_after_start", sql`${table.endedAt} > ${table.startedAt}`),
    check("entries_title_length", sql`char_length(${table.title}) between 1 and 200`),
    check("entries_ticket_format", sql`${table.ticket} ~ '^\\S{1,50}$'`),
    check("entries_note_length", sql`char_length(${table.note}) <= 5000`),
  ],
);

export const daysOff = pgTable(
  "days_off",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    reason: text("reason").notNull().default(""),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.date] }),
    check("days_off_reason_length", sql`char_length(${table.reason}) <= 100`),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type EntryRow = typeof entries.$inferSelect;
