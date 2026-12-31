import { entries } from "@jejak/db";
import { personSchema } from "@jejak/shared/auth";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import {
  asMember,
  buildApp,
  call,
  createOtherUser,
  FIXED_NOW,
  insertEntry,
  readError,
  resetWithDefaultUser,
  testDatabase,
} from "./helpers";

const { db, pool } = testDatabase();
const app = buildApp(db, pool);
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
let ownerId: string;
let memberId: string;

const setActive = (id: string, isActive: boolean) =>
  call(app, "PATCH", `/team/people/${id}`, { isActive });
const endOf = async (entryId: string) => {
  const [row] = await db.select().from(entries).where(eq(entries.id, entryId));
  return row?.endedAt;
};

afterAll(() => pool.end());
beforeEach(async () => {
  ownerId = await resetWithDefaultUser(db, pool);
  memberId = await createOtherUser(db);
});

describe("GET /api/people", () => {
  it("shows the owner everyone's email, role and timezone", async () => {
    const people = z.array(personSchema).parse(await (await call(app, "GET", "/people")).json());
    const common = { name: "", isActive: true, timezone: "Asia/Jakarta" };

    expect(people).toEqual([
      { ...common, id: ownerId, email: "owner@jejak.test", role: "owner" },
      { ...common, id: memberId, email: "member@jejak.test", role: "member" },
    ]);
  });

  it("shows a member only names and whether people are active", async () => {
    const res = await call(app, "GET", "/people", undefined, asMember);

    expect(await res.json()).toEqual([
      { id: ownerId, name: "", isActive: true },
      { id: memberId, name: "", isActive: true },
    ]);
  });
});

describe("a member on /api/team", () => {
  it.each([
    ["GET", "/team/invites", undefined],
    ["POST", "/team/invites", { email: "raka@jejak.test" }],
    ["DELETE", `/team/invites/${UNKNOWN_ID}`, undefined],
    ["POST", `/team/people/${UNKNOWN_ID}/reset-link`, undefined],
    ["PATCH", `/team/people/${UNKNOWN_ID}`, { isActive: false }],
  ])("is refused on %s %s", async (method, path, body) => {
    const res = await call(app, method, path, body, asMember);

    expect(res.status).toBe(403);
    expect((await readError(res)).code).toBe("forbidden");
  });
});

describe("deactivating someone", () => {
  it("signs them out, for good", async () => {
    expect((await call(app, "GET", "/me", undefined, asMember)).status).toBe(200);

    const res = await setActive(memberId, false);

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: memberId, isActive: false });
    await setActive(memberId, true);
    expect((await call(app, "GET", "/me", undefined, asMember)).status).toBe(401);
  });

  it("stops their running timer and keeps their hours, without touching the owner's", async () => {
    const startedAt = "2026-12-16T05:00:00Z";
    const theirs = await insertEntry(db, { userId: memberId, startedAt, endedAt: null });
    const owners = await insertEntry(db, { userId: ownerId, startedAt, endedAt: null });

    await setActive(memberId, false);

    expect(await endOf(theirs.id)).toEqual(FIXED_NOW);
    expect(await endOf(owners.id)).toBeNull();
  });

  it("works when their timer starts in the future, and drops that timer", async () => {
    const startedAt = "2099-01-01T00:00:00Z";
    const theirs = await insertEntry(db, { userId: memberId, startedAt, endedAt: null });

    const res = await setActive(memberId, false);

    expect(res.status).toBe(200);
    expect(await endOf(theirs.id)).toBeUndefined();
    expect((await call(app, "GET", "/me", undefined, asMember)).status).toBe(401);
  });

  it("is refused for your own account", async () => {
    const res = await setActive(ownerId, false);

    expect(res.status).toBe(409);
    expect((await call(app, "GET", "/me")).status).toBe(200);
  });

  it("answers 404 for an unknown person", async () => {
    expect((await setActive(UNKNOWN_ID, false)).status).toBe(404);
  });

  it("accepts no other field", async () => {
    const res = await call(app, "PATCH", `/team/people/${memberId}`, {
      isActive: true,
      role: "owner",
    });

    expect(res.status).toBe(400);
  });
});
