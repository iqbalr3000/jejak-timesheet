import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  buildApp,
  call,
  readError,
  readIssuePaths,
  resetWithDefaultUser,
  testDatabase,
} from "./helpers";

const { db, pool } = testDatabase();
const app = buildApp(db, pool);

afterAll(() => pool.end());

describe("GET /api/me", () => {
  beforeEach(() => resetWithDefaultUser(db, pool));

  it("returns the default settings", async () => {
    const res = await call(app, "GET", "/me");

    expect(await res.json()).toMatchObject({
      email: "owner@jejak.test",
      role: "owner",
      name: "",
      client: "",
      dailyTargetMinutes: 240,
      workDays: [1, 2, 3, 4, 5],
      timezone: "Asia/Jakarta",
      theme: "system",
    });
  });
});

describe("PATCH /api/me", () => {
  beforeEach(() => resetWithDefaultUser(db, pool));

  it("persists the update", async () => {
    await call(app, "PATCH", "/me", { client: "Baskit", workDays: [5, 1], theme: "light" });

    const res = await call(app, "GET", "/me");

    expect(await res.json()).toMatchObject({ client: "Baskit", workDays: [1, 5], theme: "light" });
  });

  it("rejects a target outside 30–1440 and names the field", async () => {
    const res = await call(app, "PATCH", "/me", { dailyTargetMinutes: 20 });
    const error = await readError(res);

    expect(res.status).toBe(400);
    expect(readIssuePaths(error.details)).toEqual([["dailyTargetMinutes"]]);
  });

  it("rejects an unknown timezone", async () => {
    const res = await call(app, "PATCH", "/me", { timezone: "Mars/Olympus" });

    expect(res.status).toBe(400);
  });

  it.each([
    { id: "00000000-0000-0000-0000-000000000000" },
    { role: "owner" },
    { email: "someone@jejak.test" },
    { isActive: true },
  ])("rejects an attempt to set %o", async (patch) => {
    const res = await call(app, "PATCH", "/me", patch);

    expect(res.status).toBe(400);
  });
});
