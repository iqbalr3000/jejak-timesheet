import type { Entry } from "@jejak/shared/entries";

import { fieldErrors } from "@/lib/api";
import { useProjects } from "@/lib/project-queries";
import { openProjectId } from "@/lib/projects";
import { useCreateEntry, useDeleteEntry } from "@/lib/queries";

import { useToast } from "./toast";

export function useRemoveEntry() {
  const projects = useProjects().data ?? [];
  const remove = useDeleteEntry();
  const restore = useCreateEntry();
  const toast = useToast();

  const restoreEntry = async (entry: Entry) => {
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
      const restored = await restore.mutateAsync({ ...draft, taskId: projectId && entry.taskId });

      if (restored.projectId !== entry.projectId) {
        toast({ message: "Restored without its project, which is archived" });
      }
    } catch (error) {
      if (!fieldErrors(error).taskId) {
        throw error;
      }

      await restore.mutateAsync(draft);
      toast({ message: "Restored without its task, which was deleted" });
    }
  };

  const removeEntry = async (entry: Entry) => {
    await remove.mutateAsync(entry);
    toast({
      message: `Deleted “${entry.title}”`,
      undo: () =>
        void restoreEntry(entry).catch((error: Error) =>
          toast({ message: `Couldn't restore: ${error.message}` }),
        ),
    });
  };

  return { removeEntry, isRemoving: remove.isPending };
}
