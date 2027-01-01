import { clients, entries, projects } from "@jejak/db";
import { projectSchema } from "@jejak/shared/projects";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import {
  asMember,
  buildApp,
  call,
  createOtherUser,
  insertEntry,
  readEntries,
  readEntry,
  readError,
  readIssuePaths,
  resetWithDefaultUser,
  testDatabase,
  waitForBlockedQueries,
} from "./helpers";

const { db, pool } = testDatabase();
const app = buildApp(db, pool);
const DECEMBER = "from=2026-12-01&to=2026-12-31";
const UNKNOWN_ID = "3f1c0a52-7c39-4a8e-9a53-0d3f0f6f9a11";
let ownerId: string;
let memberId: string;

afterAll(() => pool.end());
beforeEach(async () => {
  ownerId = await resetWithDefaultUser(db, pool);
  memberId = await createOtherUser(db);
});

const allEntries = () => db.select().from(entries).orderBy(asc(entries.startedAt));
const readProject = async (res: Response) => projectSchema.parse(await res.json());

async function createProject(key: string, client = "") {
  const res = await call(app, "POST", "/projects", { key, name: `Project ${key}`, client });
  expect(res.status).toBe(201);
  return readProject(res);
}

const archive = (id: string) => call(app, "PATCH", `/projects/${id}`, { archived: true });

function insertHour(userId: string, day: number, projectId: string | null = null, title = "Task") {
  const date = `2026-12-${String(day).padStart(2, "0")}`;

  return insertEntry(db, {
    userId,
    title,
    projectId,
    startedAt: `${date}T02:00:00Z`,
    endedAt: `${date}T03:00:00Z`,
  });
}

describe("POST /api/projects", () => {
  it("saves the project with a capitalized code and its client", async () => {
    const res = await call(app, "POST", "/projects", {
      key: "shop",
      name: " Shop rebuild ",
      client: "Acme Studio",
    });

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      id: expect.any(String),
      key: "SHOP",
      name: "Shop rebuild",
      client: { id: expect.any(String), name: "Acme Studio" },
      archivedAt: null,
    });
  });

  it("names the project that already uses the code", async () => {
    await createProject("SHOP");

    const res = await call(app, "POST", "/projects", { key: "SHOP", name: "Other" });

    expect(res.status).toBe(409);
    expect(await readError(res)).toMatchObject({
      code: "conflict",
      message: "SHOP is already used by Project SHOP.",
    });
  });

  it("creates no client when the code is taken", async () => {
    await createProject("SHOP");

    await call(app, "POST", "/projects", { key: "SHOP", name: "Other", client: "Acme" });

    expect(await db.select().from(clients)).toEqual([]);
  });

  it("reuses a client whose name differs only in case", async () => {
    const first = await createProject("SHOP", "Acme Studio");
    const second = await createProject("BLOG", "acme studio");

    expect(first.client?.name).toBe("Acme Studio");
    expect(second.client).toEqual(first.client);
  });

  it("creates a client once when two projects ask for it at the same time", async () => {
    const [first, second] = await Promise.all([
      createProject("SHOP", "Acme"),
      createProject("BLOG", "ACME"),
    ]);

    expect(first.client?.id).toBe(second.client?.id);
    expect(await db.select().from(clients)).toHaveLength(1);
  });
});

describe("existing entries and the first project", () => {
  const withExisting = (key: string) =>
    call(app, "POST", "/projects", { key, name: key, includeExistingEntries: true });

  it("adds only the project to the owner's entries", async () => {
    await insertHour(ownerId, 1);
    await insertHour(ownerId, 2);
    await insertHour(memberId, 3);
    const before = await allEntries();
    expect(before).toHaveLength(3);

    const project = await readProject(await withExisting("SHOP"));

    expect(await allEntries()).toEqual(
      before.map((entry) =>
        entry.userId === ownerId ? { ...entry, projectId: project.id } : entry,
      ),
    );
  });

  it("leaves the entries alone when not asked", async () => {
    await insertHour(ownerId, 1);

    await createProject("SHOP");

    expect((await allEntries()).map((entry) => entry.projectId)).toEqual([null]);
  });

  it("is refused for a second project and changes nothing", async () => {
    await createProject("SHOP");
    await insertHour(ownerId, 1);

    const res = await withExisting("BLOG");

    expect(res.status).toBe(400);
    expect((await allEntries()).map((entry) => entry.projectId)).toEqual([null]);
    expect(await db.select().from(projects)).toHaveLength(1);
  });

  it("goes to one project when two are created at the same moment", async () => {
    await insertHour(ownerId, 1);
    const holder = await pool.connect();
    await holder.query("begin");
    await holder.query("lock table projects in access exclusive mode");

    const requests = [withExisting("SHOP"), withExisting("BLOG")];
    await waitForBlockedQueries(pool, 2);
    await holder.query("commit");
    holder.release();
    const statuses = (await Promise.all(requests)).map((res) => res.status);

    expect(statuses.sort()).toEqual([201, 400]);
    const [project] = await db.select().from(projects);
    expect((await allEntries()).map((entry) => entry.projectId)).toEqual([project?.id]);
  });

  it("counts only the caller's entries without a project", async () => {
    const project = await createProject("SHOP");
    await insertHour(ownerId, 1);
    await insertHour(ownerId, 2, project.id);
    await insertHour(memberId, 3);

    const res = await call(app, "GET", "/projects/unassigned-entries");

    expect(await res.json()).toEqual({ count: 1 });
  });
});

describe("PATCH /api/projects/:id", () => {
  it("changes only the fields that are sent", async () => {
    const project = await createProject("SHOP", "Acme");

    const res = await call(app, "PATCH", `/projects/${project.id}`, { name: "New shop" });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...project, name: "New shop" });
  });

  it("removes the client with an empty name", async () => {
    const project = await createProject("SHOP", "Acme");

    const res = await call(app, "PATCH", `/projects/${project.id}`, { client: "" });

    expect((await readProject(res)).client).toBeNull();
  });

  it("archives and restores", async () => {
    const { id } = await createProject("SHOP");

    expect((await readProject(await archive(id))).archivedAt).not.toBeNull();
    const restored = await call(app, "PATCH", `/projects/${id}`, { archived: false });

    expect((await readProject(restored)).archivedAt).toBeNull();
  });

  it("keeps the first date when archived twice", async () => {
    const { id } = await createProject("SHOP");
    const first = await readProject(await archive(id));
    const nextDay = buildApp(db, pool, () => new Date("2026-12-17T06:00:00Z"));

    const res = await call(nextDay, "PATCH", `/projects/${id}`, { archived: true });

    expect(first.archivedAt).toBe("2026-12-16T06:00:00.000Z");
    expect((await readProject(res)).archivedAt).toBe(first.archivedAt);
  });

  it("rejects a code another project uses", async () => {
    await createProject("SHOP");
    const { id } = await createProject("BLOG");

    expect((await call(app, "PATCH", `/projects/${id}`, { key: "SHOP" })).status).toBe(409);
  });

  it("returns 404 for an unknown project", async () => {
    const res = await call(app, "PATCH", `/projects/${UNKNOWN_ID}`, { name: "X" });

    expect(res.status).toBe(404);
  });
});

describe("PATCH /api/clients/:id", () => {
  it("renames the client for all of its projects", async () => {
    const project = await createProject("SHOP", "Amce");
    await createProject("BLOG", "Amce");

    const res = await call(app, "PATCH", `/clients/${project.client?.id}`, { name: "Acme" });

    expect(res.status).toBe(200);
    const listed = z.array(projectSchema).parse(await (await call(app, "GET", "/projects")).json());
    expect(listed.map((item) => item.client?.name)).toEqual(["Acme", "Acme"]);
  });

  it("rejects a name another client has, ignoring case", async () => {
    await createProject("SHOP", "Acme");
    const other = await createProject("BLOG", "Globex");

    const res = await call(app, "PATCH", `/clients/${other.client?.id}`, { name: "ACME" });

    expect(res.status).toBe(409);
  });

  it("returns 404 for an unknown client", async () => {
    const res = await call(app, "PATCH", `/clients/${UNKNOWN_ID}`, { name: "Acme" });

    expect(res.status).toBe(404);
  });
});

describe("a member", () => {
  it("sees the projects, archived ones included", async () => {
    const shop = await createProject("SHOP");
    const blog = await createProject("BLOG");
    await archive(blog.id);

    const res = await call(app, "GET", "/projects", undefined, asMember);

    expect(z.array(projectSchema).parse(await res.json())).toMatchObject([
      { id: shop.id, archivedAt: null },
      { id: blog.id, archivedAt: expect.any(String) },
    ]);
  });

  it("can't create or change projects and clients", async () => {
    const project = await createProject("SHOP", "Acme");
    const attempts = [
      await call(app, "POST", "/projects", { key: "MINE", name: "Mine" }, asMember),
      await call(app, "PATCH", `/projects/${project.id}`, { name: "Mine" }, asMember),
      await call(app, "PATCH", `/clients/${project.client?.id}`, { name: "Mine" }, asMember),
    ];

    expect(attempts.map((res) => res.status)).toEqual([403, 403, 403]);
    expect(await (await call(app, "GET", "/projects")).json()).toEqual([project]);
  });
});

describe("a project on an entry", () => {
  const nineToTen = { startedAt: "2026-12-10T02:00:00Z", endedAt: "2026-12-10T03:00:00Z" };

  it("is saved by adding time, starting the timer and editing", async () => {
    const shop = await createProject("SHOP");
    const blog = await createProject("BLOG");

    const added = await readEntry(
      await call(app, "POST", "/entries", { title: "A", projectId: shop.id, ...nineToTen }),
    );
    const timer = await call(app, "POST", "/timer/start", { title: "B", projectId: blog.id });
    const moved = await readEntry(
      await call(app, "PATCH", `/entries/${added.id}`, { projectId: blog.id }),
    );

    expect(added.projectId).toBe(shop.id);
    expect(await timer.json()).toMatchObject({ started: { projectId: blog.id } });
    expect(moved).toEqual({ ...added, projectId: blog.id });
  });

  it("is empty when left out, and stays when an edit leaves it out", async () => {
    const shop = await createProject("SHOP");
    const plain = await readEntry(
      await call(app, "POST", "/entries", { title: "A", ...nineToTen }),
    );
    const inShop = await insertHour(ownerId, 11, shop.id);

    const edited = await call(app, "PATCH", `/entries/${inShop.id}`, { title: "Renamed" });

    expect(plain.projectId).toBeNull();
    expect((await readEntry(edited)).projectId).toBe(shop.id);
  });

  it("can be removed with null", async () => {
    const shop = await createProject("SHOP");
    const { id } = await insertHour(ownerId, 11, shop.id);

    const res = await call(app, "PATCH", `/entries/${id}`, { projectId: null });

    expect((await readEntry(res)).projectId).toBeNull();
  });

  it("must exist", async () => {
    const res = await call(app, "POST", "/entries", {
      title: "A",
      projectId: UNKNOWN_ID,
      ...nineToTen,
    });

    expect(res.status).toBe(400);
    expect(readIssuePaths((await readError(res)).details)).toEqual([["projectId"]]);
  });

  it("can't be an archived one, whichever way it is set", async () => {
    const { id: projectId } = await createProject("SHOP");
    const existing = await insertHour(ownerId, 11);
    await archive(projectId);

    const attempts = [
      await call(app, "POST", "/entries", { title: "A", projectId, ...nineToTen }),
      await call(app, "POST", "/timer/start", { title: "A", projectId }),
      await call(app, "PATCH", `/entries/${existing.id}`, { projectId }),
    ];

    expect(attempts.map((res) => res.status)).toEqual([400, 400, 400]);
    expect(await allEntries()).toEqual([existing]);
  });

  it("keeps the running timer going when the next one is refused", async () => {
    const { id: projectId } = await createProject("SHOP");
    await archive(projectId);
    await insertEntry(db, {
      userId: ownerId,
      title: "Running",
      startedAt: "2026-12-16T05:00:00Z",
      endedAt: null,
    });

    await call(app, "POST", "/timer/start", { title: "A", projectId });

    expect(await (await call(app, "GET", "/timer")).json()).toMatchObject({ title: "Running" });
  });

  it("can still be edited after the project is archived", async () => {
    const shop = await createProject("SHOP");
    const { id } = await insertHour(ownerId, 11, shop.id);
    await archive(shop.id);

    const res = await call(app, "PATCH", `/entries/${id}`, {
      title: "Renamed",
      projectId: shop.id,
    });

    expect(res.status).toBe(200);
    expect(await readEntry(res)).toMatchObject({ title: "Renamed", projectId: shop.id });
  });
});

describe("filters on entries and the CSV", () => {
  let shopId: string;
  let blogId: string;
  let acmeId: string | undefined;

  beforeEach(async () => {
    const shop = await createProject("SHOP", "Acme");
    const blog = await createProject("BLOG", "Acme");
    const other = await createProject("OTH", "Globex");
    [shopId, blogId, acmeId] = [shop.id, blog.id, shop.client?.id];

    await insertHour(ownerId, 1, shopId, "Shop work");
    await insertHour(ownerId, 2, blogId, "Blog work");
    await insertHour(ownerId, 3, other.id, "Globex work");
    await insertHour(ownerId, 4, null, "Loose work");
    await insertHour(memberId, 1, shopId, "Member work");
  });

  const cases: [string, () => string, string[]][] = [
    ["everything", () => "", ["Shop work", "Blog work", "Globex work", "Loose work"]],
    ["one project", () => `&project=${shopId}`, ["Shop work"]],
    ["one client", () => `&client=${acmeId}`, ["Shop work", "Blog work"]],
    ["no project", () => "&project=none", ["Loose work"]],
    ["an unknown client", () => `&client=${UNKNOWN_ID}`, []],
  ];

  it.each(cases)("return the caller's entries for %s", async (_name, filter, titles) => {
    const listed = await readEntries(await call(app, "GET", `/entries?${DECEMBER}${filter()}`));
    const csv = await (
      await call(app, "GET", `/reports/entries.csv?${DECEMBER}${filter()}`)
    ).text();
    const csvTitles = csv
      .split("\r\n")
      .slice(1, -1)
      .map((line) => line.split(",")[4]);

    expect(listed.map((entry) => entry.title)).toEqual(titles);
    expect(csvTitles).toEqual(titles);
  });

  it("add a Project column when the CSV covers several", async () => {
    const csv = async (filter: string) =>
      (await call(app, "GET", `/reports/entries.csv?${DECEMBER}${filter}`)).text();

    expect((await csv(`&client=${acmeId}`)).split("\r\n").slice(0, 2)).toEqual([
      "Date,Start,End,Ticket,Task,Notes,Duration,Minutes,Project",
      "2026-12-01,09:00,10:00,,Shop work,,1:00,60,Project SHOP",
    ]);
    expect((await csv(`&project=${shopId}`)).split("\r\n")[0]).toBe(
      "Date,Start,End,Ticket,Task,Notes,Duration,Minutes",
    );
  });

  it("tell two projects with the same name apart in the CSV", async () => {
    const projectIds = [];

    for (const key of ["WEB", "SITE"]) {
      const res = await call(app, "POST", "/projects", { key, name: "Website", client: "Twins" });
      projectIds.push((await readProject(res)).id);
    }

    await insertHour(ownerId, 20, projectIds[0], "First site");
    await insertHour(ownerId, 21, projectIds[1], "Second site");
    const twins = "from=2026-12-20&to=2026-12-21";
    const csv = await (await call(app, "GET", `/reports/entries.csv?${twins}`)).text();

    expect(csv.split("\r\n")).toEqual([
      "Date,Start,End,Ticket,Task,Notes,Duration,Minutes,Project",
      "2026-12-20,09:00,10:00,,First site,,1:00,60,Website (WEB)",
      "2026-12-21,09:00,10:00,,Second site,,1:00,60,Website (SITE)",
      "",
    ]);
  });

  it("still include an archived project", async () => {
    await archive(shopId);

    const listed = await readEntries(
      await call(app, "GET", `/entries?${DECEMBER}&project=${shopId}`),
    );

    expect(listed).toHaveLength(1);
  });

  it.each([
    ["both a project and a client", () => `&project=${shopId}&client=${acmeId}`],
    ["a malformed id", () => "&project=shop"],
  ])("reject %s", async (_name, filter) => {
    expect((await call(app, "GET", `/entries?${DECEMBER}${filter()}`)).status).toBe(400);
  });
});

it("a project with hours can't be deleted from the database", async () => {
  const shop = await createProject("SHOP");
  await insertHour(ownerId, 1, shop.id);

  await expect(db.delete(projects).where(eq(projects.id, shop.id))).rejects.toThrow();
});
