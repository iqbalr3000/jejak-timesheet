import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildApp, call, resetWithDefaultUser, testDatabase } from "./helpers";

const { db, pool } = testDatabase();
const app = buildApp(db, pool);

beforeAll(() => resetWithDefaultUser(db, pool));
afterAll(() => pool.end());

describe("local-only access", () => {
  it("serves a request addressed to localhost", async () => {
    const res = await call(app, "GET", "/me");

    expect(res.status).toBe(200);
  });

  it("refuses a request whose Host is another name, as in DNS rebinding", async () => {
    const res = await call(app, "GET", "/me", undefined, { host: "evil.example:3100" });

    expect(res.status).toBe(404);
  });

  it("refuses a request sent from another site's page", async () => {
    const res = await call(app, "POST", "/timer/stop", {}, { origin: "https://evil.example" });

    expect(res.status).toBe(404);
  });

  it("accepts a request from the app's own local origin", async () => {
    const res = await call(app, "GET", "/me", undefined, { origin: "http://localhost:3100" });

    expect(res.status).toBe(200);
  });
});
