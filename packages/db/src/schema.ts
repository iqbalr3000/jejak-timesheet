import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

type TaskStatus = "todo" | "in_progress" | "in_review" | "done";
type TaskEventKind = "comment" | "created" | "subtasks" | "status" | "assignee" | "due_date";
type NotificationReason = "mention" | "comment" | "change" | "assigned";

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

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    createdAt,
    updatedAt,
  },
  (table) => [
    uniqueIndex("clients_name_unique").on(sql`lower(${table.name})`),
    check("clients_name_length", sql`char_length(${table.name}) between 1 and 100`),
  ],
);

export const clientLimits = pgTable(
  "client_limits",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    validFrom: date("valid_from", { mode: "string" }).notNull(),
    dailyMinutes: integer("daily_minutes"),
    createdAt,
    updatedAt,
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.clientId, table.validFrom] }),
    check("client_limits_range", sql`${table.dailyMinutes} between 30 and 1440`),
  ],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull().unique(),
    name: text("name").notNull(),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "restrict" }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    nextTaskNumber: integer("next_task_number").notNull().default(1),
    createdAt,
    updatedAt,
  },
  (table) => [
    index("projects_client_idx").on(table.clientId),
    check("projects_key_format", sql`${table.key} ~ '^[A-Z][A-Z0-9]{1,4}$'`),
    check("projects_name_length", sql`char_length(${table.name}) between 1 and 100`),
  ],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "restrict" }),
    number: integer("number").notNull(),
    parentId: uuid("parent_id"),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    status: text("status").$type<TaskStatus>().notNull().default("todo"),
    priority: smallint("priority").notNull().default(0),
    labels: text("labels").array().notNull().default(sql`'{}'`),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "restrict" }),
    dueDate: date("due_date", { mode: "string" }),
    clientTicket: text("client_ticket"),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt,
    updatedAt,
  },
  (table) => [
    unique("tasks_id_project_unique").on(table.id, table.projectId),
    unique("tasks_project_number_unique").on(table.projectId, table.number),
    foreignKey({
      name: "tasks_parent_fk",
      columns: [table.parentId, table.projectId],
      foreignColumns: [table.id, table.projectId],
    }).onDelete("cascade"),
    index("tasks_parent_idx").on(table.parentId),
    index("tasks_open_assignee_idx").on(table.assigneeId).where(sql`${table.status} <> 'done'`),
    check("tasks_title_length", sql`char_length(${table.title}) between 1 and 200`),
    check("tasks_description_length", sql`char_length(${table.description}) <= 5000`),
    check(
      "tasks_status_valid",
      sql`${table.status} in ('todo', 'in_progress', 'in_review', 'done')`,
    ),
    check("tasks_priority_range", sql`${table.priority} between 0 and 4`),
    check("tasks_labels_count", sql`cardinality(${table.labels}) <= 10`),
    check("tasks_client_ticket_format", sql`${table.clientTicket} ~ '^\\S{1,50}$'`),
    check(
      "tasks_finished_when_done",
      sql`(${table.status} = 'done') = (${table.finishedAt} is not null)`,
    ),
  ],
);

export const entries = pgTable(
  "entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "restrict" }),
    taskId: uuid("task_id"),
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
    index("entries_project_started_idx").on(table.projectId, table.startedAt),
    index("entries_task_idx").on(table.taskId),
    check(
      "entries_task_needs_project",
      sql`${table.taskId} is null or ${table.projectId} is not null`,
    ),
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

export const taskEvents = pgTable(
  "task_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    via: text("via"),
    kind: text("kind").$type<TaskEventKind>().notNull(),
    body: text("body"),
    fromValue: text("from_value"),
    toValue: text("to_value"),
    createdAt,
  },
  (table) => [
    index("task_events_task_idx").on(table.taskId, table.id),
    check(
      "task_events_kind_valid",
      sql`${table.kind} in ('comment', 'created', 'subtasks', 'status', 'assignee', 'due_date')`,
    ),
    check(
      "task_events_body_when_comment",
      sql`(${table.kind} = 'comment') = (${table.body} is not null)`,
    ),
    check("task_events_body_length", sql`char_length(${table.body}) between 1 and 5000`),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventId: bigint("event_id", { mode: "number" })
      .notNull()
      .references(() => taskEvents.id, { onDelete: "cascade" }),
    reason: text("reason").$type<NotificationReason>().notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.eventId] }),
    index("notifications_event_idx").on(table.eventId),
    index("notifications_unread_idx").on(table.userId).where(sql`${table.readAt} is null`),
    check(
      "notifications_reason_valid",
      sql`${table.reason} in ('mention', 'comment', 'change', 'assigned')`,
    ),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type EntryRow = typeof entries.$inferSelect;
export type TaskRow = typeof tasks.$inferSelect;
export type TaskEventRow = typeof taskEvents.$inferSelect;
