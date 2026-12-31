import type { Person } from "@jejak/shared/auth";
import { dayOffLabel } from "@jejak/shared/days-off";
import { type Entry, type EntryFilter, EVERYONE, NO_PROJECT } from "@jejak/shared/entries";
import { type Project, withProjectNames } from "@jejak/shared/projects";
import { buildReport, type Report } from "@jejak/shared/report";
import type { Settings } from "@jejak/shared/settings";
import { formatDuration, isDateString } from "@jejak/shared/time";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";

import { RangePicker } from "@/components/range-picker";
import { TimesheetPage } from "@/components/sheet-page";
import { usePeople } from "@/lib/account-queries";
import { type DateRange, dayLabel, presetRange, shortDate, todayIn } from "@/lib/dates";
import { useProjects } from "@/lib/project-queries";
import { groupByClient, knownFilter, reportSubject } from "@/lib/projects";
import { entriesSearch, useDaysOff, useEntries, useSettings } from "@/lib/queries";

const PRESETS = ["week", "month", "last", "custom"] as const;
type ReportPreset = (typeof PRESETS)[number];

const dateParam = z.string().refine(isDateString).optional().catch(undefined);

const searchSchema = z.object({
  preset: z.enum(PRESETS).optional().catch(undefined),
  person: z.string().optional().catch(undefined),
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

  const people = usePeople();
  const loadError = projects.error ?? people.error;

  if (loadError) {
    return (
      <TimesheetPage>
        <p role="alert" className="text-danger">
          Couldn't load the report: {loadError.message}
        </p>
      </TimesheetPage>
    );
  }

  if (!settings || !projects.data || !people.data) {
    return (
      <TimesheetPage>
        <p className="text-muted">Loading…</p>
      </TimesheetPage>
    );
  }

  return <ReportView settings={settings} projects={projects.data} people={people.data} />;
}

function toSource(entry: Entry & { project: string | null }, namedPeople: Person[]) {
  const person = namedPeople.find(({ id }) => id === entry.userId);

  return {
    ...entry,
    person: person && { name: personName(person), timeZone: person.timezone ?? "UTC" },
    startedAt: new Date(entry.startedAt),
    endedAt: entry.endedAt ? new Date(entry.endedAt) : null,
  };
}

const personName = (person: Person) => person.name || person.email || "Someone";

type ReportViewProps = { settings: Settings; projects: Project[]; people: Person[] };

function ReportView({ settings, projects, people }: ReportViewProps) {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/report" });
  const [printPreview, setPrintPreview] = useState(false);
  const isOwner = settings.role === "owner";
  const isTeam = isOwner && search.person === EVERYONE;
  const other = people.find(
    ({ id }) => isOwner && id === search.person && search.person !== settings.id,
  );
  const today = todayIn(other?.timezone ?? settings.timezone);
  const preset = search.preset ?? "month";
  const range: DateRange =
    preset === "custom"
      ? { from: search.from ?? today, to: search.to ?? today }
      : presetRange(preset, today);
  const filter = knownFilter(projects, search);
  const reader = isTeam ? EVERYONE : other?.id;
  const entries = useEntries(range, filter, reader);
  const daysOff = useDaysOff(range, other?.id);
  const report = buildReport(
    withProjectNames(entries.data ?? [], projects).map((entry) =>
      toSource(entry, isTeam ? people : []),
    ),
    other?.timezone ?? settings.timezone,
    isTeam ? [] : (daysOff.data ?? []),
    isTeam,
  );
  const isEmpty = report.workedDays === 0;
  const isPrintable = !isEmpty && entries.isSuccess && daysOff.isSuccess;
  const loadError = entries.error ?? daysOff.error;
  const csvHref = `/api/reports/entries.csv?${entriesSearch(range, filter, reader)}`;
  const subject =
    projects.length > 0
      ? reportSubject(projects, filter)
      : [settings.client && `for ${settings.client}`];
  const subjectName = isTeam ? "Whole team" : other ? personName(other) : settings.name;
  const byline = [subjectName, ...subject].filter(Boolean).join(" · ");
  const kept = { ...filter, person: reader };

  const pickPreset = (value: ReportPreset) =>
    navigate({
      search:
        value === "custom" ? { preset: value, ...range, ...kept } : { preset: value, ...kept },
    });
  const setCustom = (patch: Partial<DateRange>) =>
    navigate({ search: { preset: "custom", ...range, ...patch, ...kept } });
  const pickPerson = (person: string) =>
    navigate({
      search: (current) => ({ ...current, person: person === settings.id ? undefined : person }),
    });
  const pickFilter = (picked: EntryFilter) =>
    navigate({
      search: (current) => ({ ...current, project: undefined, client: undefined, ...picked }),
    });

  return (
    <TimesheetPage>
      <div className="print:hidden">
        <RangePicker
          idPrefix="report"
          presets={PRESETS}
          preset={preset}
          range={range}
          onPreset={pickPreset}
          onRange={setCustom}
        />
        <div className="mt-4 flex flex-wrap gap-4">
          {projects.length > 0 && (
            <HoursFilter projects={projects} filter={filter} onPick={pickFilter} />
          )}
          {isOwner && people.length > 1 && (
            <PersonChoice
              people={people}
              ownId={settings.id}
              value={reader ?? settings.id}
              onPick={pickPerson}
            />
          )}
        </div>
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
    <div className="w-full max-w-92">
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

type PersonChoiceProps = {
  people: Person[];
  ownId: string;
  value: string;
  onPick: (person: string) => void;
};

function PersonChoice({ people, ownId, value, onPick }: PersonChoiceProps) {
  return (
    <div className="w-full max-w-64">
      <label htmlFor="report-person" className="label">
        Person
      </label>
      <select
        id="report-person"
        className="field"
        value={value}
        onChange={(event) => onPick(event.target.value)}
      >
        {people.map((person) => (
          <option key={person.id} value={person.id}>
            {personName(person)}
            {person.id === ownId ? " (you)" : ""}
            {person.isActive ? "" : " (inactive)"}
          </option>
        ))}
        <option value={EVERYONE}>Whole team</option>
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
              {report.namesPeople && <Th>Person</Th>}
              <Th>Ticket</Th>
              <Th>Task</Th>
              <Th>Notes</Th>
              <Th right>Duration</Th>
            </tr>
          </thead>
          <tbody>
            {report.days.map((day) => (
              <DayRows
                key={day.date}
                day={day}
                showProject={report.coversSeveralProjects}
                showPerson={report.namesPeople}
              />
            ))}
            <tr className="font-bold">
              <td colSpan={report.namesPeople ? 5 : 4} className="border-t-2 border-ink px-2 py-2">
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

type DayRowsProps = { day: Report["days"][number]; showProject: boolean; showPerson: boolean };

function DayRows({ day, showProject, showPerson }: DayRowsProps) {
  const heading = [dayLabel(day.date), day.dayOff && dayOffLabel(day.dayOff)]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <tr className="bg-surface font-semibold break-inside-avoid">
        <Td colSpan={showPerson ? 5 : 4}>{heading}</Td>
        <Td right>{day.rows.length > 0 ? formatDuration(day.minutes) : ""}</Td>
      </tr>
      {day.rows.map((row) => (
        <tr key={row.id} className="break-inside-avoid">
          <Td nowrap>
            {row.start}–{row.end}
          </Td>
          {showPerson && <Td>{row.person}</Td>}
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
