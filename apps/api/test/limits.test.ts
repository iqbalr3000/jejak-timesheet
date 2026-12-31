import { apiTokens, clientLimits, clients, projects, users } from "@jejak/db";
import { dayTotalSchema } from "@jejak/shared/entries";
import { clientLimitSchema } from "@jejak/shared/limits";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { hashToken } from "../src/lib/credentials";
import {
  asMember,
  buildApp,
  call,
  createOtherUser,
  FIXED_NOW,
  insertEntry,
  readEntries,
  readError,
  resetWithDefaultUser,
  testDatabase,
} from "./helpers";

const { db, pool } = testDatabase();
const app = buildApp(db, pool);
const tomorrow = buildApp(db, pool, () => new Date(FIXED_NOW.getTime() + 86_400_000));
const DECEMBER = "from=2026-12-01&to=2026-12-31";
const UNKNOWN_ID = "3f1c0a52-7c39-4a8e-9a53-0d3f0f6f9a11";
let ownerId: string;
let memberId: string;
let acme: string;

async function insertClient(name: string): Promise<string> {
  const [client] = await db.insert(clients).values({ name }).returning({ id: clients.id });

  if (!client) {
    throw new Error(`${name} was not inserted`);
  }

  return client.id;
}

async function insertProject(key: string, clientId: string | null): Promise<string> {
  const [project] = await db
    .insert(projects)
    .values({ key, name: key, clientId })
    .returning({ id: projects.id });

  if (!project) {
    throw new Error(`${key} was not inserted`);
  }

  return project.id;
}

const limitPath = (userId: string, clientId = acme) => `/people/${userId}/limits/${clientId}`;
const setLimit = (userId: string, dailyMinutes: unknown, headers = {}, on = app) =>
  call(on, "PUT", limitPath(userId), { dailyMinutes }, headers);
const readLimits = async (res: Response) => z.array(clientLimitSchema).parse(await res.json());
const storedLimits = () =>
  db
    .select({ validFrom: clientLimits.validFrom, dailyMinutes: clientLimits.dailyMinutes })
    .from(clientLimits)
    .orderBy(asc(clientLimits.validFrom));

afterAll(() => pool.end());
beforeEach(async () => {
  ownerId = await resetWithDefaultUser(db, pool);
  memberId = await createOtherUser(db);
  acme = await insertClient("Acme Studio");
});

describe("PUT /api/people/:id/limits/:clientId", () => {
  it("saves a limit from the person's own date", async () => {
    await db.update(users).set({ timezone: "Pacific/Kiritimati" }).where(eq(users.id, memberId));
    const late = buildApp(db, pool, () => new Date("2026-12-16T12:00:00Z"));

    const res = await setLimit(memberId, 240, {}, late);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      userId: memberId,
      clientId: acme,
      validFrom: "2026-12-17",
      dailyMinutes: 240,
    });
  });

  it("keeps the earlier days when the limit changes, and one row per day", async () => {
    await setLimit(memberId, 240);
    await setLimit(memberId, 300, {}, tomorrow);
    await setLimit(memberId, 360, {}, tomorrow);

    expect(await storedLimits()).toEqual([
      { validFrom: "2026-12-16", dailyMinutes: 240 },
      { validFrom: "2026-12-17", dailyMinutes: 360 },
    ]);
  });

  describe("after the person's timezone moved west", () => {
    const lateEvening = buildApp(db, pool, () => new Date("2026-12-16T22:00:00Z"));
    const moveTo = (timezone: string) =>
      db.update(users).set({ timezone }).where(eq(users.id, memberId));

    beforeEach(async () => {
      await setLimit(memberId, 120);
      await moveTo("Asia/Jakarta");
      await setLimit(memberId, 240, {}, lateEvening);
      await moveTo("America/New_York");
    });

    it("isn't undone the next day by a limit from before", async () => {
      await setLimit(memberId, 360, {}, lateEvening);

      expect(await storedLimits()).toEqual([{ validFrom: "2026-12-16", dailyMinutes: 360 }]);
    });

    it("leaves later limits of other people and other clients alone", async () => {
      const northwind = await insertClient("Northwind");
      const later = { validFrom: "2026-12-17", dailyMinutes: 60 };
      await db.insert(clientLimits).values([
        { ...later, userId: memberId, clientId: northwind },
        { ...later, userId: ownerId, clientId: acme },
      ]);

      await setLimit(memberId, 360, {}, lateEvening);

      expect(await storedLimits()).toEqual([
        { validFrom: "2026-12-16", dailyMinutes: 360 },
        later,
        later,
      ]);
    });

    it("stays removed the next day", async () => {
      await call(lateEvening, "DELETE", limitPath(memberId));

      expect(await storedLimits()).toEqual([{ validFrom: "2026-12-16", dailyMinutes: null }]);
    });
  });

  it("waits for a timezone change that is being saved", async () => {
    const noon = buildApp(db, pool, () => new Date("2026-12-16T12:00:00Z"));
    const other = await pool.connect();

    try {
      await other.query("begin");
      await other.query("update users set timezone = 'Pacific/Kiritimati' where id = $1", [
        memberId,
      ]);
      const saving = setLimit(memberId, 240, {}, noon);
      await Promise.race([saving, new Promise((resolve) => setTimeout(resolve, 300))]);
      await other.query("commit");

      expect(await (await saving).json()).toMatchObject({ validFrom: "2026-12-17" });
    } finally {
      other.release();
    }
  });

  it.each([29, 1441, 60.5, "240", null])("refuses %s minutes", async (minutes) => {
    expect((await setLimit(memberId, minutes)).status).toBe(400);
    expect(await storedLimits()).toEqual([]);
  });

  it("refuses fields it doesn't know", async () => {
    const body = { dailyMinutes: 240, validFrom: "2020-01-01" };

    expect((await call(app, "PUT", limitPath(memberId), body)).status).toBe(400);
  });

  it("answers 404 for an unknown person or client", async () => {
    const body = { dailyMinutes: 240 };
    const paths = [limitPath(UNKNOWN_ID), limitPath(memberId, UNKNOWN_ID), limitPath("x")];
    const answers = await Promise.all(paths.map((path) => call(app, "PUT", path, body)));

    expect(answers.map(({ status }) => status)).toEqual([404, 404, 404]);
  });

  it("is refused for a member, also on themselves", async () => {
    expect((await setLimit(memberId, 600, asMember)).status).toBe(403);
    expect((await call(app, "DELETE", limitPath(memberId), undefined, asMember)).status).toBe(403);
    expect(await storedLimits()).toEqual([]);
  });

  it("is refused for the owner's API token", async () => {
    const tokenHash = hashToken("jejak_limits_token");
    await db.insert(apiTokens).values({ userId: ownerId, name: "Claude", tokenHash });
    const headers = { cookie: "", authorization: "Bearer jejak_limits_token" };

    expect((await call(app, "GET", "/limits", undefined, headers)).status).toBe(200);
    expect((await setLimit(memberId, 600, headers)).status).toBe(403);
  });
});

describe("DELETE /api/people/:id/limits/:clientId", () => {
  it("ends the limit today and keeps the earlier days", async () => {
    await setLimit(memberId, 240);

    const res = await call(tomorrow, "DELETE", limitPath(memberId));

    expect(res.status).toBe(204);
    expect(await storedLimits()).toEqual([
      { validFrom: "2026-12-16", dailyMinutes: 240 },
      { validFrom: "2026-12-17", dailyMinutes: null },
    ]);
  });

  it("answers 404 when there is no limit today", async () => {
    await setLimit(memberId, 240);
    await call(app, "DELETE", limitPath(memberId));

    expect((await call(app, "DELETE", limitPath(memberId))).status).toBe(404);
    expect((await call(app, "DELETE", limitPath(ownerId))).status).toBe(404);
  });
});

describe("GET /api/limits", () => {
  it("shows a member only their own, and the owner everyone's", async () => {
    await setLimit(ownerId, 240);
    await setLimit(memberId, 360);

    const own = await readLimits(await call(app, "GET", "/limits", undefined, asMember));
    const all = await readLimits(await call(app, "GET", "/limits"));

    expect(own.map(({ userId }) => userId)).toEqual([memberId]);
    expect(all.map(({ userId }) => userId).sort()).toEqual([ownerId, memberId].sort());
  });
});

describe("the first client", () => {
  const createProject = (key: string, client: string) =>
    call(app, "POST", "/projects", { key, name: key, client });

  beforeEach(async () => {
    await db.delete(clients);
    await call(app, "PATCH", "/me", { dailyTargetMinutes: 300 });
  });

  it("takes over the owner's daily target, for all earlier days", async () => {
    await createProject("SHOP", "Acme Studio");

    const limits = await readLimits(await call(app, "GET", "/limits"));
    expect(limits).toEqual([
      {
        userId: ownerId,
        clientId: expect.any(String),
        validFrom: "1970-01-01",
        dailyMinutes: 300,
      },
    ]);
  });

  it("copies nothing for a second client", async () => {
    await createProject("SHOP", "Acme Studio");
    await createProject("MOB", "Northwind");

    expect(await storedLimits()).toHaveLength(1);
  });

  it("copies the target once when two clients arrive together", async () => {
    await Promise.all([
      createProject("SHOP", "Acme Studio"),
      createProject("MOB", "Northwind"),
      createProject("KOP", "Kopi Nusantara"),
    ]);

    expect(await db.select().from(clients)).toHaveLength(3);
    expect(await storedLimits()).toHaveLength(1);
  });

  it("can also come from editing a project", async () => {
    await createProject("SHOP", "");
    const [project] = await db.select({ id: projects.id }).from(projects);

    await call(app, "PATCH", `/projects/${project?.id}`, { client: "Acme Studio" });

    expect(await storedLimits()).toEqual([{ validFrom: "1970-01-01", dailyMinutes: 300 }]);
  });
});

describe("hours of other people", () => {
  const titles = async (res: Response) => (await readEntries(res)).map(({ title }) => title);

  beforeEach(async () => {
    const hour = { startedAt: "2026-12-15T02:00:00Z", endedAt: "2026-12-15T03:00:00Z" };
    await insertEntry(db, { ...hour, userId: ownerId, title: "Owner's" });
    await insertEntry(db, { ...hour, userId: memberId, title: "Member's" });
    await call(app, "PUT", "/days-off/2026-12-25", { reason: "Owner's leave" });
    await call(app, "PUT", "/days-off/2026-12-24", { reason: "Member's leave" }, asMember);
  });

  it("are readable for the owner, one person or everyone", async () => {
    const own = await call(app, "GET", `/entries?${DECEMBER}`);
    const one = await call(app, "GET", `/entries?${DECEMBER}&person=${memberId}`);
    const all = await call(app, "GET", `/entries?${DECEMBER}&person=all`);

    expect(await titles(own)).toEqual(["Owner's"]);
    expect(await titles(one)).toEqual(["Member's"]);
    expect((await titles(all)).sort()).toEqual(["Member's", "Owner's"]);
  });

  it.each(["entries", "reports/entries.csv", "days-off"])(
    "are refused for a member on /%s",
    async (path) => {
      const url = `/${path}?${DECEMBER}&person=`;
      const others = await call(app, "GET", url + ownerId, undefined, asMember);
      const own = await call(app, "GET", url + memberId, undefined, asMember);

      expect(others.status).toBe(403);
      expect(await others.text()).not.toContain("Owner's");
      expect(own.status).toBe(200);
      expect(await own.text()).toContain("Member's");
    },
  );

  it.each(["entries", "reports/entries.csv"])("are refused as a whole on /%s", async (path) => {
    const res = await call(app, "GET", `/${path}?${DECEMBER}&person=all`, undefined, asMember);

    expect(res.status).toBe(403);
    expect((await readError(res)).code).toBe("forbidden");
  });

  it("don't tell a member whether a person exists", async () => {
    const url = `/entries?${DECEMBER}&person=${UNKNOWN_ID}`;

    expect((await call(app, "GET", url, undefined, asMember)).status).toBe(403);
    expect((await call(app, "GET", url)).status).toBe(404);
  });

  it("are not offered as a whole for days off", async () => {
    expect((await call(app, "GET", `/days-off?${DECEMBER}&person=all`)).status).toBe(400);
    const one = await call(app, "GET", `/days-off?${DECEMBER}&person=${memberId}`);
    expect(await one.json()).toEqual([{ date: "2026-12-24", reason: "Member's leave" }]);
  });

  it("stay on the day of the person who tracked them", async () => {
    await db.update(users).set({ timezone: "America/New_York" }).where(eq(users.id, memberId));
    await insertEntry(db, {
      userId: memberId,
      title: "Late in New York",
      startedAt: "2026-12-11T03:00:00Z",
      endedAt: "2026-12-11T04:00:00Z",
    });
    const on = (day: string) =>
      call(app, "GET", `/entries?from=${day}&to=${day}&person=${memberId}`).then(titles);
    const csv = await call(
      app,
      "GET",
      `/reports/entries.csv?from=2026-12-10&to=2026-12-10&person=${memberId}`,
    );

    expect(await on("2026-12-10")).toEqual(["Late in New York"]);
    expect(await on("2026-12-11")).toEqual([]);
    expect(await csv.text()).toContain("2026-12-10,22:00,23:00,,Late in New York");
  });

  it("name the person in the CSV of the whole team only", async () => {
    await db
      .update(users)
      .set({ name: "Nadya Putri", timezone: "America/New_York" })
      .where(eq(users.id, memberId));
    const csv = async (query: string) =>
      (await call(app, "GET", `/reports/entries.csv?${DECEMBER}${query}`)).text();

    const team = await csv("&person=all");

    expect(team.split("\r\n")[0]).toBe("Date,Start,End,Ticket,Task,Notes,Duration,Minutes,Person");
    expect(team).toContain("2026-12-14,21:00,22:00,,Member's,,1:00,60,Nadya Putri");
    expect(team).toContain("2026-12-15,09:00,10:00,,Owner's,,1:00,60,owner@jejak.test");
    expect(await csv(`&person=${memberId}`)).not.toContain("Person");
    expect(await csv("")).not.toContain("Person");
  });
});

describe("the CSV of everyone in one project", () => {
  it("adds up to the same total as the entries on the screen", async () => {
    const shop = await insertProject("SHOP", acme);
    await db.update(users).set({ timezone: "America/New_York" }).where(eq(users.id, memberId));
    const hours = [
      {
        userId: ownerId,
        projectId: shop,
        from: "2026-12-15T02:00:00Z",
        to: "2026-12-15T03:10:00Z",
      },
      {
        userId: memberId,
        projectId: shop,
        from: "2026-12-16T04:00:00Z",
        to: "2026-12-16T04:25:00Z",
      },
      {
        userId: memberId,
        projectId: shop,
        from: "2026-12-16T05:30:00Z",
        to: "2026-12-16T06:00:00Z",
      },
      {
        userId: ownerId,
        projectId: null,
        from: "2026-12-15T05:00:00Z",
        to: "2026-12-15T06:00:00Z",
      },
    ];

    for (const { from, to, ...entry } of hours) {
      await insertEntry(db, { ...entry, startedAt: from, endedAt: to });
    }

    const query = `from=2026-12-15&to=2026-12-15&project=${shop}&person=all`;
    const shown = await readEntries(await call(app, "GET", `/entries?${query}`));
    const csv = await (await call(app, "GET", `/reports/entries.csv?${query}`)).text();
    const rows = csv.trim().split("\r\n").slice(1);

    expect(shown).toHaveLength(2);
    expect(rows.map((row) => Number(row.split(",")[7])).sort()).toEqual([25, 70]);
  });
});

describe("GET /api/days per client", () => {
  it("splits the total over clients, with hours that have none", async () => {
    const shop = await insertProject("SHOP", acme);
    const site = await insertProject("SITE", acme);
    const own = await insertProject("OWN", null);
    const hours = [shop, site, own, null];

    for (const [index, projectId] of hours.entries()) {
      await insertEntry(db, {
        userId: ownerId,
        projectId,
        startedAt: `2026-12-15T0${index}:00:00Z`,
        endedAt: `2026-12-15T0${index}:30:00Z`,
      });
    }

    const res = await call(app, "GET", `/days?${DECEMBER}`);

    expect(z.array(dayTotalSchema).parse(await res.json())).toEqual([
      {
        date: "2026-12-15",
        minutes: 120,
        clients: [
          { clientId: acme, minutes: 60 },
          { clientId: null, minutes: 60 },
        ],
      },
    ]);
  });
});
