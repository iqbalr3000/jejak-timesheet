import type { Settings } from "@jejak/shared/settings";
import { MAX_OWN_TASKS } from "@jejak/shared/tasks";
import { formatDuration } from "@jejak/shared/time";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useContext } from "react";

import { AlertBox } from "@/components/alert-box";
import { useDayUsage } from "@/components/client-usage";
import { ForgottenTimer } from "@/components/forgotten-banner";
import { PlusIcon } from "@/components/icons";
import { NewProjectContext } from "@/components/new-project-context";
import { NewTaskButton } from "@/components/new-task-button";
import { SheetPage } from "@/components/sheet-page";
import { TaskRow, useFocusAfterLeaving } from "@/components/task-items";
import { useToday } from "@/components/task-parts";
import { errorMessage } from "@/lib/api";
import { totalMinutes } from "@/lib/day-total";
import { useNow } from "@/lib/hooks";
import { useProjects } from "@/lib/project-queries";
import { useEntries, useSettings } from "@/lib/queries";
import { useOwnTasks } from "@/lib/task-queries";
import { groupByDueDate, type WorkGroup } from "@/lib/tasks";
import { countOver } from "@/lib/usage";

export const Route = createFileRoute("/_app/")({
  component: MyWorkPage,
});

function MyWorkPage() {
  const settings = useSettings().data;
  const projects = useProjects().data;
  const hasProjects = projects?.some((project) => !project.archivedAt) ?? false;

  return (
    <SheetPage
      title={
        <>
          My work
          <TrackedToday />
        </>
      }
      actions={hasProjects && <NewTaskButton />}
    >
      {settings && projects ? (
        <>
          <ForgottenTimer settings={settings} />
          {hasProjects ? <OwnTasks /> : <NoProjects settings={settings} />}
        </>
      ) : (
        <p className="text-muted">Loading…</p>
      )}
    </SheetPage>
  );
}

function TrackedToday() {
  const today = useToday();
  const now = useNow(30_000);
  const entries = useEntries({ from: today, to: today }).data;
  const over = countOver(useDayUsage(today, now) ?? []);

  return entries ? (
    <Link
      to="/day"
      className="flex gap-4 text-base font-normal tracking-normal text-muted tabular-nums hover:text-ink max-sm:hidden"
    >
      {formatDuration(totalMinutes(entries, now))} today
      {over > 0 && (
        <span className="font-medium text-warn">
          {over} {over === 1 ? "client" : "clients"} over the limit
        </span>
      )}
    </Link>
  ) : null;
}

function OwnTasks() {
  const tasks = useOwnTasks();
  const { task: openTaskKey } = Route.useSearch();
  const today = useToday();

  if (tasks.isError && !tasks.data) {
    return <AlertBox>{errorMessage(tasks.error)}</AlertBox>;
  }

  if (!tasks.data) {
    return <p className="text-muted">Loading…</p>;
  }

  return <OwnTaskGroups groups={groupByDueDate(tasks.data, today)} openTaskKey={openTaskKey} />;
}

type OwnTaskGroupsProps = { groups: WorkGroup[]; openTaskKey: string | undefined };

function OwnTaskGroups({ groups, openTaskKey }: OwnTaskGroupsProps) {
  const taskIds = groups.flatMap((group) => group.tasks.map((task) => task.id));
  const list = useFocusAfterLeaving(taskIds);

  return (
    <div ref={list} tabIndex={-1} className="outline-none">
      {groups.length === 0 && (
        <div className="px-6 py-14 text-center text-muted">
          <p className="font-semibold text-ink">Nothing assigned to you</p>
          <p>Pick up a task from a project's board, or create one.</p>
        </div>
      )}
      {groups.map((group) => (
        <section key={group.name} aria-label={group.name} className="mb-5">
          <h2
            className={`flex gap-2 rounded-lg bg-surface px-2 py-1.5 ${group.name === "Overdue" ? "text-danger" : ""}`}
          >
            {group.name}
            <span className="font-normal text-muted tabular-nums">{group.tasks.length}</span>
          </h2>
          <ul>
            {group.tasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                isSelected={task.key === openTaskKey}
                showsParent
                hidesAssignee
              />
            ))}
          </ul>
        </section>
      ))}
      {taskIds.length === MAX_OWN_TASKS && (
        <p className="text-muted">
          Only {MAX_OWN_TASKS} tasks are shown. Use Search to find the others.
        </p>
      )}
    </div>
  );
}

function NoProjects({ settings }: { settings: Settings }) {
  const newProject = useContext(NewProjectContext);
  const isOwner = settings.role === "owner";

  return (
    <div className="px-6 py-14 text-center text-muted">
      <p className="font-semibold text-ink">
        {isOwner ? "Start with a project" : "No project yet"}
      </p>
      <p>
        {isOwner
          ? "A project holds the tasks for one client."
          : "The owner of this Jejak creates projects. Ask them for one."}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2.5">
        {isOwner && (
          <button type="button" className="btn btn-primary" onClick={newProject}>
            <PlusIcon />
            New project
          </button>
        )}
        <Link to="/day" className="btn">
          Go to the timesheet
        </Link>
      </div>
    </div>
  );
}
