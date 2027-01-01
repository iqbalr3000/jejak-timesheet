import type { Entry } from "@jejak/shared/entries";

import { errorMessage, fieldErrors } from "@/lib/api";
import { useProjects } from "@/lib/project-queries";
import { openProjectId } from "@/lib/projects";
import { type NewEntry, useCreateEntry, useDeleteEntry } from "@/lib/queries";
import { dropText, entryNoteId, keepText, unsavedText } from "@/lib/unsaved-text";

import { useToast } from "./toast";

export function useRemoveEntry() {
  const projects = useProjects().data ?? [];
  const remove = useDeleteEntry();
  const restore = useCreateEntry();
  const toast = useToast();

  const restoreEntry = async (entry: Entry, unsavedNote: string | null) => {
    const create = async (draft: NewEntry) => {
      const restored = await restore.mutateAsync(draft);

      if (unsavedNote !== null) {
        keepText(entryNoteId(restored.id), unsavedNote);
      }

      return restored;
    };

    const projectId = openProjectId(projects, entry.projectId);
    const draft = {
      title: entry.title,
      ticket: entry.ticket ?? "",
      note: entry.note,
      projectId,
      startedAt: entry.startedAt,
      endedAt: entry.endedAt ?? entry.startedAt,
    };

    try {
      const restored = await create({ ...draft, taskId: projectId && entry.taskId });

      if (restored.projectId !== entry.projectId) {
        toast({ message: "Restored without its project, which is archived" });
      }
    } catch (error) {
      if (!fieldErrors(error).taskId) {
        throw error;
      }

      await create(draft);
      toast({ message: "Restored without its task, which was deleted" });
    }
  };

  const removeEntry = async (entry: Entry) => {
    await remove.mutateAsync(entry);
    const unsavedNote = unsavedText(entryNoteId(entry.id));
    dropText(entryNoteId(entry.id));
    toast({
      message: `Deleted “${entry.title}”`,
      undo: () =>
        void restoreEntry(entry, unsavedNote).catch((error: unknown) =>
          toast({ message: `Couldn't restore: ${errorMessage(error)}` }),
        ),
    });
  };

  return { removeEntry, isRemoving: remove.isPending };
}
