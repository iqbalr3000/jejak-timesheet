import type { Project } from "@jejak/shared/projects";
import { describe, expect, it } from "vitest";

import {
  groupByClient,
  knownFilter,
  openProjectId,
  reportSubject,
  startingProjectId,
} from "./projects";

const acme = { id: "acme", name: "Acme" };
const globex = { id: "globex", name: "Globex" };

const project = (id: string, overrides: Partial<Project> = {}): Project => ({
  id,
  key: id.toUpperCase(),
  name: `Project ${id}`,
  client: null,
  archivedAt: null,
  ...overrides,
});

const own = project("own");
const erp = project("erp", { client: globex });
const shop = project("shop", { client: acme });
const old = project("old", { client: acme, archivedAt: "2026-12-01T00:00:00.000Z" });
const all = [own, erp, shop, old];

describe("openProjectId", () => {
  it.each([
    ["an open project", "shop", "shop"],
    ["an archived project", "old", null],
    ["an unknown project", "gone", null],
    ["no project", null, null],
  ])("for %s", (_name, id, expected) => {
    expect(openProjectId(all, id)).toBe(expected);
  });
});

describe("startingProjectId", () => {
  it.each([
    ["the only open project, next to archived ones", [shop, old], null, "shop"],
    ["the only open project, whatever was used last", [shop, old], "old", "shop"],
    ["the last one used when there are several", all, "erp", "erp"],
    ["nothing when there are several and none was used", all, null, null],
    ["nothing without an open project", [old], "old", null],
  ])("is %s", (_what, projects, lastUsed, expected) => {
    expect(startingProjectId(projects, lastUsed)).toBe(expected);
  });
});

describe("groupByClient", () => {
  it("sorts clients by name and puts projects without one last", () => {
    expect(groupByClient(all)).toEqual([
      { client: acme, projects: [shop, old] },
      { client: globex, projects: [erp] },
      { client: null, projects: [own] },
    ]);
  });
});

describe("knownFilter", () => {
  it.each([
    ["a project", { project: "shop" }, { project: "shop" }],
    ["no project", { project: "none" }, { project: "none" }],
    ["a client", { client: "acme" }, { client: "acme" }],
    ["everything when nothing is asked", {}, {}],
    ["nothing for a project that is gone", { project: "gone" }, null],
    ["nothing for a client that is gone", { client: "gone" }, null],
    ["nothing for a client left empty", { client: "" }, null],
    ["nothing for a project left empty", { project: "" }, null],
  ])("covers %s", (_name, filter, expected) => {
    expect(knownFilter(all, filter)).toEqual(expected);
  });
});

describe("reportSubject", () => {
  it.each([
    ["a project with a client", { project: "shop" }, ["Project shop", "for Acme"]],
    ["a project without a client", { project: "own" }, ["Project own"]],
    ["a client", { client: "acme" }, ["for Acme"]],
    ["hours without a project", { project: "none" }, []],
    ["everything", {}, []],
  ])("names %s", (_name, filter, expected) => {
    expect(reportSubject(all, filter)).toEqual(expected);
  });

  it("tells two projects with one name apart", () => {
    const twins = [project("web", { name: "Website" }), project("site", { name: "Website" })];

    expect(reportSubject(twins, { project: "site" })).toEqual(["Website (SITE)"]);
  });
});
