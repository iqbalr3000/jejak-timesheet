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
let oldMigrations: string;

function copyMigrationsBeforeAuth(): string {
  const folder = mkdtempSync(path.join(tmpdir(), "jejak-migrations-"));
  cpSync(migrationsFolder, folder, { recursive: true });

  const journalPath = path.join(folder, "meta/_journal.json");
  const journal = journalSchema.parse(JSON.parse(readFileSync(journalPath, "utf8")));
  const entries = journal.entries.filter(({ tag }) => tag < "0002");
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
  oldMigrations = copyMigrationsBeforeAuth();
});
afterAll(async () => {
  await pool.end();
  await admin.query(`drop database if exists ${DATABASE} with (force)`);
  await admin.end();
  rmSync(oldMigrations, { recursive: true });
});

describe("migration 0002", () => {
  it("makes the oldest user the owner and changes no entry", async () => {
    await runMigrations(pool, oldMigrations);
    await pool.query(
      "insert into users (name, created_at) values ('Newer', '2026-12-20'), ('Oldest', '2026-12-16')",
    );
    await pool.query(
      `insert into entries (user_id, title, started_at, ended_at)
       select id, 'Work', '2026-12-16T02:00Z', '2026-12-16T03:00Z' from users`,
    );
    const before = await pool.query("select * from entries order by id");

    await runMigrations(pool, migrationsFolder);

    const users = await pool.query("select name, role, is_active from users order by created_at");
    expect(users.rows).toEqual([
      { name: "Oldest", role: "owner", is_active: true },
      { name: "Newer", role: "member", is_active: true },
    ]);
    const after = await pool.query("select * from entries order by id");
    expect(before.rows).toHaveLength(2);
    expect(after.rows).toEqual(before.rows);
  });
});
