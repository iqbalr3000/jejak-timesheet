import type { Entry } from "@jejak/shared/entries";
import { buildReport, type Report } from "@jejak/shared/report";
import type { Settings } from "@jejak/shared/settings";
import { formatDuration, isDateString } from "@jejak/shared/time";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";

import {
  type DateRange,
  dayLabel,
  presetRange,
  type RangePreset,
  shortDate,
  todayIn,
} from "@/lib/dates";
import { useEntries, useSettings } from "@/lib/queries";

const presets: { value: RangePreset; label: string }[] = [
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "last", label: "Last month" },
  { value: "custom", label: "Custom" },
];

const dateParam = z.string().refine(isDateString).optional().catch(undefined);

const searchSchema = z.object({
  preset: z.enum(["week", "month", "last", "custom"]).optional().catch(undefined),
  from: dateParam,
  to: dateParam,
});

export const Route = createFileRoute("/report")({
  validateSearch: searchSchema,
  component: ReportPage,
});

function ReportPage() {
  const settings = useSettings().data;

  if (!settings) {
    return <p className="text-muted">Loading…</p>;
  }

  return <ReportView settings={settings} />;
}

function toSource(entry: Entry) {
  return {
    ...entry,
    startedAt: new Date(entry.startedAt),
    endedAt: entry.endedAt ? new Date(entry.endedAt) : null,
  };
}

function ReportView({ settings }: { settings: Settings }) {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/report" });
  const [printPreview, setPrintPreview] = useState(false);
  const today = todayIn(settings.timezone);
  const preset = search.preset ?? "month";
  const range: DateRange =
    preset === "custom"
      ? { from: search.from ?? today, to: search.to ?? today }
      : presetRange(preset, today);
  const entries = useEntries(range);
  const report = buildReport((entries.data ?? []).map(toSource), settings.timezone);
  const isEmpty = report.days.length === 0;
  const csvHref = `/api/reports/entries.csv?from=${range.from}&to=${range.to}`;

  const pickPreset = (value: RangePreset) =>
    navigate({ search: value === "custom" ? { preset: value, ...range } : { preset: value } });
  const setCustom = (patch: Partial<DateRange>) =>
    navigate({ search: { preset: "custom", ...range, ...patch } });

  return (
    <>
      <div className="print:hidden">
        <h1 className="mb-5 text-3xl sm:text-4xl">Report</h1>
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">Range</legend>
          {presets.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={preset === item.value}
              onClick={() => pickPreset(item.value)}
              className="seg-option"
            >
              {item.label}
            </button>
          ))}
        </fieldset>
        {preset === "custom" && (
          <div className="mt-4 flex flex-wrap gap-4">
            <div className="w-44">
              <label htmlFor="report-from" className="label">
                From
              </label>
              <input
                id="report-from"
                type="date"
                className="field"
                value={range.from}
                onChange={(event) => event.target.value && setCustom({ from: event.target.value })}
              />
            </div>
            <div className="w-44">
              <label htmlFor="report-to" className="label">
                To
              </label>
              <input
                id="report-to"
                type="date"
                className="field"
                value={range.to}
                onChange={(event) => event.target.value && setCustom({ to: event.target.value })}
              />
            </div>
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          {isEmpty ? (
            <button type="button" className="btn" disabled>
              Download CSV
            </button>
          ) : (
            <a className="btn" href={csvHref} download>
              Download CSV
            </a>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={isEmpty}
            onClick={() => window.print()}
          >
            Download PDF
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            aria-pressed={printPreview}
            onClick={() => setPrintPreview((current) => !current)}
          >
            {printPreview ? "Back to screen view" : "Print preview"}
          </button>
        </div>
      </div>

      {entries.isPending && <p className="mt-5 text-muted">Loading entries…</p>}
      {entries.isError && (
        <p role="alert" className="mt-5 text-danger">
          Couldn't load the report: {entries.error.message}
        </p>
      )}
      {entries.isSuccess && isEmpty && (
        <div className="mt-6 rounded-card border border-dashed border-line px-6 py-10 text-center text-muted">
          <p className="font-semibold text-ink">No time tracked in this range</p>
          <p>Pick another range, or track time on the Today page.</p>
        </div>
      )}
      {!isEmpty && (
        <ReportPaper
          report={report}
          range={range}
          settings={settings}
          printPreview={printPreview}
        />
      )}
    </>
  );
}

function ReportPaper({
  report,
  range,
  settings,
  printPreview,
}: {
  report: Report;
  range: DateRange;
  settings: Settings;
  printPreview: boolean;
}) {
  const paper = printPreview ? "mx-auto max-w-198.5 shadow-xl paper-light" : "";
  const byline = [settings.name, settings.client && `for ${settings.client}`]
    .filter(Boolean)
    .join(" · ");

  return (
    <article
      className={`mt-6 rounded-card border border-line bg-bg p-6 text-ink sm:p-8 print:m-0 print:max-w-none print:border-0 print:p-0 print:shadow-none ${paper}`}
    >
      <header className="mb-6 flex flex-wrap justify-between gap-4 border-b-2 border-ink pb-4">
        <div>
          <h2 className="text-2xl">Timesheet</h2>
          {byline && <p>{byline}</p>}
        </div>
        <div className="text-right">
          <p>
            {shortDate(range.from)} – {shortDate(range.to)}
          </p>
          <p className="text-xl font-bold tabular-nums">{formatDuration(report.totalMinutes)}</p>
        </div>
      </header>

      <h3 className="mb-3">Hours per ticket</h3>
      <div className="mb-8 overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <Th>Ticket</Th>
              <Th right>Hours</Th>
            </tr>
          </thead>
          <tbody>
            {report.tickets.map((item) => (
              <tr key={item.ticket ?? "other"}>
                <Td>{item.ticket ?? "Other"}</Td>
                <Td right>{formatDuration(item.minutes)}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 className="mb-3">Entries by day</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-155 border-collapse text-sm">
          <thead>
            <tr>
              <Th>Time</Th>
              <Th>Ticket</Th>
              <Th>Task</Th>
              <Th>Notes</Th>
              <Th right>Duration</Th>
            </tr>
          </thead>
          <tbody>
            {report.days.map((day) => (
              <DayRows key={day.date} day={day} />
            ))}
            <tr className="font-bold">
              <td colSpan={4} className="border-t-2 border-ink px-2 py-2">
                Total · {report.days.length} {report.days.length === 1 ? "day" : "days"}
              </td>
              <td className="border-t-2 border-ink px-2 py-2 text-right tabular-nums">
                {formatDuration(report.totalMinutes)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </article>
  );
}

function DayRows({ day }: { day: Report["days"][number] }) {
  return (
    <>
      <tr className="bg-surface font-semibold break-inside-avoid">
        <Td colSpan={4}>{dayLabel(day.date)}</Td>
        <Td right>{formatDuration(day.minutes)}</Td>
      </tr>
      {day.rows.map((row) => (
        <tr key={row.id} className="break-inside-avoid">
          <Td nowrap>
            {row.start}–{row.end}
          </Td>
          <Td nowrap>{row.ticket ?? ""}</Td>
          <Td>
            <span className="font-medium">{row.title}</span>
          </Td>
          <Td>
            <span className="whitespace-pre-line text-muted">{row.note}</span>
          </Td>
          <Td right>{formatDuration(row.minutes)}</Td>
        </tr>
      ))}
    </>
  );
}

function Th({ children, right }: { children: string; right?: boolean }) {
  return (
    <th
      className={`border-b border-line px-2 py-2.5 text-[13px] font-semibold text-muted ${right ? "text-right" : "text-left"}`}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  right,
  nowrap,
  colSpan,
}: {
  children: React.ReactNode;
  right?: boolean;
  nowrap?: boolean;
  colSpan?: number;
}) {
  return (
    <td
      colSpan={colSpan}
      className={`border-b border-line px-2 py-2.5 align-top ${right ? "text-right whitespace-nowrap tabular-nums" : ""} ${nowrap ? "whitespace-nowrap tabular-nums" : ""}`}
    >
      {children}
    </td>
  );
}
