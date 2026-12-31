import type { Entry } from "@jejak/shared/entries";

import { useResumeTimer } from "@/lib/task-queries";

import { useEditEntry } from "./edit-entry";
import { useToast } from "./toast";
import { useUndoable } from "./undo";

export function useAnnounceStop(): (stopped: Entry, message: string) => void {
  const resume = useResumeTimer();
  const { edit } = useEditEntry();
  const undoable = useUndoable();
  const toast = useToast();

  return (stopped, message) =>
    toast({
      message,
      action: { label: "Edit time", run: () => edit(stopped) },
      undo: undoable(() => resume.mutateAsync(stopped.id)),
    });
}
