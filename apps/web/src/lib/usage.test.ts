import { describe, expect, it } from "vitest";

import {
  choiceHolds,
  clientName,
  countOver,
  knownClientUsage,
  leftText,
  timeOfLimit,
} from "./usage";

const project = (id: string, client: { id: string; name: string } | null) => ({
  id,
  key: id.toUpperCase(),
  name: id,
  client,
  archivedAt: null,
});
const acme = { id: "acme", name: "Acme Studio" };
const projects = [project("shop", acme), project("own", null)];

describe("leftText", () => {
  it.each([
    [195, 240, true, "45m to go"],
    [240, 240, true, "Limit reached"],
    [275, 240, true, "+35m over"],
    [275, null, false, "No daily limit"],
    [275, null, true, "No limit (day off)"],
  ])("for %i of %s minutes", (minutes, limit, hasLimitSet, expected) => {
    expect(leftText({ minutes, limit, hasLimitSet })).toBe(expected);
  });
});

describe("timeOfLimit", () => {
  it("names the limit only when there is one", () => {
    expect(timeOfLimit({ minutes: 195, limit: 240 })).toBe("3h 15m / 4h");
    expect(timeOfLimit({ minutes: 195, limit: null })).toBe("3h 15m");
  });
});

describe("clientName", () => {
  it("names hours without a client", () => {
    expect(clientName(projects, "acme")).toBe("Acme Studio");
    expect(clientName(projects, null)).toBe("No client");
  });
});

describe("knownClientUsage", () => {
  it("leaves out limits of clients that no project uses any more", () => {
    const limit = { userId: "me", validFrom: "1970-01-01", dailyMinutes: 240 };
    const limits = ["acme", "gone"].map((clientId) => ({ ...limit, clientId }));
    const day = { tracked: [], date: "2026-12-16", isLimitedDay: true };

    const usage = knownClientUsage({ projects, limits, ...day });

    expect(usage.map(({ clientId }) => clientId)).toEqual(["acme"]);
  });
});

describe("choiceHolds", () => {
  const picked = { date: "2026-12-16", runningId: "first", clientId: "acme" };

  it.each([
    ["while the same timer runs", "2026-12-16", "first", true],
    ["after the timer stops", "2026-12-16", undefined, true],
    ["when another timer starts", "2026-12-16", "second", false],
    ["on another day", "2026-12-17", undefined, false],
  ])("%s", (_when, date, runningId, expected) => {
    expect(choiceHolds(picked, date, runningId)).toBe(expected);
  });

  it("ends when a timer starts after picking without one", () => {
    expect(choiceHolds({ ...picked, runningId: undefined }, picked.date, "first")).toBe(false);
  });
});

describe("countOver", () => {
  const usage = [
    { clientId: "acme", minutes: 241, limit: 240, hasLimitSet: true },
    { clientId: "north", minutes: 121, limit: 120, hasLimitSet: true },
    { clientId: null, minutes: 900, limit: null, hasLimitSet: false },
  ];

  it("counts clients over their limit, without the one already shown", () => {
    expect(countOver(usage)).toBe(2);
    expect(countOver(usage, "acme")).toBe(1);
  });
});
