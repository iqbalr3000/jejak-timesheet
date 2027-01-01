import { projectName } from "@jejak/shared/projects";
import type { TaskDetail } from "@jejak/shared/tasks";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

import { AlertBox } from "@/components/alert-box";
import { ChevronLeftIcon } from "@/components/icons";
import { ProjectDot } from "@/components/project-label";
import { SheetPage } from "@/components/sheet-page";
import { TaskMenu, TaskView } from "@/components/task-view";
import { errorMessage, hasErrorCode } from "@/lib/api";
import { useProjects } from "@/lib/project-queries";
import { useTask } from "@/lib/task-queries";

export const Route = createFileRoute("/_app/tasks/$ref")({
  component: TaskPage,
});

function TaskPage() {
  const { ref } = Route.useParams();
  const task = useTask(ref);

  if (hasErrorCode(task.error, "not_found")) {
    return (
      <SheetPage title="Task">
        <div className="px-6 py-14 text-center text-muted">
          <p className="font-semibold text-ink">This task doesn't exist</p>
          <p className="mb-4">It may have been deleted.</p>
          <Link to="/" className="btn">
            Go to My work
          </Link>
        </div>
      </SheetPage>
    );
  }

  if (!task.data) {
    return (
      <SheetPage title="Task">
        {task.isError ? (
          <AlertBox>{errorMessage(task.error)}</AlertBox>
        ) : (
          <p className="text-muted">Loading…</p>
        )}
      </SheetPage>
    );
  }

  return <LoadedTask key={task.data.id} task={task.data} />;
}

function LoadedTask({ task }: { task: TaskDetail }) {
  const projects = useProjects().data ?? [];
  const project = projects.find((item) => item.id === task.projectId);
  const navigate = useNavigate();

  const leave = () =>
    void (task.parent
      ? navigate({ to: "/tasks/$ref", params: { ref: task.parent.key }, replace: true })
      : navigate({
          to: "/projects/$key",
          params: { key: task.key.split("-")[0] ?? "" },
          replace: true,
        }));

  return (
    <SheetPage
      width="wide"
      hasPanel={false}
      title={
        project && (
          <Link
            to="/projects/$key"
            params={{ key: project.key }}
            className="flex min-w-0 items-center gap-2 text-base font-normal tracking-normal text-muted hover:text-ink"
          >
            <ChevronLeftIcon />
            <ProjectDot projects={projects} projectId={project.id} />
            <span className="min-w-0 truncate">{projectName(project, projects)}</span>
          </Link>
        )
      }
      actions={<TaskMenu task={task} onDeleted={leave} />}
    >
      <TaskView task={task} isPage />
    </SheetPage>
  );
}
