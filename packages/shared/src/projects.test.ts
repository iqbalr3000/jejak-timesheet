import { describe, expect, it } from "vitest";

import { createProjectSchema, suggestProjectKey } from "./projects";

describe("suggestProjectKey", () => {
  it.each([
    ["Shop rebuild", "SHOP"],
    ["Web", "WEB"],
    ["my-app 2", "MYAP"],
    ["2026 Launch", "LAUN"],
    ["R2 D2", "R2D2"],
    ["!!!", ""],
    ["", ""],
  ])("turns %j into %j", (name, key) => {
    expect(suggestProjectKey(name)).toBe(key);
  });
});

describe("createProjectSchema", () => {
  it("stores the short code in capitals", () => {
    expect(createProjectSchema.parse({ key: " shop ", name: "Shop" }).key).toBe("SHOP");
  });

  it.each(["S", "SHOPPE", "1SHOP", "SH-P", ""])("rejects the short code %j", (key) => {
    expect(createProjectSchema.safeParse({ key, name: "Shop" }).success).toBe(false);
  });

  it.each(["AB", "SHOP2"])("accepts the short code %j", (key) => {
    expect(createProjectSchema.safeParse({ key, name: "Shop" }).success).toBe(true);
  });

  it("rejects a blank name", () => {
    expect(createProjectSchema.safeParse({ key: "SHOP", name: "  " }).success).toBe(false);
  });
});
