import { setupRequestSchema } from "@jejak/shared/auth";
import { describe, expect, it } from "vitest";

import { schemaErrors } from "./validation";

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
