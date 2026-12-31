import { sql } from "drizzle-orm";
import {
  boolean,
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
    email: text("email").unique(),
    passwordHash: text("password_hash"),
    role: text("role").notNull().default("member"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("users_one_owner").on(table.role).where(sql`${table.role} = 'owner'`),
    check("users_email_lowercase", sql`${table.email} = lower(${table.email})`),
    check("users_role_valid", sql`${table.role} in ('owner', 'member')`),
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

export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    extendedAt: timestamp("extended_at", { withTimezone: true }).notNull(),
    createdAt,
  },
  (table) => [index("sessions_user_idx").on(table.userId)],
);

export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(),
    email: text("email").notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt,
  },
  (table) => [
    index("invites_user_idx").on(table.userId),
    check("invites_kind_valid", sql`${table.kind} in ('invite', 'password_reset')`),
    check("invites_email_lowercase", sql`${table.email} = lower(${table.email})`),
  ],
);

export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt,
  },
  (table) => [
    index("api_tokens_user_idx").on(table.userId),
    check("api_tokens_name_length", sql`char_length(${table.name}) between 1 and 100`),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type EntryRow = typeof entries.$inferSelect;
