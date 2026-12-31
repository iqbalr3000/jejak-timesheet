import { users } from "@jejak/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { hashPassword } from "../src/lib/credentials";
import {
  buildApp,
  call,
  FIXED_NOW,
  readError,
  resetWithDefaultUser,
  sessionCookie,
  signedOut,
  testDatabase,
} from "./helpers";

const { db, pool } = testDatabase();
const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL = "owner@jejak.test";
const PASSWORD = "a-long-enough-password";
const PUBLIC_URL = "https://jejak.example.com";

let passwordHash: string;
let userId: string;
let now: Date;
let app: ReturnType<typeof buildApp>;

const login = (body: unknown = { email: EMAIL, password: PASSWORD }, headers = {}) =>
  call(app, "POST", "/auth/login", body, { ...signedOut, ...headers });
const me = (headers: Record<string, string>) => call(app, "GET", "/me", undefined, headers);
const failLogin = (headers = {}) => login({ email: EMAIL, password: "wrong" }, headers);

async function failLoginTimes(times: number, headers = {}): Promise<void> {
  for (let attempt = 0; attempt < times; attempt += 1) {
    expect((await failLogin(headers)).status).toBe(401);
  }
}

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});
afterAll(() => pool.end());
beforeEach(async () => {
  now = FIXED_NOW;
  app = buildApp(db, pool, () => now);
  userId = await resetWithDefaultUser(db, pool);
  await db.update(users).set({ passwordHash }).where(eq(users.id, userId));
});

describe("without a session", () => {
  it.each([
    ["GET", "/me"],
    ["GET", "/entries?from=2026-12-01&to=2026-12-31"],
    ["GET", "/timer"],
    ["GET", "/days?from=2026-12-01&to=2026-12-31"],
    ["GET", "/days-off?from=2026-12-01&to=2026-12-31"],
    ["GET", "/titles"],
    ["GET", "/reports/entries.csv?from=2026-12-01&to=2026-12-31"],
    ["GET", "/people"],
    ["GET", "/tokens"],
    ["GET", "/team/invites"],
    ["POST", "/team/invites"],
    ["POST", "/auth/logout"],
  ])("answers %s %s with 401", async (method, path) => {
    const res = await call(app, method, path, undefined, signedOut);

    expect(res.status).toBe(401);
    expect((await readError(res)).code).toBe("unauthorized");
  });

  it("refuses a made-up session cookie", async () => {
    expect((await me({ cookie: "jejak_session=made-up" })).status).toBe(401);
  });
});

describe("POST /api/auth/login", () => {
  it("signs in, whatever the case of the email", async () => {
    const res = await login({ email: "Owner@Jejak.test", password: PASSWORD });

    expect(res.status).toBe(200);
    expect(await (await me(sessionCookie(res))).json()).toMatchObject({ id: userId });
  });

  it("keeps the cookie away from scripts and other sites", async () => {
    const [cookie] = (await login()).headers.getSetCookie();

    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).not.toMatch(/Secure/);
  });

  it("marks the cookie Secure on a public address", async () => {
    app = buildApp(db, pool, () => now, PUBLIC_URL);

    const [cookie] = (await login()).headers.getSetCookie();

    expect(cookie).toMatch(/Secure/);
  });

  it("never returns the password hash", async () => {
    expect(await (await login()).text()).not.toContain("argon2");
  });

  it("gives the same answer to a wrong password, an unknown email and an inactive account", async () => {
    const wrong = await failLogin();
    const unknown = await login({ email: "nobody@jejak.test", password: PASSWORD });
    await db.update(users).set({ isActive: false }).where(eq(users.id, userId));
    const inactive = await login();

    expect([wrong.status, unknown.status, inactive.status]).toEqual([401, 401, 401]);
    const body = await wrong.json();
    expect(await unknown.json()).toEqual(body);
    expect(await inactive.json()).toEqual(body);
  });
});

describe("login limit", () => {
  it("refuses the 11th attempt, even with the right password, for 15 minutes", async () => {
    await failLoginTimes(10);

    const limited = await login();
    expect(limited.status).toBe(429);
    expect((await readError(limited)).code).toBe("rate_limited");

    now = new Date(FIXED_NOW.getTime() + 15 * 60 * 1000);
    expect((await login()).status).toBe(200);
  });

  it("lets no more than 10 through when they arrive at once", async () => {
    const responses = await Promise.all(Array.from({ length: 15 }, () => failLogin()));

    expect(responses.filter((res) => res.status === 401)).toHaveLength(10);
  });

  it("starts over after a successful login", async () => {
    await failLoginTimes(9);
    await login();

    await failLoginTimes(10);
  });

  it("on a public address, doesn't lock the owner out when someone else fails", async () => {
    app = buildApp(db, pool, () => now, PUBLIC_URL);
    await failLoginTimes(10, { "x-forwarded-for": "203.0.113.9" });

    expect((await failLogin({ "x-forwarded-for": "203.0.113.9" })).status).toBe(429);
    expect((await login(undefined, { "x-forwarded-for": "198.51.100.7" })).status).toBe(200);
  });

  it("can't be dodged by forging the forwarded address", async () => {
    app = buildApp(db, pool, () => now, PUBLIC_URL);
    await failLoginTimes(10, { "x-forwarded-for": "203.0.113.9" });

    const res = await failLogin({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" });

    expect(res.status).toBe(429);
  });

  it("ignores the forwarded address while the app is local", async () => {
    await failLoginTimes(10, { "x-forwarded-for": "203.0.113.9" });

    expect((await failLogin({ "x-forwarded-for": "198.51.100.7" })).status).toBe(429);
  });
});

describe("session", () => {
  it("ends 30 days after the login when unused", async () => {
    const session = sessionCookie(await login());

    now = new Date(FIXED_NOW.getTime() + 30 * DAY_MS);

    expect((await me(session)).status).toBe(401);
  });

  it("is extended by use", async () => {
    const session = sessionCookie(await login());

    now = new Date(FIXED_NOW.getTime() + 29 * DAY_MS);
    expect((await me(session)).status).toBe(200);
    now = new Date(FIXED_NOW.getTime() + 58 * DAY_MS);

    expect((await me(session)).status).toBe(200);
  });

  it("stops working when the account is deactivated", async () => {
    const session = sessionCookie(await login());

    await db.update(users).set({ isActive: false }).where(eq(users.id, userId));

    expect((await me(session)).status).toBe(401);
  });
});

describe("POST /api/auth/logout", () => {
  it("ends this session and leaves the others", async () => {
    const here = sessionCookie(await login());
    const elsewhere = sessionCookie(await login());

    const res = await call(app, "POST", "/auth/logout", undefined, here);

    expect(res.status).toBe(204);
    expect((await me(here)).status).toBe(401);
    expect((await me(elsewhere)).status).toBe(200);
  });
});
