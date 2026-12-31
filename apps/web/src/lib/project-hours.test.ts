import { describe, expect, it } from "vitest";

import { personHours } from "./project-hours";

const JAKARTA = "Asia/Jakarta";
const NOW = new Date("2026-12-16T06:00:00Z");

function entry(startedAt: string, endedAt: string | null, work: { task?: string; title?: string }) {
  return {
    id: startedAt,
    userId: "nadya",
    title: work.title ?? "Login form",
    ticket: null,
    note: "",
    projectId: "shop",
    taskId: work.task ?? null,
    taskKey: work.task ? `SHOP-${work.task}` : null,
    startedAt,
    endedAt,
  };
}

const entries = [
  entry("2026-12-14T02:00:00.000Z", "2026-12-14T03:00:00.000Z", { task: "1" }),
  entry("2026-12-15T02:00:00.000Z", "2026-12-15T02:30:00.000Z", { task: "1", title: "Renamed" }),
  entry("2026-12-15T03:00:00.000Z", "2026-12-15T06:00:00.000Z", { title: "Weekly sync" }),
  entry("2026-12-16T05:00:00.000Z", null, { title: "Weekly sync" }),
  { ...entry("2026-12-16T01:00:00.000Z", "2026-12-16T05:00:00.000Z", {}), userId: "raka" },
];

describe("personHours", () => {
  const hours = personHours("nadya", entries, JAKARTA, NOW);

  it("groups by task, and by title without a task, most time first", () => {
    expect(hours.items.map(({ title, taskKey, minutes }) => [title, taskKey, minutes])).toEqual([
      ["Weekly sync", null, 240],
      ["Renamed", "SHOP-1", 90],
    ]);
  });

  it("counts the running timer up to now, and nobody else's time", () => {
    expect(hours.minutes).toBe(330);
  });

  it("counts days with time", () => {
    expect(hours.days).toBe(3);
  });

  it("lists sessions newest first, with the last day worked", () => {
    const login = hours.items.find(({ taskKey }) => taskKey === "SHOP-1");

    expect(login?.sessions.map(({ date }) => date)).toEqual(["2026-12-15", "2026-12-14"]);
    expect(login?.lastDate).toBe("2026-12-15");
  });

  it("uses the person's own timezone for the day", () => {
    const late = entry("2026-12-15T18:00:00.000Z", "2026-12-15T19:00:00.000Z", {});

    expect(personHours("nadya", [late], JAKARTA, NOW).items[0]?.lastDate).toBe("2026-12-16");
    expect(personHours("nadya", [late], "UTC", NOW).items[0]?.lastDate).toBe("2026-12-15");
  });

  it("is empty for someone without time", () => {
    expect(personHours("dimas", entries, JAKARTA, NOW)).toEqual({
      userId: "dimas",
      minutes: 0,
      days: 0,
      items: [],
    });
  });
});
