import type { Entry, TimerStartResponse } from "@jejak/shared/entries";
import { formatDuration, minutesBetween } from "@jejak/shared/time";

import { rememberProject } from "@/lib/project-choice";
import { type TimerStart, useStartTimer } from "@/lib/queries";
import { useUndoStart } from "@/lib/task-queries";

import { useRunningEntry } from "./running-entry";
import { useToast } from "./toast";
import { useUndoable } from "./undo";

function lengthOf({ startedAt, endedAt }: Entry): string {
  return formatDuration(minutesBetween(new Date(startedAt), new Date(endedAt ?? startedAt)));
}

type StartOptions = { leftOutProject?: string; onStarted?: (started: Entry) => void };

function startMessage(
  { started, stopped, changed }: TimerStartResponse,
  { leftOutProject }: StartOptions,
): string {
  const moved = changed.some((change) => change.id === started.taskId) ? ", now in progress" : "";
  const without = leftOutProject ? ` without ${leftOutProject}, which is archived` : "";
  const start = `Started “${started.title}”${moved}${without}`;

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

  const startTimer = async (input: TimerStart, options: StartOptions = {}): Promise<void> => {
    await saveNote();
    const result = await start.mutateAsync({ input, onStarted: options.onStarted });

    if (!options.leftOutProject) {
      rememberProject(result.started.projectId);
    }

    toast({ message: startMessage(result, options), undo: undoable(() => putBack(result)) });
  };

  return { startTimer, isStarting: start.isPending };
}
