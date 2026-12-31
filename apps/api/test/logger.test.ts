import { users } from "@jejak/db";
import { afterAll, describe, expect, it } from "vitest";

import { createLogger } from "../src/logger";
import { testDatabase } from "./helpers";

const { db, pool } = testDatabase();
const SECRET_HASH = "$argon2id$secret-hash";
const EMAIL = "NotLowercase@jejak.test";

function logError(err: unknown): string {
  let output = "";
  const destination = {
    write: (line: string) => {
      output += line;
    },
  };
  createLogger({ level: "info", pretty: false }, destination).error({ err }, "failed");

  return output;
}

const failingInsert = () =>
  db
    .insert(users)
    .values({ email: EMAIL, passwordHash: SECRET_HASH })
    .then(
      () => undefined,
      (error: unknown) => error,
    );

afterAll(() => pool.end());

describe("a logged database error", () => {
  it("says what went wrong without the values of the query", async () => {
    const output = logError(await failingInsert());

    expect(output).toContain("users_email_lowercase");
    expect(output).toContain("23514");
    expect(output).not.toContain(SECRET_HASH);
    expect(output).not.toContain(EMAIL);
  });

  it("hides the values when another error wraps it", async () => {
    const output = logError(new Error("startup failed", { cause: await failingInsert() }));

    expect(output).toContain("users_email_lowercase");
    expect(output).not.toContain(SECRET_HASH);
  });

  it("keeps the stack, so the failing code can be found", async () => {
    expect(logError(await failingInsert())).toMatch(/"stack":"[^"]*at /);
  });
});

describe("any other logged error", () => {
  it("keeps its message and stack", () => {
    const output = logError(new Error("disk full"));

    expect(output).toContain("disk full");
    expect(output).toContain("logger.test.ts");
  });
});
