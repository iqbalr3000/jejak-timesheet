import { describe, expect, it } from "vitest";

import { initials } from "./format";

describe("initials", () => {
  it.each([
    ["Raka Pratama", "RP"],
    ["Dimas Aryasatya Wicaksono Hadiningrat", "DH"],
    ["iqbal", "I"],
    ["  ada   lovelace ", "AL"],
    ["raka@example.com", "R"],
    ["", ""],
  ])("of %j are %j", (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});
