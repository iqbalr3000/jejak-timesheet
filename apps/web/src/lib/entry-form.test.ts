import { describe, expect, it } from "vitest";

import { type EntryFormState, editChanges, nextFreeTimes, valuesBefore } from "./entry-form";

const JAKARTA = "Asia/Jakarta";

const loaded: EntryFormState = {
  title: "Fix retry",
  ticket: "BSK-412",
  note: "",
  projectId: null,
  date: "2026-12-16",
  start: "13:40",
  end: "14:10",
};

describe("valuesBefore", () => {
  const entry = {
    id: "entry",
    userId: "me",
    title: "Fix retry",
    ticket: null,
    note: "Old note",
    projectId: "shop",
    taskId: "login",
    taskKey: "SHOP-1",
    startedAt: "2026-12-16T06:40:00.000Z",
    endedAt: "2026-12-16T07:10:00.000Z",
  };
  const texts = { title: "Fix retry", ticket: "", note: "Old note" };

  it("gives back only the texts when nothing else changed", () => {
    expect(valuesBefore(entry, { title: "New", ticket: "A-1", note: "" })).toEqual(texts);
  });

  it("gives back only the time that changed", () => {
    const changes = { endedAt: "2026-12-16T08:00:00.000Z" };

    expect(valuesBefore(entry, changes)).toEqual({ ...texts, endedAt: entry.endedAt });
  });

  it("gives back the project along with an unlinked task", () => {
    expect(valuesBefore(entry, { taskId: null })).toEqual({
      ...texts,
      taskId: "login",
      projectId: "shop",
    });
  });

  it("gives back an entry that had no project", () => {
    const loose = { ...entry, projectId: null, taskId: null, taskKey: null };

    expect(valuesBefore(loose, { projectId: "shop" })).toEqual({ ...texts, projectId: null });
  });
});

describe("nextFreeTimes", () => {
  const TODAY = "2026-12-16";
  const NOW = new Date("2026-12-16T15:00:00+07:00");

  const entry = (startedAt: string, endedAt: string | null) => ({
    id: startedAt,
    userId: "me",
    title: "Work",
    ticket: null,
    note: "",
    projectId: null,
    taskId: null,
    taskKey: null,
    startedAt: new Date(startedAt).toISOString(),
    endedAt: endedAt && new Date(endedAt).toISOString(),
  });
  const morning = entry("2026-12-16T08:00:00+07:00", "2026-12-16T11:30:00+07:00");

  it("starts at the last end and stops now", () => {
    const early = entry("2026-12-16T06:00:00+07:00", "2026-12-16T07:00:00+07:00");

    expect(nextFreeTimes([morning, early], TODAY, JAKARTA, NOW)).toEqual({
      start: "11:30",
      end: "15:00",
    });
  });

  it("stops where the running timer started", () => {
    const running = entry("2026-12-16T13:15:00+07:00", null);

    expect(nextFreeTimes([morning, running], TODAY, JAKARTA, NOW).end).toBe("13:15");
  });

  it("leaves the end open when there is no gap", () => {
    const running = entry("2026-12-16T11:30:00+07:00", null);

    expect(nextFreeTimes([morning, running], TODAY, JAKARTA, NOW)).toEqual({
      start: "11:30",
      end: "",
    });
  });

  it("offers the last hour on a day without entries", () => {
    expect(nextFreeTimes([], TODAY, JAKARTA, NOW)).toEqual({ start: "14:00", end: "15:00" });
  });

  it("offers the hour before the running timer when nothing came before it", () => {
    const running = entry("2026-12-16T13:15:00+07:00", null);

    expect(nextFreeTimes([running], TODAY, JAKARTA, NOW)).toEqual({ start: "12:15", end: "13:15" });
  });

  it("doesn't start before midnight", () => {
    const justAfterMidnight = new Date("2026-12-16T00:20:00+07:00");

    expect(nextFreeTimes([], TODAY, JAKARTA, justAfterMidnight)).toEqual({
      start: "00:00",
      end: "00:20",
    });
  });

  it("offers an hour from 9 on an empty earlier day", () => {
    expect(nextFreeTimes([], "2026-12-14", JAKARTA, NOW)).toEqual({ start: "09:00", end: "10:00" });
  });

  it("offers nothing when the day's last entry ends after midnight", () => {
    const late = entry("2026-12-14T23:00:00+07:00", "2026-12-15T00:30:00+07:00");

    expect(nextFreeTimes([late], "2026-12-14", JAKARTA, NOW)).toEqual({ start: "", end: "" });
  });
});

describe("editChanges", () => {
  it("leaves the stored times alone when only the text changes", () => {
    const changes = editChanges(loaded, { ...loaded, note: "Added tests" }, JAKARTA);

    expect(changes).toEqual({ title: "Fix retry", ticket: "BSK-412", note: "Added tests" });
  });

  it("sends the project only when it changes, also when it is removed", () => {
    const inShop = { ...loaded, projectId: "shop" };

    expect(editChanges(loaded, inShop, JAKARTA).projectId).toBe("shop");
    expect(editChanges(inShop, loaded, JAKARTA).projectId).toBeNull();
    expect(editChanges(inShop, inShop, JAKARTA)).not.toHaveProperty("projectId");
  });

  describe("with a task", () => {
    const login = { id: "login", key: "SHOP-1", projectId: "shop" };
    const linked = { ...loaded, task: login, projectId: "shop" };

    it("sends the task and leaves its project to the server", () => {
      const changes = editChanges(loaded, linked, JAKARTA);

      expect(changes.taskId).toBe("login");
      expect(changes).not.toHaveProperty("projectId");
    });

    it("sends nothing about a task that stays", () => {
      const changes = editChanges(linked, { ...linked, note: "Tests" }, JAKARTA);

      expect(changes).not.toHaveProperty("taskId");
      expect(changes).not.toHaveProperty("projectId");
    });

    it("removes the task and keeps its project unless that changes too", () => {
      const unlinked = { ...linked, task: null };

      expect(editChanges(linked, unlinked, JAKARTA).taskId).toBeNull();
      expect(editChanges(linked, unlinked, JAKARTA)).not.toHaveProperty("projectId");
      expect(editChanges(linked, { ...unlinked, projectId: null }, JAKARTA)).toMatchObject({
        taskId: null,
        projectId: null,
      });
    });
  });

  it("sends only the end when only the end changes", () => {
    const changes = editChanges(loaded, { ...loaded, end: "14:30" }, JAKARTA);

    expect(changes.startedAt).toBeUndefined();
    expect(changes.endedAt).toBe("2026-12-16T07:30:00.000Z");
  });

  it("sends only the start when only the start changes", () => {
    const changes = editChanges(loaded, { ...loaded, start: "13:45" }, JAKARTA);

    expect(changes.startedAt).toBe("2026-12-16T06:45:00.000Z");
    expect(changes.endedAt).toBeUndefined();
  });

  it("sends both times when the date changes", () => {
    const changes = editChanges(loaded, { ...loaded, date: "2026-12-15" }, JAKARTA);

    expect([changes.startedAt, changes.endedAt]).toEqual([
      "2026-12-15T06:40:00.000Z",
      "2026-12-15T07:10:00.000Z",
    ]);
  });

  it("puts an end earlier than the start on the next day", () => {
    const changes = editChanges(loaded, { ...loaded, start: "23:50", end: "00:20" }, JAKARTA);

    expect(changes.endedAt).toBe("2026-12-16T17:20:00.000Z");
  });
});
