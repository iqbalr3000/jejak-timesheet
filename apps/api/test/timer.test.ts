import { entries } from "@jejak/db";
import { isNull } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  buildApp,
  call,
  FIXED_NOW,
  insertEntry,
  readEntry,
  readError,
  readTimerStart,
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

describe("POST /api/timer/start", () => {
  it("starts a timer at now when none is running", async () => {
    const res = await call(app, "POST", "/timer/start", { title: "Review PR", ticket: "BSK-415" });
    const body = await readTimerStart(res);

    expect(res.status).toBe(201);
    expect(body.stopped).toBeNull();
    expect(body.started).toMatchObject({ startedAt: FIXED_NOW.toISOString(), endedAt: null });
  });

  it("stops the running timer at the instant the new one starts", async () => {
    const running = await insertEntry(db, {
      userId,
      startedAt: "2026-12-16T05:00:00Z",
      endedAt: null,
    });

    const body = await readTimerStart(
      await call(app, "POST", "/timer/start", { title: "Next task" }),
    );

    expect(body.stopped?.id).toBe(running.id);
    expect(body.stopped?.endedAt).toBe(body.started.startedAt);
  });

  it("leaves exactly one running timer after two concurrent starts", async () => {
    let tick = 0;
    const tickingApp = buildApp(db, pool, () => new Date(FIXED_NOW.getTime() + tick++ * 1000));

    const responses = await Promise.all([
      call(tickingApp, "POST", "/timer/start", { title: "A" }),
      call(tickingApp, "POST", "/timer/start", { title: "B" }),
    ]);

    expect(responses.map((res) => res.status)).toEqual([201, 201]);
    expect(await db.$count(entries, isNull(entries.endedAt))).toBe(1);
  });

  it("rejects a start that would overlap an entry ending after now", async () => {
    await insertEntry(db, {
      userId,
      startedAt: "2026-12-16T05:30:00Z",
      endedAt: "2026-12-16T07:00:00Z",
    });

    const res = await call(app, "POST", "/timer/start", { title: "Too early" });

    expect(res.status).toBe(409);
  });
});

describe("POST /api/timer/stop", () => {
  it("stops the running timer at now by default", async () => {
    await insertEntry(db, { userId, startedAt: "2026-12-16T05:00:00Z", endedAt: null });

    const body = await readEntry(await call(app, "POST", "/timer/stop", {}));

    expect(body.endedAt).toBe(FIXED_NOW.toISOString());
  });

  it("stops at a chosen earlier time", async () => {
    await insertEntry(db, { userId, startedAt: "2026-12-15T07:10:00Z", endedAt: null });

    const body = await readEntry(
      await call(app, "POST", "/timer/stop", { endedAt: "2026-12-15T10:00:00Z" }),
    );

    expect(body.endedAt).toBe("2026-12-15T10:00:00.000Z");
  });

  it("rejects an end before the start", async () => {
    await insertEntry(db, { userId, startedAt: "2026-12-16T05:00:00Z", endedAt: null });

    const res = await call(app, "POST", "/timer/stop", { endedAt: "2026-12-16T04:00:00Z" });

    expect(res.status).toBe(400);
  });

  it("rejects an end in the future", async () => {
    await insertEntry(db, { userId, startedAt: "2026-12-16T05:00:00Z", endedAt: null });

    const res = await call(app, "POST", "/timer/stop", { endedAt: "2026-12-16T06:30:00Z" });

    expect(res.status).toBe(400);
  });

  it("returns 409 when no timer is running", async () => {
    const res = await call(app, "POST", "/timer/stop", {});

    expect((await readError(res)).code).toBe("no_running_timer");
  });
});

describe("GET /api/timer", () => {
  it("returns null when nothing runs", async () => {
    const res = await call(app, "GET", "/timer");

    expect(await res.json()).toBeNull();
  });
});
