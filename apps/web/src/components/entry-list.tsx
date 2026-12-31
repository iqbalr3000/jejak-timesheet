import type { Entry } from "@jejak/shared/entries";
import { formatDuration } from "@jejak/shared/time";

import { trackedMinutes } from "@/lib/day-total";
import { timeRange } from "@/lib/format";
import { useCreateEntry, useDeleteEntry, useStartTimer } from "@/lib/queries";

import { EntryNote } from "./entry-note";
import { EditIcon, PlayIcon, TrashIcon } from "./icons";
import { useToast } from "./toast";

type Props = {
  entries: Entry[];
  now: Date;
  timeZone: string;
  onEdit: (entry: Entry) => void;
};

export function EntryList({ entries, now, timeZone, onEdit }: Props) {
  const start = useStartTimer();
  const remove = useDeleteEntry();
  const restore = useCreateEntry();
  const toast = useToast();

  const continueEntry = (entry: Entry) =>
    start.mutate(
      { title: entry.title, ticket: entry.ticket ?? "", note: "" },
      {
        onSuccess: ({ stopped, started }) =>
          toast({
            message: stopped
              ? `Stopped “${stopped.title}” and started “${started.title}”`
              : `Started “${started.title}”`,
          }),
        onError: (error) => toast({ message: error.message }),
      },
    );

  const deleteEntry = (entry: Entry) =>
    remove.mutate(entry, {
      onSuccess: () =>
        toast({
          message: `Deleted “${entry.title}”`,
          undo: () =>
            restore.mutate(
              {
                title: entry.title,
                ticket: entry.ticket ?? "",
                note: entry.note,
                startedAt: entry.startedAt,
                endedAt: entry.endedAt ?? entry.startedAt,
              },
              { onError: (error) => toast({ message: `Couldn't restore: ${error.message}` }) },
            ),
        }),
      onError: (error) => toast({ message: error.message }),
    });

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
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1.5">
              {entry.ticket && <span className="chip">{entry.ticket}</span>}
              <span className="font-medium wrap-anywhere">{entry.title}</span>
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
                    disabled={start.isPending}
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
                    disabled={remove.isPending}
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
