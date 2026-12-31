import { describe, expect, it } from "vitest";

import { entriesThisWeek, weekOfEveryone } from "./team-week";

const JAKARTA = "Asia/Jakarta";
const NEW_YORK = "America/New_York";

function entry(userId: string, startedAt: string) {
  return {
    id: startedAt,
    userId,
    title: "Login",
    ticket: null,
    note: "",
    projectId: null,
    taskId: null,
    taskKey: null,
    startedAt,
    endedAt: null,
  };
}

describe("weekOfEveryone", () => {
  it("reaches a day further than the owner's own week", () => {
    expect(weekOfEveryone("2026-12-16")).toEqual({ from: "2026-12-14", to: "2026-12-17" });
  });

  it("covers the whole last week when it's still Sunday for someone", () => {
    expect(weekOfEveryone("2026-12-14")).toEqual({ from: "2026-12-07", to: "2026-12-15" });
  });
});

describe("entriesThisWeek", () => {
  const found = (startedAt: string[], timeZone: string, now: string) =>
    entriesThisWeek(
      startedAt.map((start) => entry("nadya", start)),
      { id: "nadya", timeZone },
      new Date(now),
    ).map((item) => item.startedAt);

  it("holds today's hours of someone who is a day ahead", () => {
    const thursdayMorning = "2026-12-16T21:00:00Z";

    expect(found([thursdayMorning], JAKARTA, "2026-12-16T22:00:00Z")).toEqual([thursdayMorning]);
  });

  it("starts on the person's own Monday", () => {
    const lateSunday = "2026-12-14T04:30:00Z";
    const monday = "2026-12-14T05:30:00Z";

    expect(found([lateSunday, monday], NEW_YORK, "2026-12-14T15:00:00Z")).toEqual([monday]);
  });

  it("leaves out other people", () => {
    const now = new Date("2026-12-16T06:00:00Z");
    const others = [entry("raka", "2026-12-16T02:00:00Z")];

    expect(entriesThisWeek(others, { id: "nadya", timeZone: JAKARTA }, now)).toEqual([]);
  });
});
