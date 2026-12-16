import { describe, expect, it } from "vitest";

import {
  daySpan,
  formatClockDuration,
  formatDuration,
  isDateString,
  isForgottenTimer,
  localDate,
  minutesByDay,
} from "./time";

const JAKARTA = "Asia/Jakarta";
const at = (iso: string) => new Date(iso);

describe("formatDuration", () => {
  it.each([
    [0, "0m"],
    [45, "45m"],
    [60, "1h"],
    [85, "1h 25m"],
    [600, "10h"],
  ])("formats %i minutes as %s", (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected);
  });
});

describe("formatClockDuration", () => {
  it.each([
    [45, "0:45"],
    [65, "1:05"],
    [600, "10:00"],
  ])("formats %i minutes as %s", (minutes, expected) => {
    expect(formatClockDuration(minutes)).toBe(expected);
  });
});

describe("localDate", () => {
  const halfPastMidnightInJakarta = at("2026-12-15T17:30:00Z");

  it("uses the next day in Jakarta after its midnight", () => {
    expect(localDate(halfPastMidnightInJakarta, JAKARTA)).toBe("2026-12-16");
  });

  it("uses the same instant's own day in another timezone", () => {
    expect(localDate(halfPastMidnightInJakarta, "Europe/London")).toBe("2026-12-15");
  });
});

describe("isDateString", () => {
  it.each([
    ["2026-12-16", true],
    ["2024-02-29", true],
    ["2026-02-29", false],
    ["2026-1-1", false],
    ["16-12-2026", false],
  ])("treats %s as valid: %s", (value, expected) => {
    expect(isDateString(value)).toBe(expected);
  });
});

describe("daySpan", () => {
  it("counts both ends of a non-leap year", () => {
    expect(daySpan("2026-01-01", "2026-12-31")).toBe(365);
  });

  it("counts a single day as one", () => {
    expect(daySpan("2026-12-16", "2026-12-16")).toBe(1);
  });
});

describe("isForgottenTimer", () => {
  const now = at("2026-12-16T06:00:00Z");

  it("is not forgotten at 3h59m on the same day", () => {
    expect(isForgottenTimer(at("2026-12-16T02:01:00Z"), now, JAKARTA)).toBe(false);
  });

  it("is forgotten at exactly 4h", () => {
    expect(isForgottenTimer(at("2026-12-16T02:00:00Z"), now, JAKARTA)).toBe(true);
  });

  it("is forgotten when it started before local midnight, however short", () => {
    const startedYesterday2350 = at("2026-12-15T16:50:00Z");
    const tenMinutesLater = at("2026-12-15T17:00:00Z");

    expect(isForgottenTimer(startedYesterday2350, tenMinutesLater, JAKARTA)).toBe(true);
  });
});

describe("minutesByDay", () => {
  it("counts an entry crossing midnight on the day it started", () => {
    const entry = { startedAt: at("2026-12-15T16:50:00Z"), endedAt: at("2026-12-15T17:20:00Z") };

    const totals = minutesByDay([entry], JAKARTA, at("2026-12-16T06:00:00Z"));

    expect(Object.fromEntries(totals)).toEqual({ "2026-12-15": 30 });
  });

  it("counts a running entry up to now", () => {
    const finished = { startedAt: at("2026-12-16T01:00:00Z"), endedAt: at("2026-12-16T01:15:00Z") };
    const running = { startedAt: at("2026-12-16T02:00:00Z"), endedAt: null };

    const totals = minutesByDay([finished, running], JAKARTA, at("2026-12-16T02:45:00Z"));

    expect(Object.fromEntries(totals)).toEqual({ "2026-12-16": 60 });
  });
});
