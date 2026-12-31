import type { Entry, TimerStartResponse } from "@jejak/shared/entries";
import { formatDuration, minutesBetween } from "@jejak/shared/time";

import { type TimerStart, useStartTimer } from "@/lib/queries";
import { useUndoStart } from "@/lib/task-queries";

import { useRunningEntry } from "./running-entry";
import { useToast } from "./toast";
import { useUndoable } from "./undo";

function lengthOf({ startedAt, endedAt }: Entry): string {
  return formatDuration(minutesBetween(new Date(startedAt), new Date(endedAt ?? startedAt)));
}

function startMessage({ started, stopped, changed }: TimerStartResponse): string {
  const moved = changed.some((change) => change.id === started.taskId) ? ", now in progress" : "";
  const start = `Started “${started.title}”${moved}`;

  return stopped ? `Stopped “${stopped.title}” after ${lengthOf(stopped)}. ${start}` : start;
}

export function useTimerActions() {
  const start = useStartTimer();
  const undoStart = useUndoStart();
  const { saveNote } = useRunningEntry();
  const undoable = useUndoable();
  const toast = useToast();

  const putBack = async (result: TimerStartResponse) => {
    await saveNote();
    const { note } = await undoStart.mutateAsync(result);

    if (note !== "") {
      toast({ message: "Undone. Your note is waiting in the form for the next timer." });
    }
  };

  const startTimer = async (input: TimerStart): Promise<void> => {
    const result = await start.mutateAsync(input);
    toast({ message: startMessage(result), undo: undoable(() => putBack(result)) });
  };

  return { startTimer, isStarting: start.isPending };
}
