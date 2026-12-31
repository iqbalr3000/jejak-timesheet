import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  buildApp,
  call,
  createOtherUser,
  insertEntry,
  readConflict,
  readEntries,
  readEntry,
  readError,
  readIssuePaths,
  resetWithDefaultUser,
  testDatabase,
} from "./helpers";

const { db, pool } = testDatabase();
const app = buildApp(db, pool);
let userId: string;

afterAll(() => pool.end());
beforeEach(async () => {
  userId = await resetWithDefaultUser(db, pool);
});

const nineToTen = {
  title: "Fix duplicate order on retry",
  ticket: " BSK-412 ",
  note: "Added idempotency key",
  startedAt: "2026-12-16T09:00:00+07:00",
  endedAt: "2026-12-16T10:00:00+07:00",
};

describe("POST /api/entries", () => {
  it("creates an entry with a trimmed ticket", async () => {
    const res = await call(app, "POST", "/entries", nineToTen);

    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      title: "Fix duplicate order on retry",
      ticket: "BSK-412",
      startedAt: "2026-12-16T02:00:00.000Z",
      endedAt: "2026-12-16T03:00:00.000Z",
    });
  });

  it("rejects an overlapping entry with 409 naming the conflict", async () => {
    const existing = await insertEntry(db, {
      userId,
      title: "Standup",
      startedAt: "2026-12-16T02:30:00Z",
      endedAt: "2026-12-16T02:45:00Z",
    });

    const res = await call(app, "POST", "/entries", nineToTen);
    const error = await readError(res);

    expect(res.status).toBe(409);
    expect(error.code).toBe("overlap");
    expect(readConflict(error.details)).toMatchObject({ id: existing.id, title: "Standup" });
  });

  it("accepts an entry that starts exactly when another ends", async () => {
    await insertEntry(db, {
      userId,
      startedAt: "2026-12-16T01:00:00Z",
      endedAt: "2026-12-16T02:00:00Z",
    });

    const res = await call(app, "POST", "/entries", nineToTen);

    expect(res.status).toBe(201);
  });

  it("rejects an entry after a running timer's start", async () => {
    await insertEntry(db, { userId, startedAt: "2026-12-16T01:00:00Z", endedAt: null });

    const res = await call(app, "POST", "/entries", nineToTen);

    expect(res.status).toBe(409);
  });

  it("ignores another user's entries when checking overlap", async () => {
    const otherUserId = await createOtherUser(db);
    await insertEntry(db, {
      userId: otherUserId,
      startedAt: "2026-12-16T02:00:00Z",
      endedAt: "2026-12-16T03:00:00Z",
    });

    const res = await call(app, "POST", "/entries", nineToTen);

    expect(res.status).toBe(201);
  });

  it("rejects a ticket with a space", async () => {
    const res = await call(app, "POST", "/entries", { ...nineToTen, ticket: "bsk 12" });

    expect(res.status).toBe(400);
  });
});

describe("PATCH /api/entries/:id", () => {
  it("rejects moving an entry onto another with 409", async () => {
    await insertEntry(db, {
      userId,
      startedAt: "2026-12-16T02:00:00Z",
      endedAt: "2026-12-16T03:00:00Z",
    });
    const later = await insertEntry(db, {
      userId,
      startedAt: "2026-12-16T03:00:00Z",
      endedAt: "2026-12-16T04:00:00Z",
    });

    const res = await call(app, "PATCH", `/entries/${later.id}`, {
      startedAt: "2026-12-16T02:30:00Z",
    });

    expect(res.status).toBe(409);
  });

  it("rejects an end before the stored start", async () => {
    const entry = await insertEntry(db, {
      userId,
      startedAt: "2026-12-16T02:00:00Z",
      endedAt: "2026-12-16T03:00:00Z",
    });

    const res = await call(app, "PATCH", `/entries/${entry.id}`, {
      endedAt: "2026-12-16T01:00:00Z",
    });

    expect(res.status).toBe(400);
  });

  it("rejects moving a running timer's start into the future", async () => {
    const running = await insertEntry(db, {
      userId,
      startedAt: "2026-12-16T05:00:00Z",
      endedAt: null,
    });

    const res = await call(app, "PATCH", `/entries/${running.id}`, {
      startedAt: "2026-12-16T06:00:01Z",
    });

    expect(res.status).toBe(400);
    expect(readIssuePaths((await readError(res)).details)).toEqual([["startedAt"]]);
  });

  it("moves a running timer's start to an earlier time", async () => {
    const running = await insertEntry(db, {
      userId,
      startedAt: "2026-12-16T05:00:00Z",
      endedAt: null,
    });

    const res = await call(app, "PATCH", `/entries/${running.id}`, {
      startedAt: "2026-12-16T04:30:00Z",
    });

    expect(await readEntry(res)).toMatchObject({
      startedAt: "2026-12-16T04:30:00.000Z",
      endedAt: null,
    });
  });

  it("clears the ticket when sent empty", async () => {
    const entry = await insertEntry(db, {
      userId,
      ticket: "BSK-1",
      startedAt: "2026-12-16T02:00:00Z",
      endedAt: "2026-12-16T03:00:00Z",
    });

    const res = await call(app, "PATCH", `/entries/${entry.id}`, { ticket: "" });

    expect((await readEntry(res)).ticket).toBeNull();
  });
});

describe("another user's entry", () => {
  let otherEntryId: string;

  beforeEach(async () => {
    const otherUserId = await createOtherUser(db);
    const entry = await insertEntry(db, {
      userId: otherUserId,
      startedAt: "2026-12-16T02:00:00Z",
      endedAt: "2026-12-16T03:00:00Z",
    });
    otherEntryId = entry.id;
  });

  it("is not found on PATCH", async () => {
    const res = await call(app, "PATCH", `/entries/${otherEntryId}`, { title: "Mine now" });

    expect(res.status).toBe(404);
  });

  it("is not found on DELETE", async () => {
    const res = await call(app, "DELETE", `/entries/${otherEntryId}`);

    expect(res.status).toBe(404);
  });

  it("is not listed", async () => {
    const res = await call(app, "GET", "/entries?from=2026-12-16&to=2026-12-16");

    expect(await res.json()).toEqual([]);
  });
});

describe("DELETE /api/entries/:id", () => {
  it("returns 204 and removes the entry", async () => {
    const entry = await insertEntry(db, {
      userId,
      startedAt: "2026-12-16T02:00:00Z",
      endedAt: "2026-12-16T03:00:00Z",
    });

    const res = await call(app, "DELETE", `/entries/${entry.id}`);
    const list = await call(app, "GET", "/entries?from=2026-12-16&to=2026-12-16");

    expect(res.status).toBe(204);
    expect(await list.json()).toEqual([]);
  });

  it("returns 404 for an id that isn't a uuid", async () => {
    const res = await call(app, "DELETE", "/entries/not-a-uuid");

    expect(res.status).toBe(404);
  });
});

describe("GET /api/entries", () => {
  it("lists entries by the local day they start in the user's timezone", async () => {
    const halfPastMidnightOn16th = await insertEntry(db, {
      userId,
      startedAt: "2026-12-15T17:30:00Z",
      endedAt: "2026-12-15T18:00:00Z",
    });

    const on16th = await readEntries(
      await call(app, "GET", "/entries?from=2026-12-16&to=2026-12-16"),
    );
    const on15th = await readEntries(
      await call(app, "GET", "/entries?from=2026-12-15&to=2026-12-15"),
    );

    expect(on16th.map((entry) => entry.id)).toEqual([halfPastMidnightOn16th.id]);
    expect(on15th).toEqual([]);
  });

  it("rejects a range over 366 days", async () => {
    const res = await call(app, "GET", "/entries?from=2026-01-01&to=2027-01-02");

    expect(res.status).toBe(400);
  });
});
