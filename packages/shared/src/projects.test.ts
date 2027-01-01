import { describe, expect, it } from "vitest";

import { createProjectSchema, type Project, suggestProjectKey, withProjectNames } from "./projects";

describe("withProjectNames", () => {
  const project = (key: string, name: string): Project => ({
    id: key,
    key,
    name,
    client: null,
    archivedAt: null,
  });
  const projects = [project("WEB", "Website"), project("SITE", "Website"), project("APP", "App")];

  it.each([
    ["the plain name when it is the only one", "APP", "App"],
    ["the short code too when two projects share a name", "WEB", "Website (WEB)"],
    ["nothing without a project", null, null],
  ])("gives %s", (_what, projectId, expected) => {
    expect(withProjectNames([{ projectId }], projects)).toEqual([{ projectId, project: expected }]);
  });
});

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
