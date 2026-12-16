import { describe, expect, it } from "vitest";

import { settingsPatchSchema } from "./settings";

const accepts = (patch: unknown) => settingsPatchSchema.safeParse(patch).success;

describe("settingsPatchSchema", () => {
  it.each([29, 1441])("rejects a daily target of %i minutes", (minutes) => {
    expect(accepts({ dailyTargetMinutes: minutes })).toBe(false);
  });

  it.each([30, 1440])("accepts a daily target of %i minutes", (minutes) => {
    expect(accepts({ dailyTargetMinutes: minutes })).toBe(true);
  });

  it("rejects an unknown timezone", () => {
    expect(accepts({ timezone: "Mars/Olympus" })).toBe(false);
  });

  it("accepts an IANA timezone", () => {
    expect(accepts({ timezone: "Asia/Makassar" })).toBe(true);
  });

  it("rejects empty work days", () => {
    expect(accepts({ workDays: [] })).toBe(false);
  });

  it("rejects a work day outside 1–7", () => {
    expect(accepts({ workDays: [0, 1] })).toBe(false);
  });

  it("rejects a repeated work day", () => {
    expect(accepts({ workDays: [1, 1] })).toBe(false);
  });

  it("sorts work days", () => {
    expect(settingsPatchSchema.parse({ workDays: [5, 1, 3] }).workDays).toEqual([1, 3, 5]);
  });

  it("rejects an unknown theme", () => {
    expect(accepts({ theme: "blue" })).toBe(false);
  });

  it("rejects the id field", () => {
    expect(accepts({ id: "someone-else" })).toBe(false);
  });
});
