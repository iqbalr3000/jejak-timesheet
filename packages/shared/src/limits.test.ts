import { describe, expect, it } from "vitest";

import { type ClientUsage, clientUsage, dayTotals, isOver, limitOn, mainClient } from "./limits";

const JAKARTA = "Asia/Jakarta";
const NOW = new Date("2026-12-16T06:00:00Z");
const limit = (clientId: string, validFrom: string, dailyMinutes: number | null) => ({
  clientId,
  validFrom,
  dailyMinutes,
});
const usage = (clientId: string | null, minutes: number, daily: number | null): ClientUsage => ({
  clientId,
  minutes,
  limit: daily,
  hasLimitSet: daily !== null,
});

describe("limitOn", () => {
  const history = [
    limit("acme", "2026-12-20", null),
    limit("acme", "1970-01-01", 240),
    limit("acme", "2026-12-10", 360),
    limit("north", "2026-12-01", 120),
  ];

  it.each([
    ["the day before a change", "2026-12-09", 240],
    ["the day of the change", "2026-12-10", 360],
    ["the last day before removal", "2026-12-19", 360],
    ["the day it is removed", "2026-12-20", null],
  ])("on %s", (_when, date, expected) => {
    expect(limitOn(history, "acme", date)).toBe(expected);
  });

  it("is nothing before the first limit or for another client", () => {
    expect(limitOn(history, "north", "2026-11-30")).toBeNull();
    expect(limitOn(history, "kopi", "2026-12-10")).toBeNull();
  });
});

describe("dayTotals", () => {
  const entry = (startedAt: string, endedAt: string | null, client: string | null) => ({
    startedAt: new Date(startedAt),
    endedAt: endedAt ? new Date(endedAt) : null,
    client,
  });

  it("splits each local day per client, adding up to the day's total", () => {
    const entries = [
      entry("2026-12-15T16:30:00Z", "2026-12-15T17:30:00Z", "acme"),
      entry("2026-12-16T01:00:00Z", "2026-12-16T02:00:00Z", "acme"),
      entry("2026-12-16T02:00:00Z", "2026-12-16T02:20:00Z", null),
      entry("2026-12-16T05:30:00Z", null, "acme"),
    ];

    expect(dayTotals(entries, JAKARTA, ({ client }) => client, NOW)).toEqual([
      { date: "2026-12-15", minutes: 60, clients: [{ clientId: "acme", minutes: 60 }] },
      {
        date: "2026-12-16",
        minutes: 110,
        clients: [
          { clientId: "acme", minutes: 90 },
          { clientId: null, minutes: 20 },
        ],
      },
    ]);
  });
});

describe("clientUsage", () => {
  const limits = [limit("acme", "1970-01-01", 240), limit("north", "1970-01-01", 120)];
  const tracked = [
    { clientId: "acme", minutes: 275 },
    { clientId: null, minutes: 600 },
    { clientId: "kopi", minutes: 600 },
  ];

  it("lists clients with time or a limit", () => {
    const result = clientUsage({ limits, tracked, date: "2026-12-16", isLimitedDay: true });

    expect(result).toEqual([
      usage("acme", 275, 240),
      usage(null, 600, null),
      usage("kopi", 600, null),
      usage("north", 0, 120),
    ]);
  });

  it("is over only for a client with a limit", () => {
    const result = clientUsage({ limits, tracked, date: "2026-12-16", isLimitedDay: true });

    expect(result.filter(isOver).map(({ clientId }) => clientId)).toEqual(["acme"]);
  });

  it("has no limits on a day off, but remembers that one is set", () => {
    const [acme] = clientUsage({ limits, tracked, date: "2026-12-16", isLimitedDay: false });

    expect(acme).toEqual({ clientId: "acme", minutes: 275, limit: null, hasLimitSet: true });
  });
});

describe("isOver", () => {
  it("starts one minute after the limit", () => {
    expect(isOver({ minutes: 240, limit: 240 })).toBe(false);
    expect(isOver({ minutes: 241, limit: 240 })).toBe(true);
  });
});

describe("mainClient", () => {
  const day = [usage("acme", 60, 240), usage("north", 90, 120), usage("idle", 0, 240)];

  it("is the client of the running timer", () => {
    expect(mainClient(day, "acme")?.clientId).toBe("acme");
  });

  it("is otherwise the one with the most time", () => {
    expect(mainClient(day, undefined)?.clientId).toBe("north");
  });

  it("is a client with a limit when nothing was tracked", () => {
    expect(mainClient([usage(null, 0, null), usage("idle", 0, 240)], undefined)?.clientId).toBe(
      "idle",
    );
  });

  it("can be the hours without a client while such a timer runs", () => {
    expect(mainClient([...day, usage(null, 1, null)], null)?.clientId).toBeNull();
  });
});
