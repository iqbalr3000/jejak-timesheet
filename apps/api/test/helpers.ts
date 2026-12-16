import { createDb, type Database, entries, users } from "@jejak/db";
import { requireTestDatabaseUrl, truncateAll } from "@jejak/db/testing";
import { entrySchema, overlapDetailsSchema, timerStartResponseSchema } from "@jejak/shared/entries";
import { errorResponseSchema } from "@jejak/shared/errors";
import { asc } from "drizzle-orm";
import type pg from "pg";
import pino from "pino";
import { z } from "zod";

import { createApp } from "../src/app";
import { ensureDefaultUser } from "../src/services/users";
import type { Clock } from "../src/types";

export const silentLogger = pino({ level: "silent" });
export const FIXED_NOW = new Date("2026-12-16T06:00:00Z");

export function testDatabase() {
  return createDb(requireTestDatabaseUrl());
}

export function buildApp(db: Database, pool: pg.Pool, now: Clock = () => FIXED_NOW) {
  return createApp({ db, pool, logger: silentLogger, now });
}

type App = ReturnType<typeof buildApp>;

export function call(
  app: App,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  return Promise.resolve(
    app.request(`/api${path}`, {
      method,
      headers: {
        host: "localhost:3100",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}

export const readEntry = async (res: Response) => entrySchema.parse(await res.json());
export const readEntries = async (res: Response) => z.array(entrySchema).parse(await res.json());
export const readTimerStart = async (res: Response) =>
  timerStartResponseSchema.parse(await res.json());
export const readError = async (res: Response) => errorResponseSchema.parse(await res.json()).error;
export const readConflict = (details: unknown) => overlapDetailsSchema.parse(details).conflict;
export const readIssuePaths = (details: unknown) =>
  z
    .array(z.object({ path: z.array(z.unknown()) }))
    .parse(details)
    .map((issue) => issue.path);

export async function resetWithDefaultUser(db: Database, pool: pg.Pool): Promise<string> {
  await truncateAll(pool);
  await ensureDefaultUser(db);
  const [user] = await db.select({ id: users.id }).from(users).orderBy(asc(users.createdAt));

  if (!user) {
    throw new Error("default user was not created");
  }

  return user.id;
}

export async function createOtherUser(db: Database): Promise<string> {
  const [user] = await db
    .insert(users)
    .values({ createdAt: new Date("2030-01-01T00:00:00Z") })
    .returning({ id: users.id });

  if (!user) {
    throw new Error("other user was not created");
  }

  return user.id;
}

export async function insertEntry(
  db: Database,
  values: {
    userId: string;
    startedAt: string;
    endedAt: string | null;
    title?: string;
    ticket?: string | null;
  },
) {
  const [row] = await db
    .insert(entries)
    .values({
      userId: values.userId,
      title: values.title ?? "Task",
      ticket: values.ticket ?? null,
      startedAt: new Date(values.startedAt),
      endedAt: values.endedAt ? new Date(values.endedAt) : null,
    })
    .returning();

  if (!row) {
    throw new Error("entry was not inserted");
  }

  return row;
}
