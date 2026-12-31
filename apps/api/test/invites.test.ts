import { invites, users } from "@jejak/db";
import { inviteLinkSchema, pendingInviteSchema } from "@jejak/shared/auth";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { createOwnerResetLink } from "../src/services/invites";
import {
  asMember,
  buildApp,
  call,
  createOtherUser,
  FIXED_NOW,
  LOCAL_URL,
  readError,
  readIssuePaths,
  resetWithDefaultUser,
  sessionCookie,
  signedOut,
  testDatabase,
} from "./helpers";

const { db, pool } = testDatabase();
const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL = "raka@jejak.test";
const PASSWORD = "a-long-enough-password";

let now: Date;
let ownerId: string;
const app = buildApp(db, pool, () => now);

const invite = (email = EMAIL) => call(app, "POST", "/team/invites", { email });
const resetLink = (id: string) => call(app, "POST", `/team/people/${id}/reset-link`);
const preview = (token: string) => call(app, "GET", `/invites/${token}`, undefined, signedOut);
const accept = (token: string, body: unknown = { name: "Raka", password: PASSWORD }) =>
  call(app, "POST", `/invites/${token}/accept`, body, signedOut);
const login = (email: string, password = PASSWORD) =>
  call(app, "POST", "/auth/login", { email, password }, signedOut);
const listPending = async () =>
  z.array(pendingInviteSchema).parse(await (await call(app, "GET", "/team/invites")).json());

async function tokenFrom(res: Response): Promise<string> {
  const { url } = inviteLinkSchema.parse(await res.json());
  const prefix = `${LOCAL_URL}/invite/`;
  expect(url.startsWith(prefix)).toBe(true);

  return url.slice(prefix.length);
}

async function expectInvalid(res: Response): Promise<void> {
  expect(res.status).toBe(410);
  expect((await readError(res)).code).toBe("invite_invalid");
}

afterAll(() => pool.end());
beforeEach(async () => {
  now = FIXED_NOW;
  ownerId = await resetWithDefaultUser(db, pool);
});

describe("inviting someone", () => {
  it("lets them create a member account and signs them in", async () => {
    const token = await tokenFrom(await invite("Raka@Jejak.test"));
    expect(await (await preview(token)).json()).toEqual({
      kind: "invite",
      email: EMAIL,
      name: null,
    });

    const res = await accept(token);

    expect(res.status).toBe(200);
    const me = await call(app, "GET", "/me", undefined, sessionCookie(res));
    expect(await me.json()).toMatchObject({ email: EMAIL, name: "Raka", role: "member" });
    expect((await login(EMAIL)).status).toBe(200);
  });

  it("stores only a hash of the link", async () => {
    const token = await tokenFrom(await invite());

    expect(JSON.stringify(await db.select().from(invites))).not.toContain(token);
  });

  it("works once", async () => {
    const token = await tokenFrom(await invite());
    await accept(token);

    await expectInvalid(await accept(token));
    await expectInvalid(await preview(token));
  });

  it("creates one account when the link is used twice at once", async () => {
    const token = await tokenFrom(await invite());

    const responses = await Promise.all([accept(token), accept(token)]);

    expect(responses.map((res) => res.status).sort()).toEqual([200, 410]);
    expect(await db.$count(users)).toBe(2);
  });

  it("expires after 7 days", async () => {
    const token = await tokenFrom(await invite());

    now = new Date(FIXED_NOW.getTime() + 7 * DAY_MS - 1);
    expect((await preview(token)).status).toBe(200);
    now = new Date(FIXED_NOW.getTime() + 7 * DAY_MS);

    await expectInvalid(await preview(token));
    await expectInvalid(await accept(token));
  });

  it("needs a name, and keeps the link usable when it's missing", async () => {
    const token = await tokenFrom(await invite());

    const res = await accept(token, { password: PASSWORD });

    expect(res.status).toBe(400);
    expect(readIssuePaths((await readError(res)).details)).toEqual([["name"]]);
    expect((await accept(token)).status).toBe(200);
  });

  it("can't make the new account an owner", async () => {
    const token = await tokenFrom(await invite());

    const res = await accept(token, { name: "Raka", password: PASSWORD, role: "owner" });

    expect(res.status).toBe(400);
    expect(await db.$count(users)).toBe(1);
  });

  it("refuses an email that already has an account", async () => {
    const res = await invite("owner@jejak.test");

    expect(res.status).toBe(409);
    expect((await readError(res)).code).toBe("conflict");
  });

  it("replaces an earlier invite to the same email", async () => {
    const first = await tokenFrom(await invite());
    const second = await tokenFrom(await invite());

    await expectInvalid(await preview(first));
    expect((await preview(second)).status).toBe(200);
    expect(await listPending()).toHaveLength(1);
  });

  it("leaves one usable link when the same email is invited several times at once", async () => {
    const responses = await Promise.all(Array.from({ length: 5 }, () => invite()));
    const tokens = await Promise.all(responses.map(tokenFrom));

    const previews = await Promise.all(tokens.map(preview));

    expect(previews.filter((res) => res.status === 200)).toHaveLength(1);
    expect(await listPending()).toHaveLength(1);
  });

  it("refuses a made-up link", async () => {
    await expectInvalid(await preview("made-up"));
  });
});

describe("pending invites", () => {
  it("lists only invites that can still be used", async () => {
    await accept(await tokenFrom(await invite("used@jejak.test")));
    await invite("expired@jejak.test");
    await resetLink(ownerId);
    now = new Date(FIXED_NOW.getTime() + 7 * DAY_MS);
    await invite();

    expect((await listPending()).map(({ email }) => email)).toEqual([EMAIL]);
  });

  it("stop working when revoked", async () => {
    const token = await tokenFrom(await invite());
    const [pending] = await listPending();

    const res = await call(app, "DELETE", `/team/invites/${pending?.id}`);

    expect(res.status).toBe(204);
    await expectInvalid(await accept(token));
    expect((await call(app, "DELETE", `/team/invites/${pending?.id}`)).status).toBe(404);
  });
});

describe("resetting a password", () => {
  let memberId: string;

  beforeEach(async () => {
    memberId = await createOtherUser(db);
  });

  it("sets the new password and ends that person's sessions, not the owner's", async () => {
    const token = await tokenFrom(await resetLink(memberId));
    expect(await (await preview(token)).json()).toMatchObject({
      kind: "password_reset",
      email: "member@jejak.test",
    });

    const res = await accept(token, { password: PASSWORD });

    expect(res.status).toBe(200);
    expect((await call(app, "GET", "/me", undefined, sessionCookie(res))).status).toBe(200);
    expect((await call(app, "GET", "/me", undefined, asMember)).status).toBe(401);
    expect((await call(app, "GET", "/me")).status).toBe(200);
    expect((await login("member@jejak.test")).status).toBe(200);
  });

  it("cancels an earlier unused link", async () => {
    const first = await tokenFrom(await resetLink(memberId));
    const second = await tokenFrom(await resetLink(memberId));

    await expectInvalid(await accept(first, { password: PASSWORD }));
    expect((await accept(second, { password: PASSWORD })).status).toBe(200);
  });

  it("stops working when the account is deactivated, even after reactivation", async () => {
    const token = await tokenFrom(await resetLink(memberId));
    await call(app, "PATCH", `/team/people/${memberId}`, { isActive: false });
    await expectInvalid(await accept(token, { password: PASSWORD }));

    await call(app, "PATCH", `/team/people/${memberId}`, { isActive: true });

    await expectInvalid(await accept(token, { password: PASSWORD }));
  });

  it("can't set a password on an account that became inactive", async () => {
    const token = await tokenFrom(await resetLink(memberId));
    await db.update(users).set({ isActive: false }).where(eq(users.id, memberId));

    await expectInvalid(await accept(token, { password: PASSWORD }));
  });

  it("is refused for an inactive account and unknown for a made-up one", async () => {
    await call(app, "PATCH", `/team/people/${memberId}`, { isActive: false });

    expect((await resetLink(memberId)).status).toBe(409);
    expect((await resetLink("00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await resetLink("not-an-id")).status).toBe(404);
  });
});

describe("owner reset link from the command line", () => {
  it("lets the owner set a new password", async () => {
    const link = await createOwnerResetLink({ db, now: () => now, publicUrl: LOCAL_URL });
    const token = link.url.replace(`${LOCAL_URL}/invite/`, "");

    expect((await accept(token, { password: PASSWORD })).status).toBe(200);

    expect((await login("owner@jejak.test")).status).toBe(200);
  });

  it("explains that there is no account yet before setup", async () => {
    await db.update(users).set({ email: null, passwordHash: null }).where(eq(users.id, ownerId));

    await expect(
      createOwnerResetLink({ db, now: () => now, publicUrl: LOCAL_URL }),
    ).rejects.toThrow("There is no owner account yet");
  });
});
