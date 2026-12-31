import { describe, expect, it } from "vitest";

import { parseEnv } from "./env";

const DATABASE_URL = "postgres://jejak:jejak@localhost:5432/jejak";

const publicUrl = (value?: string) => parseEnv({ DATABASE_URL, PUBLIC_URL: value }).PUBLIC_URL;

describe("PUBLIC_URL", () => {
  it("is the local address by default", () => {
    expect(publicUrl()).toBe("http://localhost:3100");
  });

  it.each([
    ["https://jejak.example.com", "https://jejak.example.com"],
    ["https://jejak.example.com/", "https://jejak.example.com"],
    ["https://Jejak.example.com:443", "https://jejak.example.com"],
    ["http://127.0.0.1:4000", "http://127.0.0.1:4000"],
  ])("accepts %s", (value, expected) => {
    expect(publicUrl(value)).toBe(expected);
  });

  it.each([
    "http://jejak.example.com",
    "http://192.168.1.10:3100",
    "https://jejak.example.com/app",
    "ftp://jejak.example.com",
    "jejak.example.com",
    "",
  ])("rejects %j and names the variable", (value) => {
    expect(() => publicUrl(value)).toThrow(/PUBLIC_URL: must/);
  });
});
