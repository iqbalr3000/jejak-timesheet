import { PlusIcon } from "./icons";
import { useNewTask } from "./new-task";

export function NewTaskButton({ projectId }: { projectId?: string }) {
  const openNewTask = useNewTask();

  return (
    <button
      type="button"
      className="btn btn-primary"
      aria-label="New task"
      onClick={() => openNewTask({ projectId })}
    >
      <PlusIcon />
      Task
    </button>
  );
}
