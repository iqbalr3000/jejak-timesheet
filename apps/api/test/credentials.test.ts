import { describe, expect, it } from "vitest";

import {
  generateToken,
  hashPassword,
  hashToken,
  isSameToken,
  verifyPassword,
} from "../src/lib/credentials";

const PASSWORD = "correct horse battery";

describe("password hash", () => {
  it("accepts the original password", async () => {
    expect(await verifyPassword(PASSWORD, await hashPassword(PASSWORD))).toBe(true);
  });

  it("rejects another password", async () => {
    expect(await verifyPassword("correct horse batterY", await hashPassword(PASSWORD))).toBe(false);
  });

  it("differs every time, so equal passwords can't be spotted", async () => {
    expect(await hashPassword(PASSWORD)).not.toBe(await hashPassword(PASSWORD));
  });

  it("is an argon2id string that carries its parameters", async () => {
    expect(await hashPassword(PASSWORD)).toMatch(
      /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
  });

  it.each(["", "plain-text", "$argon2id$v=19$m=19456,t=2,p=1$$", "$scrypt$whatever"])(
    "never matches the malformed stored value %j",
    async (stored) => {
      expect(await verifyPassword(PASSWORD, stored)).toBe(false);
    },
  );
});

describe("token", () => {
  it("is 32 random bytes, different every time", () => {
    const token = generateToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateToken()).not.toBe(token);
  });

  it("is hashed with sha256", () => {
    expect(hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("matches only itself, whatever the length", () => {
    expect(isSameToken("abc", "abc")).toBe(true);
    expect(isSameToken("abd", "abc")).toBe(false);
    expect(isSameToken("abcd", "abc")).toBe(false);
  });
});
