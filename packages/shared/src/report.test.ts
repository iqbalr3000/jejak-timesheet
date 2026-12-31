import { describe, expect, it } from "vitest";

import { buildReport, type ReportSourceEntry, reportToCsv } from "./report";

const JAKARTA = "Asia/Jakarta";

function entry(overrides: Partial<ReportSourceEntry> & { id: string }): ReportSourceEntry {
  return {
    title: "Task",
    ticket: null,
    note: "",
    project: null,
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

const holiday = { date: "2026-12-17", reason: "Christmas" };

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

  it("lists a day off without hours between worked days", () => {
    const later = entry({
      id: "e",
      startedAt: new Date("2026-12-18T02:00:00Z"),
      endedAt: new Date("2026-12-18T03:00:00Z"),
    });
    const report = buildReport([later, meeting], JAKARTA, [holiday]);

    expect(report.days.map((day) => [day.date, day.minutes, day.dayOff])).toEqual([
      ["2026-12-16", 45, null],
      ["2026-12-17", 0, holiday],
      ["2026-12-18", 60, null],
    ]);
  });

  it("keeps the entries and subtotal of a day off with hours", () => {
    const workedDayOff = { date: "2026-12-16", reason: "" };
    const [day] = buildReport([meeting, review], JAKARTA, [workedDayOff]).days;

    expect([day?.minutes, day?.rows.map((row) => row.id), day?.dayOff]).toEqual([
      165,
      ["b", "c"],
      workedDayOff,
    ]);
  });

  it("counts only days with hours as worked", () => {
    expect(buildReport([crossingMidnight, meeting], JAKARTA, [holiday]).workedDays).toBe(2);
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

  it("adds a Project column only when the entries belong to several projects", () => {
    const shop = { ...meeting, project: "Shop" };
    const none = { ...review, project: null };

    expect(csvOf(shop)[0]).toBe("Date,Start,End,Ticket,Task,Notes,Duration,Minutes");
    expect(reportToCsv(buildReport([shop, none], JAKARTA)).split("\r\n")).toEqual([
      "Date,Start,End,Ticket,Task,Notes,Duration,Minutes,Project",
      "2026-12-16,09:00,09:45,,Task,,0:45,45,Shop",
      "2026-12-16,10:00,12:00,BSK-2,Task,,2:00,120,",
      "",
    ]);
  });

  it("puts each person's hours on their own day and names them in a last column", () => {
    const sameHour = {
      startedAt: new Date("2026-12-16T01:00:00Z"),
      endedAt: new Date("2026-12-16T02:00:00Z"),
    };
    const nadya = entry({
      id: "a",
      ...sameHour,
      person: { name: "Nadya Putri", timeZone: JAKARTA },
    });
    const sam = entry({
      id: "b",
      ...sameHour,
      person: { name: "Lee, Sam", timeZone: "America/New_York" },
    });

    expect(reportToCsv(buildReport([nadya, sam], "UTC", [], true)).split("\r\n")).toEqual([
      "Date,Start,End,Ticket,Task,Notes,Duration,Minutes,Person",
      '2026-12-15,20:00,21:00,,Task,,1:00,60,"Lee, Sam"',
      "2026-12-16,08:00,09:00,,Task,,1:00,60,Nadya Putri",
      "",
    ]);
  });

  it("keeps the Person column when the team has no hours", () => {
    expect(reportToCsv(buildReport([], JAKARTA, [], true))).toBe(
      "Date,Start,End,Ticket,Task,Notes,Duration,Minutes,Person\r\n",
    );
  });

  it("writes no row for a day off", () => {
    expect(reportToCsv(buildReport([meeting], JAKARTA, [holiday]))).toBe(
      "Date,Start,End,Ticket,Task,Notes,Duration,Minutes\r\n2026-12-16,09:00,09:45,,Task,,0:45,45\r\n",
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
