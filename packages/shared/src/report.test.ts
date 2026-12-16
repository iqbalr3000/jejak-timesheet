import { describe, expect, it } from "vitest";

import { buildReport, type ReportSourceEntry, reportToCsv } from "./report";

const JAKARTA = "Asia/Jakarta";

function entry(overrides: Partial<ReportSourceEntry> & { id: string }): ReportSourceEntry {
  return {
    title: "Task",
    ticket: null,
    note: "",
    startedAt: new Date("2026-12-16T02:00:00Z"),
    endedAt: new Date("2026-12-16T03:00:00Z"),
    ...overrides,
  };
}

const crossingMidnight = entry({
  id: "a",
  ticket: "BSK-1",
  startedAt: new Date("2026-12-15T16:50:00Z"),
  endedAt: new Date("2026-12-15T17:20:00Z"),
});
const meeting = entry({
  id: "b",
  startedAt: new Date("2026-12-16T02:00:00Z"),
  endedAt: new Date("2026-12-16T02:45:00Z"),
});
const review = entry({
  id: "c",
  ticket: "BSK-2",
  startedAt: new Date("2026-12-16T03:00:00Z"),
  endedAt: new Date("2026-12-16T05:00:00Z"),
});
const running = entry({
  id: "d",
  ticket: "BSK-9",
  startedAt: new Date("2026-12-16T05:00:00Z"),
  endedAt: null,
});

describe("buildReport", () => {
  it("groups entries by the local day they start, with subtotals", () => {
    const report = buildReport([review, crossingMidnight, meeting], JAKARTA);

    expect(
      report.days.map((day) => [day.date, day.minutes, day.rows.map((row) => row.id)]),
    ).toEqual([
      ["2026-12-15", 30, ["a"]],
      ["2026-12-16", 165, ["b", "c"]],
    ]);
  });

  it("shows local start and end times", () => {
    const [row] = buildReport([crossingMidnight], JAKARTA).days[0]?.rows ?? [];

    expect([row?.start, row?.end]).toEqual(["23:50", "00:20"]);
  });

  it("sorts tickets by hours with entries without a ticket last", () => {
    const report = buildReport([crossingMidnight, meeting, review], JAKARTA);

    expect(report.tickets).toEqual([
      { ticket: "BSK-2", minutes: 120 },
      { ticket: "BSK-1", minutes: 30 },
      { ticket: null, minutes: 45 },
    ]);
  });

  it("leaves out a running entry", () => {
    const report = buildReport([meeting, running], JAKARTA);

    expect(report.days.flatMap((day) => day.rows.map((row) => row.id))).toEqual(["b"]);
  });

  it("totals all finished entries", () => {
    expect(buildReport([crossingMidnight, meeting, review, running], JAKARTA).totalMinutes).toBe(
      195,
    );
  });
});

describe("reportToCsv", () => {
  const csvOf = (source: ReportSourceEntry) =>
    reportToCsv(buildReport([source], JAKARTA)).split("\r\n");

  it("starts with the header row", () => {
    expect(csvOf(meeting)[0]).toBe("Date,Start,End,Ticket,Task,Notes,Duration,Minutes");
  });

  it("writes one row per entry with h:mm duration and integer minutes", () => {
    expect(csvOf({ ...meeting, title: "Standup", ticket: "BSK-3" })[1]).toBe(
      "2026-12-16,09:00,09:45,BSK-3,Standup,,0:45,45",
    );
  });

  it("quotes notes with commas, quotes and line breaks", () => {
    const row = reportToCsv(
      buildReport([{ ...meeting, note: 'Fixed a, b "x"\nthen c' }], JAKARTA),
    ).split("\r\n")[1];

    expect(row).toBe('2026-12-16,09:00,09:45,,Task,"Fixed a, b ""x""\nthen c",0:45,45');
  });

  it("guards text that a spreadsheet would run as a formula", () => {
    expect(csvOf({ ...meeting, title: "=SUM(1)" })[1]).toContain(",'=SUM(1),");
  });
});
