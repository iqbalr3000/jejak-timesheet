import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildApp, call, FIXED_NOW, resetWithDefaultUser, testDatabase } from "./helpers";

const { db, pool } = testDatabase();
const localApp = buildApp(db, pool);
const publicApp = buildApp(db, pool, () => FIXED_NOW, "https://jejak.example.com");

beforeAll(() => resetWithDefaultUser(db, pool));
afterAll(() => pool.end());

describe("local address", () => {
  it("serves a request addressed to localhost", async () => {
    const res = await call(localApp, "GET", "/me");

    expect(res.status).toBe(200);
  });

  it.each(["evil.example:3100", "jejak.example.com", ""])(
    "refuses the Host %j, as in DNS rebinding",
    async (host) => {
      const res = await call(localApp, "GET", "/me", undefined, { host });

      expect(res.status).toBe(404);
    },
  );

  it.each(["https://evil.example", "null"])(
    "refuses a request sent from a page at %s",
    async (origin) => {
      const res = await call(localApp, "GET", "/me", undefined, { origin });

      expect(res.status).toBe(404);
    },
  );

  it.each(["http://localhost:3100", "http://localhost:5173"])(
    "accepts a request from the local origin %s",
    async (origin) => {
      const res = await call(localApp, "GET", "/me", undefined, { origin });

      expect(res.status).toBe(200);
    },
  );
});

describe("public address", () => {
  it.each(["jejak.example.com", "127.0.0.1:3100"])("serves the Host %s", async (host) => {
    const res = await call(publicApp, "GET", "/me", undefined, { host });

    expect(res.status).toBe(200);
  });

  it.each(["evil.example", "sub.jejak.example.com", "jejak.example.com:8443"])(
    "refuses the Host %s",
    async (host) => {
      const res = await call(publicApp, "GET", "/me", undefined, { host });

      expect(res.status).toBe(404);
    },
  );

  it("accepts a request from its own origin", async () => {
    const res = await call(publicApp, "GET", "/me", undefined, {
      host: "jejak.example.com",
      origin: "https://jejak.example.com",
    });

    expect(res.status).toBe(200);
  });

  it.each(["https://evil.example", "http://jejak.example.com", "http://localhost:3100"])(
    "refuses a request sent from a page at %s",
    async (origin) => {
      const res = await call(publicApp, "GET", "/me", undefined, {
        host: "jejak.example.com",
        origin,
      });

      expect(res.status).toBe(404);
    },
  );
});
