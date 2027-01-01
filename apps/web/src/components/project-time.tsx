import type { Person } from "@jejak/shared/auth";
import { EVERYONE } from "@jejak/shared/entries";
import type { Project } from "@jejak/shared/projects";
import type { Settings } from "@jejak/shared/settings";
import { formatDuration } from "@jejak/shared/time";
import { useState } from "react";

import { usePeople } from "@/lib/account-queries";
import { errorMessage } from "@/lib/api";
import { type DateRange, dayLabel, dayMonth, presetRange, todayIn } from "@/lib/dates";
import { totalMinutes } from "@/lib/day-total";
import { timeRange } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { noteLinks } from "@/lib/note-links";
import { type PersonHours, personHours, type WorkItem } from "@/lib/project-hours";
import { useEntries, useSettings } from "@/lib/queries";
import { useProjectTasks } from "@/lib/task-queries";

import { AlertBox } from "./alert-box";
import { NoteLinks } from "./entry-note";
import { ChevronDownIcon, ChevronRightIcon } from "./icons";
import { RangePicker } from "./range-picker";
import { PersonAvatar, StatusIcon, TaskLink } from "./task-parts";

const PRESETS = ["today", "week", "month", "custom"] as const;

type TimePreset = (typeof PRESETS)[number];

export type TimeSearch = { range?: TimePreset; from?: string; to?: string; person?: string };

type Props = {
  project: Project;
  search: TimeSearch;
  onSearch: (search: TimeSearch) => void;
};

export function ProjectTime(props: Props) {
  const settings = useSettings().data;
  const people = usePeople();

  if (people.isError && !people.data) {
    return <AlertBox>{errorMessage(people.error)}</AlertBox>;
  }

  if (!settings || !people.data) {
    return <p className="text-muted">Loading…</p>;
  }

  return <LoadedTime {...props} settings={settings} people={people.data} />;
}

function LoadedTime({
  project,
  search,
  onSearch,
  settings,
  people,
}: Props & { settings: Settings; people: Person[] }) {
  const isOwner = settings.role === "owner";
  const now = useNow(30_000);
  const chosen = isOwner ? people.find(({ id }) => id === search.person) : undefined;
  const zoneOf = (person: Person) => person.timezone ?? settings.timezone;
  const today = todayIn(chosen ? zoneOf(chosen) : settings.timezone, now);
  const preset = search.range ?? "month";
  const range: DateRange =
    preset === "custom"
      ? { from: search.from ?? today, to: search.to ?? today }
      : presetRange(preset, today);
  const reader = isOwner ? (chosen?.id ?? EVERYONE) : settings.id;
  const entries = useEntries(range, { project: project.id }, reader);
  const list = entries.data ?? [];
  const withHours = new Set(list.map(({ userId }) => userId));
  const shown = people.filter(({ id, isActive }) => {
    if (!isOwner) {
      return id === settings.id;
    }

    return chosen ? id === chosen.id : isActive || withHours.has(id);
  });

  const pickPreset = (value: TimePreset) =>
    onSearch(
      value === "custom"
        ? { ...search, range: value, ...range }
        : { person: search.person, range: value },
    );

  return (
    <div className="mx-auto max-w-245">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-start gap-3">
          <RangePicker
            idPrefix="time"
            presets={PRESETS}
            preset={preset}
            range={range}
            onPreset={pickPreset}
            onRange={(patch) => onSearch({ ...search, range: "custom", ...range, ...patch })}
          />
          {isOwner && (
            <select
              aria-label="Person"
              className="field w-auto! max-w-60"
              value={chosen?.id ?? ""}
              onChange={(event) => onSearch({ ...search, person: event.target.value || undefined })}
            >
              <option value="">Everyone</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name || person.email || "Someone"}
                  {person.isActive ? "" : " (inactive)"}
                </option>
              ))}
            </select>
          )}
        </div>
        {entries.data && (
          <p className="min-h-9">
            <span className="text-lg font-semibold tabular-nums">
              {formatDuration(totalMinutes(list, now))}
            </span>{" "}
            <span className="text-muted">on {project.name}</span>
          </p>
        )}
      </div>
      {!isOwner && (
        <p className="mb-3 text-muted">You see your own hours. The owner sees everyone's.</p>
      )}
      {entries.isError && <AlertBox>{errorMessage(entries.error)}</AlertBox>}
      {entries.isPending && <p className="text-muted">Loading…</p>}
      {entries.data &&
        shown.map((person) => (
          <PersonSection
            key={person.id}
            name={person.name || person.email || "Someone"}
            hours={personHours(person.id, list, zoneOf(person), now)}
            timeZone={zoneOf(person)}
            projectId={project.id}
          />
        ))}
    </div>
  );
}

type PersonSectionProps = {
  name: string;
  hours: PersonHours;
  timeZone: string;
  projectId: string;
};

function PersonSection({ name, hours, timeZone, projectId }: PersonSectionProps) {
  const { days, minutes, items } = hours;

  return (
    <section aria-label={name} className="mb-7">
      <div className="flex min-h-10 items-center gap-2 border-b border-line px-1">
        <PersonAvatar name={name} />
        <h2 className="min-w-0 flex-1 truncate">{name}</h2>
        {items.length === 0 ? (
          <span className="text-muted">No time in this period</span>
        ) : (
          <>
            <span className="text-muted tabular-nums">
              {days} {days === 1 ? "day" : "days"}
            </span>
            <span className="min-w-19 text-right text-base font-semibold tabular-nums">
              {formatDuration(minutes)}
            </span>
          </>
        )}
      </div>
      <ul>
        {items.map((item) => (
          <WorkRow
            key={item.id}
            item={item}
            personName={name}
            timeZone={timeZone}
            projectId={projectId}
          />
        ))}
      </ul>
    </section>
  );
}

type WorkRowProps = { item: WorkItem; personName: string; timeZone: string; projectId: string };

function WorkRow({ item, personName, timeZone, projectId }: WorkRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  const tasks = useProjectTasks(projectId, "all").data?.tasks ?? [];
  const parent = tasks.find(({ subtasks }) => subtasks.some(({ key }) => key === item.taskKey));
  const task = [...tasks, ...(parent?.subtasks ?? [])].find(({ key }) => key === item.taskKey);

  return (
    <li className="border-b border-line">
      <div className="relative flex min-h-10.5 items-center gap-2 px-1 py-0.5 hover:bg-surface">
        <button
          type="button"
          className="inline-flex size-8 flex-none cursor-pointer items-center justify-center rounded-lg hover:bg-hover pointer-coarse:size-11"
          aria-expanded={isOpen}
          aria-label={`Sessions of ${personName} on ${item.title}`}
          onClick={() => setIsOpen((current) => !current)}
        >
          {isOpen ? <ChevronDownIcon /> : <ChevronRightIcon />}
        </button>
        {task && <StatusIcon status={task.status} />}
        {item.taskKey && (
          <span className="flex-none text-sm whitespace-nowrap text-muted tabular-nums max-sm:hidden">
            {item.taskKey}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate">
          {item.taskKey ? (
            <TaskLink taskKey={item.taskKey} className="font-medium hover:underline">
              {task?.title ?? item.title}
            </TaskLink>
          ) : (
            <span className="font-medium">{item.title}</span>
          )}
          {parent && <span className="text-muted max-sm:hidden"> in {parent.title}</span>}
          {!item.taskKey && <span className="text-muted max-sm:hidden"> without a task</span>}
        </span>
        <span className="flex-none text-sm text-muted max-sm:hidden">
          last on {dayMonth(item.lastDate)}
        </span>
        <span className="min-w-16 flex-none text-right font-medium tabular-nums">
          {formatDuration(item.minutes)}
        </span>
      </div>
      {isOpen && (
        <ul className="bg-surface py-1.5 pr-1 pl-4 sm:pl-11">
          {item.sessions.map(({ entry, date, minutes }) => (
            <li key={entry.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-1">
              <span className="min-w-24 flex-none whitespace-nowrap tabular-nums">
                {dayLabel(date)}
              </span>
              <span className="min-w-26 flex-none whitespace-nowrap text-muted tabular-nums">
                {timeRange(entry.startedAt, entry.endedAt, timeZone)}
              </span>
              <SessionNote note={entry.note} />
              <span className="ml-auto flex-none tabular-nums">{formatDuration(minutes)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function SessionNote({ note }: { note: string }) {
  if (noteLinks(note).length > 0) {
    return (
      <div className="min-w-0 max-sm:order-1 max-sm:w-full">
        <NoteLinks note={note} />
      </div>
    );
  }

  const firstLine = note.split("\n").find((line) => line.trim() !== "");

  return firstLine ? (
    <span className="min-w-0 flex-1 truncate text-muted max-sm:order-1 max-sm:basis-full">
      {firstLine}
    </span>
  ) : null;
}
