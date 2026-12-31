import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  asMember,
  buildApp,
  call,
  createOtherUser,
  insertEntry,
  readEntries,
  readEntry,
  resetWithDefaultUser,
  testDatabase,
} from "./helpers";

const { db, pool } = testDatabase();
const app = buildApp(db, pool);
const DECEMBER = "from=2026-12-01&to=2026-12-31";
let ownerEntryId: string;

const member = (method: string, path: string, body?: unknown) =>
  call(app, method, path, body, asMember);

afterAll(() => pool.end());
beforeEach(async () => {
  const ownerId = await resetWithDefaultUser(db, pool);
  await createOtherUser(db);
  const running = await insertEntry(db, {
    userId: ownerId,
    startedAt: "2026-12-16T05:00:00Z",
    endedAt: null,
    title: "Owner's task",
  });
  ownerEntryId = running.id;
  await call(app, "PUT", "/days-off/2026-12-25", { reason: "Christmas" });
});

describe("a member", () => {
  it.each([`/entries?${DECEMBER}`, `/days?${DECEMBER}`, `/days-off?${DECEMBER}`, "/titles"])(
    "gets nothing of the owner's from %s",
    async (path) => {
      expect(await (await call(app, "GET", path)).json()).toHaveLength(1);

      expect(await (await member("GET", path)).json()).toEqual([]);
    },
  );

  it("doesn't see the owner's running timer", async () => {
    expect(await (await member("GET", "/timer")).json()).toBeNull();
  });

  it("doesn't export the owner's hours", async () => {
    const csv = await (await member("GET", `/reports/entries.csv?${DECEMBER}`)).text();

    expect(csv).not.toContain("Owner's task");
  });

  it("can't change or delete the owner's entry", async () => {
    const patched = await member("PATCH", `/entries/${ownerEntryId}`, { title: "Changed" });
    const deleted = await member("DELETE", `/entries/${ownerEntryId}`);

    expect([patched.status, deleted.status]).toEqual([404, 404]);
    const entries = await readEntries(await call(app, "GET", `/entries?${DECEMBER}`));
    expect(entries.map(({ title }) => title)).toEqual(["Owner's task"]);
  });

  it("can't remove the owner's day off", async () => {
    expect((await member("DELETE", "/days-off/2026-12-25")).status).toBe(404);
  });

  it("starts and stops a timer without touching the owner's", async () => {
    await member("POST", "/timer/start", { title: "Member's task" });
    await member("DELETE", `/entries/${(await readEntry(await member("GET", "/timer"))).id}`);

    expect((await readEntry(await call(app, "GET", "/timer"))).id).toBe(ownerEntryId);
  });

  it("changes only their own settings", async () => {
    await member("PATCH", "/me", { client: "Member's client" });

    expect(await (await member("GET", "/me")).json()).toMatchObject({
      role: "member",
      client: "Member's client",
    });
    expect(await (await call(app, "GET", "/me")).json()).toMatchObject({
      role: "owner",
      client: "",
    });
  });
});
