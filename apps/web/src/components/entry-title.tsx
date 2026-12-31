import type { Entry } from "@jejak/shared/entries";

import { TaskLink } from "./task-parts";

export function EntryTitle({ entry }: { entry: Entry }) {
  if (!entry.taskKey) {
    return entry.title;
  }

  return (
    <TaskLink taskKey={entry.taskKey} title={`Open ${entry.taskKey}`} className="hover:underline">
      {entry.title}
    </TaskLink>
  );
}
