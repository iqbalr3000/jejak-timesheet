import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { createDb, migrationsFolder, runMigrations } from "@jejak/db";
import { requireTestDatabaseUrl } from "@jejak/db/testing";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

const DATABASE = "jejak_migration_test";
const journalSchema = z.looseObject({ entries: z.array(z.looseObject({ tag: z.string() })) });

let admin: pg.Pool;
let pool: pg.Pool;
let beforeAuth: string;
let beforeProjects: string;
let beforeTasks: string;
let beforeLimits: string;
let beforeComments: string;

function copyMigrationsBefore(nextTag: string): string {
  const folder = mkdtempSync(path.join(tmpdir(), "jejak-migrations-"));
  cpSync(migrationsFolder, folder, { recursive: true });

  const journalPath = path.join(folder, "meta/_journal.json");
  const journal = journalSchema.parse(JSON.parse(readFileSync(journalPath, "utf8")));
  const entries = journal.entries.filter(({ tag }) => tag < nextTag);
  writeFileSync(journalPath, JSON.stringify({ ...journal, entries }));

  return folder;
}

beforeAll(async () => {
  const url = new URL(requireTestDatabaseUrl());
  admin = createDb(url.href).pool;
  await admin.query(`drop database if exists ${DATABASE} with (force)`);
  await admin.query(`create database ${DATABASE}`);

  url.pathname = `/${DATABASE}`;
  pool = createDb(url.href).pool;
  beforeAuth = copyMigrationsBefore("0002");
  beforeProjects = copyMigrationsBefore("0003");
  beforeTasks = copyMigrationsBefore("0004");
  beforeLimits = copyMigrationsBefore("0005");
  beforeComments = copyMigrationsBefore("0006");
});
afterAll(async () => {
  await pool.end();
  await admin.query(`drop database if exists ${DATABASE}`);
  await admin.end();
  rmSync(beforeAuth, { recursive: true });
  rmSync(beforeProjects, { recursive: true });
  rmSync(beforeTasks, { recursive: true });
  rmSync(beforeLimits, { recursive: true });
  rmSync(beforeComments, { recursive: true });
});

describe("migrations on a database with hours", () => {
  it("0002 makes the oldest user the owner and changes no entry", async () => {
    await runMigrations(pool, beforeAuth);
    await pool.query(
      "insert into users (name, created_at) values ('Newer', '2026-12-20'), ('Oldest', '2026-12-16')",
    );
    await pool.query(
      `insert into entries (user_id, title, started_at, ended_at)
       select id, 'Work', '2026-12-16T02:00Z', '2026-12-16T03:00Z' from users`,
    );
    const before = await pool.query("select * from entries order by id");

    await runMigrations(pool, beforeProjects);

    const users = await pool.query("select name, role, is_active from users order by created_at");
    expect(users.rows).toEqual([
      { name: "Oldest", role: "owner", is_active: true },
      { name: "Newer", role: "member", is_active: true },
    ]);
    const after = await pool.query("select * from entries order by id");
    expect(before.rows).toHaveLength(2);
    expect(after.rows).toEqual(before.rows);
  });

  it("0003 only adds an empty project to each entry", async () => {
    const before = await pool.query("select * from entries order by id");

    await runMigrations(pool, beforeTasks);

    const after = await pool.query("select * from entries order by id");
    expect(before.rows).toHaveLength(2);
    expect(after.rows).toEqual(before.rows.map((row) => ({ ...row, project_id: null })));
  });

  it("0004 only adds an empty task to each entry, in a project or not", async () => {
    await pool.query("insert into projects (key, name) values ('SHOP', 'Shop')");
    await pool.query(
      `update entries set project_id = (select id from projects)
       where user_id = (select id from users where name = 'Oldest')`,
    );
    const before = await pool.query("select * from entries order by id");

    await runMigrations(pool, beforeLimits);

    const after = await pool.query("select * from entries order by id");
    expect(before.rows).toHaveLength(2);
    expect(after.rows).toEqual(before.rows.map((row) => ({ ...row, task_id: null })));
  });

  it("0005 turns the owner's target into a limit for the only client, and changes no entry", async () => {
    await pool.query("insert into clients (name) values ('Acme Studio')");
    await pool.query("update users set daily_target_minutes = 300 where role = 'owner'");
    const before = await pool.query("select * from entries order by id");

    await runMigrations(pool, beforeComments);

    const limits = await pool.query(
      `select users.name, clients.name as client, valid_from::text, daily_minutes
       from client_limits join users on users.id = user_id join clients on clients.id = client_id`,
    );
    expect(limits.rows).toEqual([
      { name: "Oldest", client: "Acme Studio", valid_from: "1970-01-01", daily_minutes: 300 },
    ]);
    const after = await pool.query("select * from entries order by id");
    expect(before.rows).toHaveLength(2);
    expect(after.rows).toEqual(before.rows);
  });

  it("0006 starts tasks with an empty history, and changes no task or entry", async () => {
    await pool.query(
      `insert into tasks (project_id, number, title, created_by)
       select projects.id, 1, 'Login', users.id from projects, users where users.role = 'owner'`,
    );
    const read = async () => [
      (await pool.query("select * from tasks order by id")).rows,
      (await pool.query("select * from entries order by id")).rows,
    ];
    const before = await read();

    await runMigrations(pool, migrationsFolder);

    expect(before.map((rows) => rows.length)).toEqual([1, 2]);
    expect(await read()).toEqual(before);
    expect((await pool.query("select * from task_events")).rows).toEqual([]);
  });

  it.each([0, 2])("0005 copies nothing with %i clients", async (count) => {
    const name = `${DATABASE}_${count}`;
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.query(`create database ${name}`);
    const url = new URL(requireTestDatabaseUrl());
    url.pathname = `/${name}`;
    const other = createDb(url.href).pool;

    try {
      await runMigrations(other, beforeLimits);
      await other.query("insert into users (name, role) values ('Raka', 'owner')");
      await other.query(
        "insert into clients (name) select 'Client ' || n from generate_series(1, $1::int) n",
        [count],
      );
      await runMigrations(other, migrationsFolder);

      expect((await other.query("select * from client_limits")).rows).toEqual([]);
    } finally {
      await other.end();
      await admin.query(`drop database if exists ${name}`);
    }
  });
});
