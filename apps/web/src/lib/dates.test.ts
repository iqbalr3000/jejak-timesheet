import { describe, expect, it } from "vitest";

import { addMonths, longDate, monthGrid, monthRange, presetRange, zonedToInstant } from "./dates";

describe("zonedToInstant", () => {
  it("converts Jakarta wall-clock time to UTC", () => {
    expect(zonedToInstant("2026-12-16", "09:00", "Asia/Jakarta").toISOString()).toBe(
      "2026-12-16T02:00:00.000Z",
    );
  });

  it("uses summer time in London in July", () => {
    expect(zonedToInstant("2026-07-01", "09:00", "Europe/London").toISOString()).toBe(
      "2026-07-01T08:00:00.000Z",
    );
  });

  it("uses winter time in New York in January", () => {
    expect(zonedToInstant("2026-01-15", "09:00", "America/New_York").toISOString()).toBe(
      "2026-01-15T14:00:00.000Z",
    );
  });
});

describe("presetRange", () => {
  const wednesday = "2026-12-16";

  it("starts this week on Monday and ends today", () => {
    expect(presetRange("week", wednesday)).toEqual({ from: "2026-12-14", to: "2026-12-16" });
  });

  it("starts this month on the 1st and ends today", () => {
    expect(presetRange("month", wednesday)).toEqual({ from: "2026-12-01", to: "2026-12-16" });
  });

  it("covers all of last month", () => {
    expect(presetRange("last", wednesday)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });

  it("covers last month across a year boundary", () => {
    expect(presetRange("last", "2027-01-05")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
});

describe("monthRange", () => {
  it("ends February on the 29th in a leap year", () => {
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});

describe("monthGrid", () => {
  it("pads December 2026 with one blank because the 1st is a Tuesday", () => {
    const grid = monthGrid("2026-12");

    expect(grid.slice(0, 2)).toEqual([null, "2026-12-01"]);
    expect(grid).toHaveLength(32);
  });
});

describe("addMonths", () => {
  it("wraps to the previous year", () => {
    expect(addMonths("2026-01", -1)).toBe("2025-12");
  });
});

describe("longDate", () => {
  it("formats as weekday, day month", () => {
    expect(longDate("2026-12-16")).toBe("Wednesday, 16 December");
  });
});
