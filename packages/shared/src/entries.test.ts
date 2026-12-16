import { describe, expect, it } from "vitest";

import { createEntrySchema, dateRangeSchema, ticketInput } from "./entries";

const validEntry = {
  title: "Fix duplicate order on retry",
  startedAt: "2026-12-16T09:00:00+07:00",
  endedAt: "2026-12-16T10:00:00+07:00",
};

describe("ticketInput", () => {
  it("trims surrounding spaces", () => {
    expect(ticketInput.parse("  BSK-12 ")).toBe("BSK-12");
  });

  it("keeps the case as typed", () => {
    expect(ticketInput.parse("bsk-12")).toBe("bsk-12");
  });

  it("turns an empty string into no ticket", () => {
    expect(ticketInput.parse("")).toBeNull();
  });

  it("accepts null as no ticket", () => {
    expect(ticketInput.parse(null)).toBeNull();
  });

  it("rejects a ticket with a space inside", () => {
    expect(ticketInput.safeParse("bsk 12").success).toBe(false);
  });

  it("accepts exactly 50 characters", () => {
    expect(ticketInput.safeParse("A".repeat(50)).success).toBe(true);
  });

  it("rejects 51 characters", () => {
    expect(ticketInput.safeParse("A".repeat(51)).success).toBe(false);
  });
});

describe("createEntrySchema", () => {
  it("accepts a valid entry", () => {
    expect(createEntrySchema.safeParse(validEntry).success).toBe(true);
  });

  it("rejects an end equal to the start", () => {
    const result = createEntrySchema.safeParse({ ...validEntry, endedAt: validEntry.startedAt });

    expect(result.error?.issues[0]?.path).toEqual(["endedAt"]);
  });

  it("rejects a blank title", () => {
    expect(createEntrySchema.safeParse({ ...validEntry, title: "   " }).success).toBe(false);
  });

  it("rejects fields it doesn't know, such as userId", () => {
    expect(createEntrySchema.safeParse({ ...validEntry, userId: "other" }).success).toBe(false);
  });

  it("rejects a time without an offset", () => {
    expect(
      createEntrySchema.safeParse({ ...validEntry, startedAt: "2026-12-16T09:00:00" }).success,
    ).toBe(false);
  });
});

describe("dateRangeSchema", () => {
  it("accepts a leap year's 366 days", () => {
    expect(dateRangeSchema.safeParse({ from: "2024-01-01", to: "2024-12-31" }).success).toBe(true);
  });

  it("rejects 367 days", () => {
    expect(dateRangeSchema.safeParse({ from: "2026-01-01", to: "2027-01-02" }).success).toBe(false);
  });

  it("rejects to before from", () => {
    expect(dateRangeSchema.safeParse({ from: "2026-12-16", to: "2026-12-15" }).success).toBe(false);
  });

  it("rejects an impossible date", () => {
    expect(dateRangeSchema.safeParse({ from: "2026-02-30", to: "2026-03-01" }).success).toBe(false);
  });
});
