import { daysOff } from "@jejak/db";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  buildApp,
  call,
  createOtherUser,
  insertEntry,
  readError,
  resetWithDefaultUser,
  testDatabase,
} from "./helpers";

const { db, pool } = testDatabase();
const app = buildApp(db, pool);
const CHRISTMAS = "2026-12-25";
const DECEMBER = "from=2026-12-01&to=2026-12-31";
let userId: string;

const mark = (date: string, body: unknown = {}) => call(app, "PUT", `/days-off/${date}`, body);
const list = async (range = DECEMBER) => (await call(app, "GET", `/days-off?${range}`)).json();

afterAll(() => pool.end());
beforeEach(async () => {
  userId = await resetWithDefaultUser(db, pool);
});

describe("PUT /api/days-off/:date", () => {
  it("marks a date with a reason", async () => {
    const res = await mark(CHRISTMAS, { reason: "Christmas" });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ date: CHRISTMAS, reason: "Christmas" });
    expect(await list()).toEqual([{ date: CHRISTMAS, reason: "Christmas" }]);
  });

  it("replaces the reason of a date that is already marked", async () => {
    await mark(CHRISTMAS, { reason: "Leave" });
    await mark(CHRISTMAS, { reason: "Christmas" });

    expect(await list()).toEqual([{ date: CHRISTMAS, reason: "Christmas" }]);
  });

  it("leaves another user's reason for the same date unchanged", async () => {
    const otherUserId = await createOtherUser(db);
    await db.insert(daysOff).values({ userId: otherUserId, date: CHRISTMAS, reason: "Private" });

    await mark(CHRISTMAS, { reason: "Christmas" });

    const rows = await db.select({ userId: daysOff.userId, reason: daysOff.reason }).from(daysOff);
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual({ userId: otherUserId, reason: "Private" });
    expect(rows).toContainEqual({ userId, reason: "Christmas" });
  });

  it.each([
    ["an impossible date", "2026-02-30", {}],
    ["a reason over 100 characters", CHRISTMAS, { reason: "a".repeat(101) }],
    ["an unknown field", CHRISTMAS, { userId: "someone-else" }],
  ])("rejects %s and saves nothing", async (_case, date, body) => {
    const res = await mark(date, body);

    expect(res.status).toBe(400);
    expect((await readError(res)).code).toBe("validation_failed");
    expect(await db.select().from(daysOff)).toEqual([]);
  });
});

describe("GET /api/days-off", () => {
  it("returns both ends of the range in date order", async () => {
    for (const date of ["2026-12-31", "2026-11-30", "2026-12-01", "2027-01-01"]) {
      await mark(date);
    }

    expect(await list()).toEqual([
      { date: "2026-12-01", reason: "" },
      { date: "2026-12-31", reason: "" },
    ]);
  });

  it("rejects a range over 366 days", async () => {
    const res = await call(app, "GET", "/days-off?from=2026-01-01&to=2027-12-31");

    expect(res.status).toBe(400);
  });

  it("hides another user's days off", async () => {
    const otherUserId = await createOtherUser(db);
    await db.insert(daysOff).values({ userId: otherUserId, date: CHRISTMAS, reason: "Private" });

    expect(await list()).toEqual([]);
  });
});

describe("DELETE /api/days-off/:date", () => {
  it("removes the mark", async () => {
    await mark(CHRISTMAS);

    const res = await call(app, "DELETE", `/days-off/${CHRISTMAS}`);

    expect(res.status).toBe(204);
    expect(await list()).toEqual([]);
  });

  it("returns 404 for a date that isn't marked", async () => {
    const res = await call(app, "DELETE", `/days-off/${CHRISTMAS}`);

    expect(res.status).toBe(404);
  });

  it("leaves another user's day off in place", async () => {
    const otherUserId = await createOtherUser(db);
    await db.insert(daysOff).values({ userId: otherUserId, date: CHRISTMAS });

    const res = await call(app, "DELETE", `/days-off/${CHRISTMAS}`);

    expect(res.status).toBe(404);
    expect(await db.select({ userId: daysOff.userId }).from(daysOff)).toEqual([
      { userId: otherUserId },
    ]);
  });
});

describe("a day off with hours", () => {
  it("keeps its entries in the day totals and the CSV", async () => {
    await insertEntry(db, {
      userId,
      startedAt: "2026-12-25T02:00:00Z",
      endedAt: "2026-12-25T03:00:00Z",
    });
    const totalsBefore = await (await call(app, "GET", `/days?${DECEMBER}`)).json();
    const csvBefore = await (await call(app, "GET", `/reports/entries.csv?${DECEMBER}`)).text();

    await mark(CHRISTMAS, { reason: "Christmas" });

    expect(totalsBefore).toEqual([
      { date: CHRISTMAS, minutes: 60, clients: [{ clientId: null, minutes: 60 }] },
    ]);
    expect(await (await call(app, "GET", `/days?${DECEMBER}`)).json()).toEqual(totalsBefore);
    expect(await (await call(app, "GET", `/reports/entries.csv?${DECEMBER}`)).text()).toBe(
      csvBefore,
    );
  });
});
