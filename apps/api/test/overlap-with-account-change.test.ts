import { entries, invites, sessions, type Transaction, users } from "@jejak/db";
import { inviteLinkSchema } from "@jejak/shared/auth";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { hashPassword } from "../src/lib/credentials";
import {
  asMember,
  buildApp,
  call,
  createOtherUser,
  resetWithDefaultUser,
  signedOut,
  testDatabase,
  waitForBlockedQueries,
} from "./helpers";

const { db, pool } = testDatabase();
const app = buildApp(db, pool);
const OLD_PASSWORD = "the-old-password";
let oldHash: string;
let newHash: string;
let memberId: string;

const login = () =>
  call(
    app,
    "POST",
    "/auth/login",
    { email: "member@jejak.test", password: OLD_PASSWORD },
    signedOut,
  );

async function requestDuring(
  change: (tx: Transaction) => Promise<unknown>,
  request: () => Promise<Response>,
  finish: (tx: Transaction) => Promise<unknown> = async () => undefined,
): Promise<Response> {
  let response: Promise<Response> | undefined;

  await db.transaction(async (tx) => {
    await change(tx);
    response = request();
    await waitForBlockedQueries(pool, 1);
    await finish(tx);
  });

  if (!response) {
    throw new Error("the request was not sent");
  }

  return response;
}

const updateMember = (values: Partial<typeof users.$inferInsert>) => (tx: Transaction) =>
  tx.update(users).set(values).where(eq(users.id, memberId));

beforeAll(async () => {
  [oldHash, newHash] = await Promise.all([
    hashPassword(OLD_PASSWORD),
    hashPassword("the-new-password"),
  ]);
});
afterAll(() => pool.end());
beforeEach(async () => {
  await resetWithDefaultUser(db, pool);
  memberId = await createOtherUser(db);
  await db.update(users).set({ passwordHash: oldHash }).where(eq(users.id, memberId));
  await db.delete(sessions).where(eq(sessions.userId, memberId));
});

describe("a login with the old password", () => {
  it("gets no session when the password is being reset", async () => {
    const res = await requestDuring(updateMember({ passwordHash: newHash }), login);

    expect(res.status).toBe(401);
    expect(await db.$count(sessions, eq(sessions.userId, memberId))).toBe(0);
  });

  it("gets no session when the account is being deactivated", async () => {
    const res = await requestDuring(updateMember({ isActive: false }), login);

    expect(res.status).toBe(401);
    expect(await db.$count(sessions, eq(sessions.userId, memberId))).toBe(0);
  });
});

describe("a timer start", () => {
  it("is refused when the account is being deactivated", async () => {
    await resetWithDefaultUser(db, pool);
    memberId = await createOtherUser(db);

    const res = await requestDuring(updateMember({ isActive: false }), () =>
      call(app, "POST", "/timer/start", { title: "Too late" }, asMember),
    );

    expect(res.status).toBe(401);
    expect(await db.$count(entries)).toBe(0);
  });
});

describe("accepting a reset link", () => {
  it("is refused, without a deadlock, when the account is being deactivated", async () => {
    const created = await call(app, "POST", `/team/people/${memberId}/reset-link`);
    const token = inviteLinkSchema
      .parse(await created.json())
      .url.split("/")
      .at(-1);

    const res = await requestDuring(
      updateMember({ isActive: false }),
      () =>
        call(app, "POST", `/invites/${token}/accept`, { password: "the-new-password" }, signedOut),
      (tx) => tx.delete(invites).where(eq(invites.userId, memberId)),
    );

    expect(res.status).toBe(410);
  });
});
