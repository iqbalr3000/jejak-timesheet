import type { Task, TaskWithSubtasks } from "@jejak/shared/tasks";
import { describe, expect, it } from "vitest";

import {
  byUrgency,
  changeTaskInList,
  dueDateChoices,
  filterTasks,
  groupByDueDate,
  labelChoices,
  titlesFromPaste,
  UNASSIGNED,
  withLabel,
} from "./tasks";

const TODAY = "2026-12-31";

function makeTask(id: string, values: Partial<Task> = {}): Task {
  return {
    id,
    key: `SHOP-${id}`,
    projectId: "shop",
    parent: null,
    title: `Task ${id}`,
    status: "todo",
    priority: 0,
    labels: [],
    assigneeId: null,
    dueDate: null,
    clientTicket: null,
    createdBy: "raka",
    createdAt: "2026-12-01T00:00:00.000Z",
    finishedAt: null,
    subtaskCount: 0,
    doneSubtaskCount: 0,
    trackedMinutes: 0,
    totalMinutes: 0,
    ...values,
  };
}

const makeParent = (
  id: string,
  values: Partial<Task> = {},
  subtasks: Task[] = [],
): TaskWithSubtasks => ({ ...makeTask(id, values), subtasks });

describe("groupByDueDate", () => {
  it.each([
    ["2026-12-30", "Overdue"],
    ["2026-12-31", "Today"],
    ["2027-01-01", "Next 7 days"],
    ["2027-01-07", "Next 7 days"],
    ["2027-01-08", "Later"],
    [null, "No date"],
  ])("puts %s under %s", (dueDate, name) => {
    const groups = groupByDueDate([makeTask("1", { dueDate })], TODAY);

    expect(groups.map((group) => group.name)).toEqual([name]);
  });

  it("orders the groups from overdue to no date and leaves out empty ones", () => {
    const tasks = [
      makeTask("1"),
      makeTask("2", { dueDate: "2027-02-01" }),
      makeTask("3", { dueDate: "2026-12-01" }),
    ];

    expect(groupByDueDate(tasks, TODAY).map((group) => group.name)).toEqual([
      "Overdue",
      "Later",
      "No date",
    ]);
  });
});

describe("byUrgency", () => {
  it("sorts by priority, then due date, then newest", () => {
    const tasks = [
      makeTask("old", { createdAt: "2026-12-01T00:00:00.000Z" }),
      makeTask("new", { createdAt: "2026-12-02T00:00:00.000Z" }),
      makeTask("due", { dueDate: "2027-01-05" }),
      makeTask("urgent", { priority: 4 }),
    ];

    expect(tasks.sort(byUrgency).map((task) => task.id)).toEqual(["urgent", "due", "new", "old"]);
  });
});

describe("filterTasks", () => {
  const login = makeParent("1", { assigneeId: "raka" }, [
    makeTask("2", { assigneeId: "nadya", labels: ["Bug"] }),
  ]);
  const search = makeParent("3", { priority: 4 });
  const idsFor = (filters: Parameters<typeof filterTasks>[1]) =>
    filterTasks([login, search], filters).map((task) => task.id);

  it("keeps everything without filters", () => {
    expect(idsFor({})).toEqual(["1", "3"]);
  });

  it("keeps a parent when only its subtask matches", () => {
    expect(idsFor({ assignee: "nadya" })).toEqual(["1"]);
  });

  it("finds unassigned tasks", () => {
    expect(idsFor({ assignee: UNASSIGNED })).toEqual(["3"]);
  });

  it("needs one task to match every filter, not a family together", () => {
    expect(idsFor({ assignee: "nadya", label: "Bug" })).toEqual(["1"]);
    expect(idsFor({ assignee: "raka", label: "Bug" })).toEqual([]);
  });

  it("filters by priority", () => {
    expect(idsFor({ priority: 4 })).toEqual(["3"]);
  });
});

describe("titlesFromPaste", () => {
  it("removes bullets, numbers and checkboxes", () => {
    const pasted =
      "- Login form\n* Validation\n• Texts\n1. Endpoint\n2) Session\n- [ ] Limits\n[x] Redirect";

    expect(titlesFromPaste(pasted)).toEqual([
      "Login form",
      "Validation",
      "Texts",
      "Endpoint",
      "Session",
      "Limits",
      "Redirect",
    ]);
  });

  it("skips empty lines and Windows line ends", () => {
    expect(titlesFromPaste("Login\r\n\r\n   \r\nLogout\r\n")).toEqual(["Login", "Logout"]);
  });

  it("keeps numbers and dashes that belong to the title", () => {
    expect(titlesFromPaste("2 items in the cart\n-5 degrees\n3.5 rating")).toEqual([
      "2 items in the cart",
      "-5 degrees",
      "3.5 rating",
    ]);
  });
});

describe("dueDateChoices", () => {
  const datesOn = (today: string) => dueDateChoices(today).map((choice) => choice.date);

  it("counts from a Thursday", () => {
    expect(datesOn("2026-12-31")).toEqual(["2026-12-31", "2027-01-01", "2027-01-04", "2027-01-08"]);
  });

  it("means the Monday a week later when today is Monday", () => {
    expect(datesOn("2027-01-04")).toEqual(["2027-01-04", "2027-01-05", "2027-01-11", "2027-01-15"]);
  });
});

describe("labels", () => {
  it("suggests the starter labels that aren't in use yet", () => {
    expect(labelChoices(["bug", "Payments"])).toEqual([
      "Backend",
      "bug",
      "Design",
      "Frontend",
      "Payments",
    ]);
  });

  it("reuses the spelling other tasks have", () => {
    expect(withLabel([], " payments ", ["Payments"])).toEqual(["Payments"]);
  });

  it("doesn't add a label twice", () => {
    expect(withLabel(["Bug"], "bug", ["Bug"])).toEqual(["Bug"]);
  });
});

describe("changeTaskInList", () => {
  it("changes a subtask and nothing else", () => {
    const before = [makeParent("1", {}, [makeTask("2"), makeTask("3")])];

    const [parent] = changeTaskInList(before, "3", { status: "done" });

    expect(parent?.status).toBe("todo");
    expect(parent?.subtasks.map((task) => task.status)).toEqual(["todo", "done"]);
  });
});
