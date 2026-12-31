import { describe, expect, it } from "vitest";

import {
  addSubtasks,
  moveTask,
  startTask,
  statusChangeSchema,
  type TaskStatus,
} from "./task-status";

const parent = (status: TaskStatus) => ({ id: "parent", status });
const task = (status: TaskStatus) => ({ id: "task", status });
const subtask = (id: string, status: TaskStatus) => ({ id, status });

describe("statusChangeSchema", () => {
  const accepts = (finishedAt: string) =>
    statusChangeSchema.safeParse({
      id: "0190f5a0-0000-7000-8000-000000000000",
      from: "done",
      to: "todo",
      finishedAt,
    }).success;

  it("refuses a finish time the database can't hold", () => {
    expect(accepts("0000-01-01T00:00:00.000Z")).toBe(false);
  });

  it("takes an ordinary finish time", () => {
    expect(accepts("2026-11-01T10:00:00+07:00")).toBe(true);
  });
});

describe("moveTask", () => {
  it("changes nothing when the task already has the status", () => {
    const family = { task: task("in_review"), parent: parent("todo"), subtasks: [] };

    expect(moveTask(family, "in_review")).toEqual([]);
  });

  it("closes only the open subtasks along with their parent", () => {
    const subtasks = [subtask("a", "done"), subtask("b", "in_progress"), subtask("c", "todo")];

    expect(moveTask({ task: task("in_progress"), parent: null, subtasks }, "done")).toEqual([
      { id: "task", from: "in_progress", to: "done" },
      { id: "b", from: "in_progress", to: "done" },
      { id: "c", from: "todo", to: "done" },
    ]);
  });

  it("leaves subtasks alone when the parent moves anywhere but Done", () => {
    const subtasks = [subtask("a", "todo")];

    expect(moveTask({ task: task("todo"), parent: null, subtasks }, "in_review")).toEqual([
      { id: "task", from: "todo", to: "in_review" },
    ]);
  });

  it.each(["in_progress", "in_review"] as const)(
    "starts a To do parent when a subtask moves to %s",
    (to) => {
      const family = { task: task("todo"), parent: parent("todo"), subtasks: [] };

      expect(moveTask(family, to)).toContainEqual({
        id: "parent",
        from: "todo",
        to: "in_progress",
      });
    },
  );

  it.each(["todo", "in_progress", "in_review"] as const)(
    "reopens a Done parent when a subtask moves back to %s",
    (to) => {
      const family = { task: task("done"), parent: parent("done"), subtasks: [] };

      expect(moveTask(family, to)).toContainEqual({
        id: "parent",
        from: "done",
        to: "in_progress",
      });
    },
  );

  it.each(["todo", "in_progress", "in_review"] as const)(
    "never closes a parent that is %s when its last subtask is done",
    (status) => {
      const family = { task: task("in_progress"), parent: parent(status), subtasks: [] };

      expect(moveTask(family, "done")).toEqual([{ id: "task", from: "in_progress", to: "done" }]);
    },
  );
});

describe("startTask", () => {
  it("moves a To do task and its To do parent to In progress", () => {
    const family = { task: task("todo"), parent: parent("todo"), subtasks: [] };

    expect(startTask(family)).toEqual([
      { id: "task", from: "todo", to: "in_progress" },
      { id: "parent", from: "todo", to: "in_progress" },
    ]);
  });

  it.each(["in_progress", "in_review", "done"] as const)("leaves a task that is %s", (status) => {
    expect(startTask({ task: task(status), parent: null, subtasks: [] })).toEqual([]);
  });

  it("starts a To do parent even when the subtask was already in progress", () => {
    const family = { task: task("in_progress"), parent: parent("todo"), subtasks: [] };

    expect(startTask(family)).toEqual([{ id: "parent", from: "todo", to: "in_progress" }]);
  });
});

describe("addSubtasks", () => {
  it("reopens a parent that was Done", () => {
    expect(addSubtasks(parent("done"))).toEqual([
      { id: "parent", from: "done", to: "in_progress" },
    ]);
  });

  it("leaves a To do parent as it is", () => {
    expect(addSubtasks(parent("todo"))).toEqual([]);
  });
});
