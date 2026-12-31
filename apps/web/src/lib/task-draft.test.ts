import { describe, expect, it } from "vitest";

import { emptyDraft, hasContent, pasteSubtasks, toNewTask } from "./task-draft";

const draft = emptyDraft("shop", "raka");
const row = (id: string, title: string) => ({ id, title, dueDate: null });
const titlesOf = (rows: { title: string }[]) => rows.map(({ title }) => title);

describe("hasContent", () => {
  it("ignores choices that have a default", () => {
    expect(hasContent({ ...draft, status: "in_review", priority: 3 })).toBe(false);
  });

  it("is false for text of only spaces", () => {
    expect(hasContent({ ...draft, title: "  " })).toBe(false);
  });

  it("counts a subtask without a task title", () => {
    expect(hasContent({ ...draft, subtasks: [row("1", "Form")] })).toBe(true);
  });
});

describe("pasteSubtasks", () => {
  it("replaces an empty row", () => {
    const rows = [row("1", "Form"), row("2", ""), row("3", "Texts")];

    expect(titlesOf(pasteSubtasks(rows, 1, ["A", "B"]))).toEqual(["Form", "A", "B", "Texts"]);
  });

  it("keeps a filled row and adds after it", () => {
    expect(titlesOf(pasteSubtasks([row("1", "Form")], 0, ["A", "B"]))).toEqual(["Form", "A", "B"]);
  });
});

describe("toNewTask", () => {
  it("leaves out empty rows and the assignee nobody chose", () => {
    const task = toNewTask({
      ...draft,
      title: "Login",
      subtasks: [row("1", "Form"), row("2", " "), { ...row("3", "Texts"), assigneeId: null }],
    });

    expect(task).not.toHaveProperty("projectId");
    expect(task.subtasks).toEqual([
      { title: "Form", assigneeId: undefined, dueDate: null },
      { title: "Texts", assigneeId: null, dueDate: null },
    ]);
  });
});
