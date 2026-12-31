import { users } from "@jejak/db";
import { truncateAll } from "@jejak/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  buildApp,
  call,
  insertEntry,
  readEntries,
  readError,
  readIssuePaths,
  SETUP_CODE,
  sessionCookie,
  signedOut,
  testDatabase,
  waitForBlockedQueries,
} from "./helpers";

const { db, pool } = testDatabase();
const app = buildApp(db, pool);

const account = {
  code: SETUP_CODE,
  name: "Ada",
  email: "Ada@Jejak.test",
  password: "a-long-enough-password",
};

const setUp = (body: unknown = account) => call(app, "POST", "/setup", body, signedOut);

afterAll(() => pool.end());
beforeEach(() => truncateAll(pool));

describe("before setup", () => {
  it.each([
    ["GET", "/me"],
    ["GET", "/entries?from=2026-12-01&to=2026-12-31"],
    ["POST", "/auth/login"],
  ])("answers %s %s with setup_required", async (method, path) => {
    const res = await call(app, method, path, method === "POST" ? {} : undefined, signedOut);

    expect(res.status).toBe(409);
    expect((await readError(res)).code).toBe("setup_required");
  });

  it("keeps health and the setup status reachable", async () => {
    const health = await call(app, "GET", "/health", undefined, signedOut);
    const status = await call(app, "GET", "/setup", undefined, signedOut);

    expect(health.status).toBe(200);
    expect(await status.json()).toEqual({ completed: false });
  });
});

describe("POST /api/setup on an empty database", () => {
  it("creates the owner and signs them in", async () => {
    const res = await setUp();

    expect(res.status).toBe(201);

    const me = await call(app, "GET", "/me", undefined, sessionCookie(res));
    expect(await me.json()).toMatchObject({ name: "Ada", email: "ada@jejak.test", role: "owner" });
  });

  it("reports setup as completed afterwards", async () => {
    await setUp();

    const status = await call(app, "GET", "/setup", undefined, signedOut);

    expect(await status.json()).toEqual({ completed: true });
  });

  it("refuses a wrong code and creates nobody", async () => {
    const res = await setUp({ ...account, code: "wrong" });

    expect(res.status).toBe(403);
    expect((await readError(res)).code).toBe("invalid_setup_code");
    expect(await db.$count(users)).toBe(0);
  });

  it("refuses a password under 12 characters", async () => {
    const res = await setUp({ ...account, password: "elevenchars" });

    expect(res.status).toBe(400);
    expect(await db.$count(users)).toBe(0);
  });

  it("refuses a name with a NUL character, which Postgres can't store", async () => {
    const res = await setUp({ ...account, name: "A\u0000da" });

    expect(res.status).toBe(400);
    expect(readIssuePaths((await readError(res)).details)).toEqual([["name"]]);
  });

  it("refuses a second setup", async () => {
    await setUp();

    const res = await setUp({ ...account, email: "other@jejak.test" });

    expect(res.status).toBe(409);
    expect((await readError(res)).code).toBe("setup_completed");
  });

  it("creates one owner from two concurrent calls", async () => {
    const responses = await Promise.all([
      setUp(),
      setUp({ ...account, email: "other@jejak.test" }),
    ]);

    expect(responses.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await db.$count(users)).toBe(1);
  });
});

describe("POST /api/setup on a database with hours", () => {
  it("claims the existing user, so every entry and setting stays", async () => {
    const [existing] = await db
      .insert(users)
      .values({ client: "Baskit", role: "owner" })
      .returning({ id: users.id });
    const userId = existing?.id ?? "";
    const entry = await insertEntry(db, {
      userId,
      startedAt: "2026-12-15T02:00:00Z",
      endedAt: "2026-12-15T06:30:00Z",
    });

    const res = await setUp();
    const owner = sessionCookie(res);

    expect(await res.json()).toMatchObject({ id: userId, client: "Baskit", role: "owner" });
    const entries = await readEntries(
      await call(app, "GET", "/entries?from=2026-12-01&to=2026-12-31", undefined, owner),
    );
    expect(entries.map(({ id }) => id)).toEqual([entry.id]);
    expect(await db.$count(users)).toBe(1);
  });

  it("lets one of two overlapping calls claim the user, never both", async () => {
    await db.insert(users).values({ role: "owner" });
    let overlapping: Promise<Response[]> = Promise.resolve([]);

    await db.transaction(async (tx) => {
      await tx.select().from(users).for("update");
      overlapping = Promise.all([setUp(), setUp({ ...account, email: "other@jejak.test" })]);
      await waitForBlockedQueries(pool, 2);
    });

    expect((await overlapping).map((res) => res.status).sort()).toEqual([201, 409]);
  });
});
