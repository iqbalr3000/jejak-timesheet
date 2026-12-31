import { createDb, type Database, entries, sessions, users } from "@jejak/db";
import { requireTestDatabaseUrl, truncateAll } from "@jejak/db/testing";
import { entrySchema, overlapDetailsSchema, timerStartResponseSchema } from "@jejak/shared/entries";
import { errorResponseSchema } from "@jejak/shared/errors";
import type pg from "pg";
import pino from "pino";
import { expect, vi } from "vitest";
import { z } from "zod";

import { createApp } from "../src/app";
import { hashToken } from "../src/lib/credentials";
import { SESSION_COOKIE } from "../src/lib/session";
import type { Clock } from "../src/types";

export const silentLogger = pino({ level: "silent" });
export const FIXED_NOW = new Date("2026-12-16T06:00:00Z");
export const LOCAL_URL = "http://localhost:3100";
export const SETUP_CODE = "test-setup-code";

const OWNER_TOKEN = "owner-session-token";
const MEMBER_TOKEN = "member-session-token";
const LONG_AFTER_NOW = new Date("2027-12-16T06:00:00Z");

export const asMember = { cookie: `${SESSION_COOKIE}=${MEMBER_TOKEN}` };
export const signedOut = { cookie: "" };

export function testDatabase() {
  return createDb(requireTestDatabaseUrl());
}

export function buildApp(
  db: Database,
  pool: pg.Pool,
  now: Clock = () => FIXED_NOW,
  publicUrl = LOCAL_URL,
) {
  return createApp({ db, pool, logger: silentLogger, now, publicUrl, setupCode: SETUP_CODE });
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
    app.request(
      `/api${path}`,
      {
        method,
        headers: {
          host: "localhost:3100",
          cookie: `${SESSION_COOKIE}=${OWNER_TOKEN}`,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      { incoming: { socket: { remoteAddress: "127.0.0.1" } } },
    ),
  );
}

export function sessionCookie(res: Response): { cookie: string } {
  const header = res.headers.getSetCookie().find((value) => value.startsWith(`${SESSION_COOKIE}=`));

  if (!header) {
    throw new Error("the response set no session cookie");
  }

  return { cookie: header.split(";")[0] ?? "" };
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

async function createSignedInUser(
  db: Database,
  account: { email: string; role: string; token: string },
): Promise<string> {
  const [user] = await db
    .insert(users)
    .values({ email: account.email, role: account.role, passwordHash: "not a usable hash" })
    .returning({ id: users.id });

  if (!user) {
    throw new Error(`${account.email} was not created`);
  }

  await db.insert(sessions).values({
    tokenHash: hashToken(account.token),
    userId: user.id,
    expiresAt: LONG_AFTER_NOW,
    extendedAt: FIXED_NOW,
  });

  return user.id;
}

export async function waitForBlockedQueries(pool: pg.Pool, count: number): Promise<void> {
  const countBlocked = async () => {
    const { rowCount } = await pool.query(
      "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
    );

    return rowCount;
  };

  await vi.waitFor(async () => expect(await countBlocked()).toBe(count), { timeout: 4_000 });
}

export async function resetWithDefaultUser(db: Database, pool: pg.Pool): Promise<string> {
  await truncateAll(pool);
  return createSignedInUser(db, { email: "owner@jejak.test", role: "owner", token: OWNER_TOKEN });
}

export function createOtherUser(db: Database): Promise<string> {
  return createSignedInUser(db, {
    email: "member@jejak.test",
    role: "member",
    token: MEMBER_TOKEN,
  });
}

export async function insertEntry(
  db: Database,
  values: {
    userId: string;
    startedAt: string;
    endedAt: string | null;
    title?: string;
    ticket?: string | null;
    projectId?: string | null;
    taskId?: string | null;
  },
) {
  const [row] = await db
    .insert(entries)
    .values({
      userId: values.userId,
      title: values.title ?? "Task",
      ticket: values.ticket ?? null,
      projectId: values.projectId ?? null,
      taskId: values.taskId ?? null,
      startedAt: new Date(values.startedAt),
      endedAt: values.endedAt ? new Date(values.endedAt) : null,
    })
    .returning();

  if (!row) {
    throw new Error("entry was not inserted");
  }

  return row;
}
