import type { Entry } from "@jejak/shared/entries";
import { projectName } from "@jejak/shared/projects";
import { formatDuration } from "@jejak/shared/time";

import { errorMessage } from "@/lib/api";
import { trackedMinutes } from "@/lib/day-total";
import { timeRange } from "@/lib/format";
import { useProjects } from "@/lib/project-queries";
import { openProjectId } from "@/lib/projects";

import { EntryNote } from "./entry-note";
import { EntryTitle } from "./entry-title";
import { EditIcon, PlayIcon, TrashIcon } from "./icons";
import { ProjectLabel } from "./project-label";
import { useRemoveEntry } from "./remove-entry";
import { useTimerActions } from "./timer-actions";
import { useToast } from "./toast";

type Props = {
  entries: Entry[];
  now: Date;
  timeZone: string;
  onEdit: (entry: Entry) => void;
};

export function EntryList({ entries, now, timeZone, onEdit }: Props) {
  const projects = useProjects().data ?? [];
  const { startTimer, isStarting } = useTimerActions();
  const { removeEntry, isRemoving } = useRemoveEntry();
  const toast = useToast();
  const explain = (error: unknown) => toast({ message: errorMessage(error) });

  const continueEntry = (entry: Entry) => {
    const projectId = openProjectId(projects, entry.projectId);
    const work =
      entry.taskId && projectId
        ? { taskId: entry.taskId, note: "" }
        : { title: entry.title, ticket: entry.ticket ?? "", note: "", projectId };
    const archived = projectId ? undefined : projects.find(({ id }) => id === entry.projectId);
    const leftOutProject = archived && projectName(archived, projects);

    startTimer(work, { leftOutProject }).catch(explain);
  };

  const deleteEntry = (entry: Entry) => void removeEntry(entry).catch(explain);

  return (
    <ul className="border-t border-line">
      {entries.map((entry) => {
        const isRunning = entry.endedAt === null;

        return (
          <li
            key={entry.id}
            className={`grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3.5 gap-y-0.5 border-b border-line px-1.5 py-2.5 sm:grid-cols-[104px_minmax(0,1fr)_auto] ${isRunning ? "rounded-lg bg-accent-soft" : ""}`}
          >
            <span className="col-span-2 text-muted tabular-nums sm:col-span-1 sm:pt-1.5">
              {timeRange(entry.startedAt, entry.endedAt, timeZone)}
            </span>
            <div className="min-w-0 pt-1.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {entry.ticket && (
                  <span className="chip max-w-full truncate" title={entry.ticket}>
                    {entry.ticket}
                  </span>
                )}
                <span className="font-medium wrap-anywhere">
                  <EntryTitle entry={entry} />
                </span>
              </div>
              <ProjectLabel projectId={entry.projectId} taskKey={entry.taskKey} />
            </div>
            <div className="flex min-h-9 items-center">
              <span className="mr-2 font-semibold tabular-nums">
                {formatDuration(trackedMinutes(entry, now))}
              </span>
              {!isRunning && (
                <>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    aria-label={`Continue ${entry.title}`}
                    onClick={() => continueEntry(entry)}
                    disabled={isStarting}
                  >
                    <PlayIcon />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    aria-label={`Edit ${entry.title}`}
                    onClick={() => onEdit(entry)}
                  >
                    <EditIcon />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    aria-label={`Delete ${entry.title}`}
                    onClick={() => deleteEntry(entry)}
                    disabled={isRemoving}
                  >
                    <TrashIcon />
                  </button>
                </>
              )}
            </div>
            {entry.note && (
              <div className="col-span-2 max-w-[80ch] pt-1 sm:col-start-2 sm:col-end-4">
                <EntryNote note={entry.note} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
