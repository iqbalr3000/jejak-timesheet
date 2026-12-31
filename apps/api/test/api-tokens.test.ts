import { apiTokens, users } from "@jejak/db";
import { apiTokenSchema, createdApiTokenSchema, inviteLinkSchema } from "@jejak/shared/auth";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import {
  asMember,
  buildApp,
  call,
  createOtherUser,
  FIXED_NOW,
  readError,
  resetWithDefaultUser,
  signedOut,
  testDatabase,
} from "./helpers";

const { db, pool } = testDatabase();
const app = buildApp(db, pool);
let ownerId: string;
let memberId: string;

const bearer = (token: string) => ({ ...signedOut, authorization: `Bearer ${token}` });
const create = async (headers = {}) =>
  createdApiTokenSchema.parse(
    await (await call(app, "POST", "/tokens", { name: "log-time" }, headers)).json(),
  );
const list = async (headers = {}) =>
  z
    .array(apiTokenSchema.strict())
    .parse(await (await call(app, "GET", "/tokens", undefined, headers)).json());

afterAll(() => pool.end());
beforeEach(async () => {
  ownerId = await resetWithDefaultUser(db, pool);
  memberId = await createOtherUser(db);
});

describe("an API token", () => {
  it("acts as the person who created it", async () => {
    const { token } = await create(asMember);

    const res = await call(app, "GET", "/me", undefined, bearer(token));

    expect(await res.json()).toMatchObject({ id: memberId, role: "member" });
  });

  it("logs time without a browser session", async () => {
    const { token } = await create();

    const res = await call(app, "POST", "/timer/start", { title: "Fix retry" }, bearer(token));

    expect(res.status).toBe(201);
  });

  it("is stored only as a hash and never listed again", async () => {
    const { id, token } = await create();

    expect(JSON.stringify(await db.select().from(apiTokens))).not.toContain(token);
    expect(await list()).toMatchObject([{ id, name: "log-time", lastUsedAt: null }]);
  });

  it("shows when it was last used", async () => {
    const { token } = await create();

    await call(app, "GET", "/me", undefined, bearer(token));

    expect((await list())[0]?.lastUsedAt).toBe(FIXED_NOW.toISOString());
  });

  it("stops working when deleted", async () => {
    const { id, token } = await create();

    expect((await call(app, "DELETE", `/tokens/${id}`)).status).toBe(204);

    expect((await call(app, "GET", "/me", undefined, bearer(token))).status).toBe(401);
  });

  it("stops working when its owner is deactivated", async () => {
    const { token } = await create(asMember);

    await db.update(users).set({ isActive: false }).where(eq(users.id, memberId));

    expect((await call(app, "GET", "/me", undefined, bearer(token))).status).toBe(401);
  });

  it("works again when its owner is reactivated", async () => {
    const { token } = await create(asMember);
    await call(app, "PATCH", `/team/people/${memberId}`, { isActive: false });
    expect((await call(app, "GET", "/me", undefined, bearer(token))).status).toBe(401);

    await call(app, "PATCH", `/team/people/${memberId}`, { isActive: true });

    expect((await call(app, "GET", "/me", undefined, bearer(token))).status).toBe(200);
  });

  it("keeps working after its owner resets their password", async () => {
    const { token } = await create(asMember);
    const link = await call(app, "POST", `/team/people/${memberId}/reset-link`);
    const inviteToken = inviteLinkSchema
      .parse(await link.json())
      .url.split("/")
      .at(-1);
    const body = { password: "a-long-enough-password" };

    const reset = await call(app, "POST", `/invites/${inviteToken}/accept`, body, signedOut);

    expect(reset.status).toBe(200);
    expect((await call(app, "GET", "/me", undefined, bearer(token))).status).toBe(200);
  });

  it("is refused when made up, even next to a valid session", async () => {
    const res = await call(app, "GET", "/me", undefined, { authorization: "Bearer made-up" });

    expect(res.status).toBe(401);
  });

  it.each([
    ["POST", "/auth/logout", undefined],
    ["GET", "/tokens", undefined],
    ["POST", "/tokens", { name: "another" }],
    ["GET", "/team/invites", undefined],
    ["POST", "/team/invites", { email: "raka@jejak.test" }],
  ])("of the owner is refused on %s %s", async (method, path, body) => {
    const { token } = await create();

    const res = await call(app, method, path, body, bearer(token));

    expect(res.status).toBe(403);
    expect((await readError(res)).code).toBe("forbidden");
  });
});

describe("someone else's token", () => {
  it("is neither listed nor deletable, even by the owner", async () => {
    const { id } = await create(asMember);

    expect(await list()).toEqual([]);
    expect((await call(app, "DELETE", `/tokens/${id}`)).status).toBe(404);
    expect(await list(asMember)).toHaveLength(1);
  });
});

describe("POST /api/tokens", () => {
  it("refuses a blank name and fields such as userId", async () => {
    const blank = await call(app, "POST", "/tokens", { name: " " });
    const forged = await call(app, "POST", "/tokens", { name: "x", userId: ownerId });

    expect([blank.status, forged.status]).toEqual([400, 400]);
  });
});

describe("another Authorization scheme", () => {
  it("doesn't get in the way of the session, as behind a proxy with basic auth", async () => {
    const res = await call(app, "GET", "/me", undefined, { authorization: "Basic abc" });

    expect(res.status).toBe(200);
  });
});
