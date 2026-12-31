import { dayOffLabel } from "@jejak/shared/days-off";
import { type Entry, type EntryFilter, NO_PROJECT } from "@jejak/shared/entries";
import { type Project, withProjectNames } from "@jejak/shared/projects";
import { buildReport, type Report } from "@jejak/shared/report";
import type { Settings } from "@jejak/shared/settings";
import { formatDuration, isDateString } from "@jejak/shared/time";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";

import { TimesheetPage } from "@/components/sheet-page";
import {
  type DateRange,
  dayLabel,
  presetRange,
  type RangePreset,
  shortDate,
  todayIn,
} from "@/lib/dates";
import { useProjects } from "@/lib/project-queries";
import { groupByClient, knownFilter, reportSubject } from "@/lib/projects";
import { entriesSearch, useDaysOff, useEntries, useSettings } from "@/lib/queries";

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
  project: z.string().optional().catch(undefined),
  client: z.string().optional().catch(undefined),
});

const CLIENT_CHOICE = "client:";

export const Route = createFileRoute("/_app/report")({
  validateSearch: searchSchema,
  component: ReportPage,
});

function ReportPage() {
  const settings = useSettings().data;
  const projects = useProjects();

  if (projects.isError) {
    return (
      <TimesheetPage>
        <p role="alert" className="text-danger">
          Couldn't load the projects: {projects.error.message}
        </p>
      </TimesheetPage>
    );
  }

  if (!settings || !projects.data) {
    return (
      <TimesheetPage>
        <p className="text-muted">Loading…</p>
      </TimesheetPage>
    );
  }

  return <ReportView settings={settings} projects={projects.data} />;
}

function toSource(entry: Entry & { project: string | null }) {
  return {
    ...entry,
    startedAt: new Date(entry.startedAt),
    endedAt: entry.endedAt ? new Date(entry.endedAt) : null,
  };
}

function ReportView({ settings, projects }: { settings: Settings; projects: Project[] }) {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/report" });
  const [printPreview, setPrintPreview] = useState(false);
  const today = todayIn(settings.timezone);
  const preset = search.preset ?? "month";
  const range: DateRange =
    preset === "custom"
      ? { from: search.from ?? today, to: search.to ?? today }
      : presetRange(preset, today);
  const filter = knownFilter(projects, search);
  const entries = useEntries(range, filter);
  const daysOff = useDaysOff(range);
  const report = buildReport(
    withProjectNames(entries.data ?? [], projects).map(toSource),
    settings.timezone,
    daysOff.data ?? [],
  );
  const isEmpty = report.workedDays === 0;
  const isPrintable = !isEmpty && entries.isSuccess && daysOff.isSuccess;
  const loadError = entries.error ?? daysOff.error;
  const csvHref = `/api/reports/entries.csv?${entriesSearch(range, filter)}`;
  const subject =
    projects.length > 0
      ? reportSubject(projects, filter)
      : [settings.client && `for ${settings.client}`];
  const byline = [settings.name, ...subject].filter(Boolean).join(" · ");

  const pickPreset = (value: RangePreset) =>
    navigate({
      search:
        value === "custom" ? { preset: value, ...range, ...filter } : { preset: value, ...filter },
    });
  const setCustom = (patch: Partial<DateRange>) =>
    navigate({ search: { preset: "custom", ...range, ...patch, ...filter } });
  const pickFilter = (picked: EntryFilter) =>
    navigate({
      search: (current) => ({ ...current, project: undefined, client: undefined, ...picked }),
    });

  return (
    <TimesheetPage>
      <div className="print:hidden">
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
        {projects.length > 0 && (
          <HoursFilter projects={projects} filter={filter} onPick={pickFilter} />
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
            disabled={!isPrintable}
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

      {(entries.isPending || daysOff.isPending) && (
        <p className="mt-5 text-muted">Loading entries…</p>
      )}
      {loadError && (
        <p role="alert" className="mt-5 text-danger">
          Couldn't load the report: {loadError.message}
        </p>
      )}
      {entries.isSuccess && isEmpty && (
        <div className="px-6 py-14 text-center text-muted">
          <p className="font-semibold text-ink">No time tracked in this range</p>
          <p>
            {filter.project || filter.client
              ? "Pick another range, or other hours."
              : "Pick another range, or track time in the Day tab."}
          </p>
        </div>
      )}
      {isPrintable && (
        <ReportPaper report={report} range={range} byline={byline} printPreview={printPreview} />
      )}
    </TimesheetPage>
  );
}

function HoursFilter({
  projects,
  filter,
  onPick,
}: {
  projects: Project[];
  filter: EntryFilter;
  onPick: (filter: EntryFilter) => void;
}) {
  const value = filter.client ? CLIENT_CHOICE + filter.client : (filter.project ?? "");

  const pick = (choice: string) => {
    if (choice.startsWith(CLIENT_CHOICE)) {
      onPick({ client: choice.slice(CLIENT_CHOICE.length) });
      return;
    }

    onPick(choice ? { project: choice } : {});
  };

  return (
    <div className="mt-4 max-w-92">
      <label htmlFor="report-hours" className="label">
        Client or project
      </label>
      <select
        id="report-hours"
        className="field"
        value={value}
        onChange={(event) => pick(event.target.value)}
      >
        <option value="">All hours</option>
        <option value={NO_PROJECT}>No project</option>
        {groupByClient(projects).map((group) => (
          <optgroup key={group.client?.id ?? ""} label={group.client?.name ?? "Without a client"}>
            {group.client && (
              <option value={CLIENT_CHOICE + group.client.id}>
                {group.client.name}, all projects
              </option>
            )}
            {group.projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.archivedAt ? `${project.name} (archived)` : project.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

function ReportPaper({
  report,
  range,
  byline,
  printPreview,
}: {
  report: Report;
  range: DateRange;
  byline: string;
  printPreview: boolean;
}) {
  const paper = printPreview ? "mx-auto max-w-198.5 shadow-xl paper-light" : "";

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
              <DayRows key={day.date} day={day} showProject={report.coversSeveralProjects} />
            ))}
            <tr className="font-bold">
              <td colSpan={4} className="border-t-2 border-ink px-2 py-2">
                Total · {report.workedDays} {report.workedDays === 1 ? "day" : "days"}
              </td>
              <td className="border-t-2 border-ink px-2 py-2 text-right whitespace-nowrap tabular-nums">
                {formatDuration(report.totalMinutes)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </article>
  );
}

function DayRows({ day, showProject }: { day: Report["days"][number]; showProject: boolean }) {
  const heading = [dayLabel(day.date), day.dayOff && dayOffLabel(day.dayOff)]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <tr className="bg-surface font-semibold break-inside-avoid">
        <Td colSpan={4}>{heading}</Td>
        <Td right>{day.rows.length > 0 ? formatDuration(day.minutes) : ""}</Td>
      </tr>
      {day.rows.map((row) => (
        <tr key={row.id} className="break-inside-avoid">
          <Td nowrap>
            {row.start}–{row.end}
          </Td>
          <Td nowrap>{row.ticket ?? ""}</Td>
          <Td>
            <span className="font-medium">{row.title}</span>
            {showProject && row.project && (
              <span className="block text-muted wrap-anywhere">{row.project}</span>
            )}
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
