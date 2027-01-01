import { setupRequestSchema } from "@jejak/shared/auth";
import { describe, expect, it } from "vitest";

import { schemaErrors, validateNote } from "./validation";

describe("validateNote", () => {
  it("accepts 5,000 characters and refuses one more", () => {
    expect(validateNote("a".repeat(5000))).toBeUndefined();
    expect(validateNote("a".repeat(5001))).toBe("Use at most 5,000 characters.");
  });
});

const valid = { code: "abc", name: "Ada", email: "ada@jejak.test", password: "twelve-chars" };

describe("schemaErrors", () => {
  it("is empty for a valid form", () => {
    expect(schemaErrors(setupRequestSchema, valid)).toEqual({});
  });

  it("gives one message per wrong field", () => {
    expect(
      schemaErrors(setupRequestSchema, { ...valid, name: " ", email: "ada", password: "short" }),
    ).toEqual({
      name: "Enter a name",
      email: "Enter a valid email",
      password: "Use at least 12 characters",
    });
  });
});
