import type pg from "pg";

export async function truncateAll(pool: pg.Pool): Promise<void> {
  await pool.query(
    "truncate client_limits, entries, projects, clients, users restart identity cascade",
  );
}

export function requireTestDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;

  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL is not set. Start the test database with `pnpm test:db:up` and set it (see .env.example).",
    );
  }

  return url;
}
