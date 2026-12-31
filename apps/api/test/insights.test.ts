import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { buildApp, call, insertEntry, resetWithDefaultUser, testDatabase } from "./helpers";

const { db, pool } = testDatabase();
const app = buildApp(db, pool);
let userId: string;

afterAll(() => pool.end());
beforeEach(async () => {
  userId = await resetWithDefaultUser(db, pool);
});

describe("GET /api/days", () => {
  it("sums minutes per local day and counts the running entry up to now", async () => {
    await insertEntry(db, {
      userId,
      startedAt: "2026-12-15T02:00:00Z",
      endedAt: "2026-12-15T06:30:00Z",
    });
    await insertEntry(db, {
      userId,
      startedAt: "2026-12-16T02:00:00Z",
      endedAt: "2026-12-16T03:00:00Z",
    });
    await insertEntry(db, { userId, startedAt: "2026-12-16T05:15:00Z", endedAt: null });

    const res = await call(app, "GET", "/days?from=2026-12-01&to=2026-12-31");

    expect(await res.json()).toEqual([
      { date: "2026-12-15", minutes: 270, clients: [{ clientId: null, minutes: 270 }] },
      { date: "2026-12-16", minutes: 105, clients: [{ clientId: null, minutes: 105 }] },
    ]);
  });
});

describe("GET /api/titles", () => {
  it("returns distinct title and ticket pairs, most recently used first", async () => {
    await insertEntry(db, {
      userId,
      title: "Standup",
      startedAt: "2026-12-14T02:00:00Z",
      endedAt: "2026-12-14T02:15:00Z",
    });
    await insertEntry(db, {
      userId,
      title: "Fix retry",
      ticket: "BSK-412",
      startedAt: "2026-12-15T02:00:00Z",
      endedAt: "2026-12-15T03:00:00Z",
    });
    await insertEntry(db, {
      userId,
      title: "Standup",
      startedAt: "2026-12-16T02:00:00Z",
      endedAt: "2026-12-16T02:15:00Z",
    });

    const res = await call(app, "GET", "/titles");

    expect(await res.json()).toEqual([
      { title: "Standup", ticket: null },
      { title: "Fix retry", ticket: "BSK-412" },
    ]);
  });

  it("matches a substring, treating % literally", async () => {
    await insertEntry(db, {
      userId,
      title: "Fix retry",
      startedAt: "2026-12-15T02:00:00Z",
      endedAt: "2026-12-15T03:00:00Z",
    });

    const retry = await (await call(app, "GET", "/titles?q=retr")).json();
    const percent = await (await call(app, "GET", "/titles?q=%25")).json();

    expect(retry).toHaveLength(1);
    expect(percent).toEqual([]);
  });
});

describe("GET /api/reports/entries.csv", () => {
  it("returns the range's finished entries in local time as an attachment", async () => {
    await insertEntry(db, {
      userId,
      title: "Fix retry",
      ticket: "BSK-412",
      startedAt: "2026-12-16T02:15:00Z",
      endedAt: "2026-12-16T03:40:00Z",
    });
    await insertEntry(db, { userId, startedAt: "2026-12-16T05:00:00Z", endedAt: null });

    const res = await call(app, "GET", "/reports/entries.csv?from=2026-12-16&to=2026-12-16");

    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="jejak-2026-12-16-to-2026-12-16.csv"',
    );
    expect(await res.text()).toBe(
      "Date,Start,End,Ticket,Task,Notes,Duration,Minutes\r\n2026-12-16,09:15,10:40,BSK-412,Fix retry,,1:25,85\r\n",
    );
  });

  it("rejects a range that ends before it starts", async () => {
    const res = await call(app, "GET", "/reports/entries.csv?from=2026-12-16&to=2026-12-01");

    expect(res.status).toBe(400);
  });
});
