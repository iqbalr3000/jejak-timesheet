import { describe, expect, it } from "vitest";

import { dayOffLabel, markDayOffSchema } from "./days-off";

describe("markDayOffSchema", () => {
  it("defaults to an empty reason", () => {
    expect(markDayOffSchema.parse({})).toEqual({ reason: "" });
  });

  it("trims the reason", () => {
    expect(markDayOffSchema.parse({ reason: "  Christmas " })).toEqual({ reason: "Christmas" });
  });

  it("accepts a reason of 100 characters", () => {
    expect(markDayOffSchema.safeParse({ reason: "a".repeat(100) }).success).toBe(true);
  });

  it("rejects a reason of 101 characters", () => {
    expect(markDayOffSchema.safeParse({ reason: "a".repeat(101) }).success).toBe(false);
  });
});

describe("dayOffLabel", () => {
  it("shows the reason", () => {
    expect(dayOffLabel({ date: "2026-12-25", reason: "Christmas" })).toBe("Day off: Christmas");
  });

  it("falls back to a plain label without a reason", () => {
    expect(dayOffLabel({ date: "2026-12-25", reason: "" })).toBe("Day off");
  });
});
