import { describe, expect, it } from "vitest";

import { parseTaskKey, taskRefInput } from "./task-ref";
import { createTaskSchema, entryTitleFor } from "./tasks";

describe("parseTaskKey", () => {
  it("reads the code and number, ignoring case", () => {
    expect(parseTaskKey("shop-12")).toEqual({ projectKey: "SHOP", number: 12 });
  });

  it.each(["SHOP", "SHOP-0", "SHOP-012", "S-1", "SHOPPING-1", "SHOP-12a", "SHOP-9999999999"])(
    "rejects %s",
    (value) => {
      expect(parseTaskKey(value)).toBeNull();
    },
  );
});

describe("taskRefInput", () => {
  it.each(["SHOP-12", "3f1c0a52-7c39-4a8e-9a53-0d3f0f6f9a11"])("accepts %s", (value) => {
    expect(taskRefInput.safeParse(value).success).toBe(true);
  });

  it("rejects anything else", () => {
    expect(taskRefInput.safeParse("login form").success).toBe(false);
  });
});

describe("entryTitleFor", () => {
  it("uses the task's own title when it has no parent", () => {
    expect(entryTitleFor("Login", null)).toBe("Login");
  });

  it("puts the parent's title before a subtask's", () => {
    expect(entryTitleFor("Form validation", "Login")).toBe("Login: Form validation");
  });

  it("keeps a title of exactly 200 characters whole", () => {
    expect(entryTitleFor("s".repeat(100), "p".repeat(98))).toBe(
      `${"p".repeat(98)}: ${"s".repeat(100)}`,
    );
  });

  it("cuts the parent's part when the whole is longer than 200 characters", () => {
    expect(entryTitleFor("s".repeat(100), "p".repeat(99))).toBe(
      `${"p".repeat(97)}…: ${"s".repeat(100)}`,
    );
  });

  it("drops the parent's part when the subtask fills the title", () => {
    expect(entryTitleFor("s".repeat(200), "Login")).toBe("s".repeat(200));
  });

  it("never cuts an emoji in half", () => {
    const title = entryTitleFor("s".repeat(190), "🚀".repeat(20));

    expect(title).toBe(`🚀🚀🚀…: ${"s".repeat(190)}`);
  });
});

describe("createTaskSchema labels", () => {
  const labelsOf = (labels: string[]) => createTaskSchema.safeParse({ title: "Login", labels });

  it("keeps the first spelling of a repeated label", () => {
    expect(labelsOf([" Bug ", "bug", "Design"]).data?.labels).toEqual(["Bug", "Design"]);
  });

  it("accepts 10 labels and rejects 11", () => {
    const labels = Array.from({ length: 11 }, (_, index) => `label ${index}`);

    expect(labelsOf(labels.slice(0, 10)).success).toBe(true);
    expect(labelsOf(labels).success).toBe(false);
  });

  it("accepts 30 characters and rejects 31", () => {
    expect(labelsOf(["x".repeat(30)]).success).toBe(true);
    expect(labelsOf(["x".repeat(31)]).success).toBe(false);
  });
});
