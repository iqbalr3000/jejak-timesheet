import type { Entry } from "@jejak/shared/entries";
import { entryMinutes, formatDuration } from "@jejak/shared/time";

import { timeRange } from "@/lib/format";
import { useCreateEntry, useDeleteEntry, useStartTimer } from "@/lib/queries";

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
            className={`grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-5 gap-y-1 border-b border-line py-4 sm:grid-cols-[120px_minmax(0,1fr)_auto] ${isRunning ? "-mx-3 rounded-lg bg-accent-soft px-3" : ""}`}
          >
            <span className="col-span-2 font-medium tabular-nums sm:col-span-1">
              {timeRange(entry.startedAt, entry.endedAt, timeZone)}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {entry.ticket && <span className="chip">{entry.ticket}</span>}
              <span className="font-semibold break-words">{entry.title}</span>
            </div>
            <div className="flex items-center gap-0.5">
              <span className="mr-1.5 font-semibold tabular-nums">
                {formatDuration(
                  entryMinutes(
                    {
                      startedAt: new Date(entry.startedAt),
                      endedAt: entry.endedAt ? new Date(entry.endedAt) : null,
                    },
                    now,
                  ),
                )}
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
              <p className="col-span-2 whitespace-pre-line text-[15px] text-muted sm:col-start-2 sm:col-end-4">
                {entry.note}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
