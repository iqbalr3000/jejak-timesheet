import { type Project, projectName } from "@jejak/shared/projects";
import { HIGHEST_PRIORITY } from "@jejak/shared/tasks";
import { isDateString } from "@jejak/shared/time";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";

import { AlertBox } from "@/components/alert-box";
import { NewTaskButton } from "@/components/new-task-button";
import { ProjectDot } from "@/components/project-label";
import { ProjectTime } from "@/components/project-time";
import { SheetPage } from "@/components/sheet-page";
import { TaskBoard, TaskList } from "@/components/task-board";
import { usePeople } from "@/lib/account-queries";
import { errorMessage } from "@/lib/api";
import { useProjects } from "@/lib/project-queries";
import { useLabels, useProjectTasks } from "@/lib/task-queries";
import {
  byUrgency,
  filterTasks,
  labelChoices,
  PRIORITY_NAMES,
  type TaskFilters,
  UNASSIGNED,
} from "@/lib/tasks";

const optionalText = z.string().optional().catch(undefined);
const optionalDate = z.string().refine(isDateString).optional().catch(undefined);

const searchSchema = z.object({
  view: z.enum(["list", "time"]).optional().catch(undefined),
  range: z.enum(["today", "week", "month", "custom"]).optional().catch(undefined),
  from: optionalDate,
  to: optionalDate,
  person: optionalText,
  assignee: optionalText,
  label: optionalText,
  priority: z.int().min(1).max(HIGHEST_PRIORITY).optional().catch(undefined),
  done: z.literal("all").optional().catch(undefined),
});

export const Route = createFileRoute("/_app/projects/$key")({
  validateSearch: searchSchema,
  component: ProjectPage,
});

function ProjectPage() {
  const { key } = Route.useParams();
  const projects = useProjects();
  const project = projects.data?.find((item) => item.key === key.toUpperCase());

  if (project) {
    return <ProjectTasks key={project.id} project={project} projects={projects.data ?? []} />;
  }

  return (
    <SheetPage title="Project">
      {projects.isError && <AlertBox>{errorMessage(projects.error)}</AlertBox>}
      {projects.isPending && <p className="text-muted">Loading…</p>}
      {projects.data && (
        <div className="px-6 py-14 text-center text-muted">
          <p className="font-semibold text-ink">There is no project {key}</p>
          <p className="mb-4">Its short code may have changed.</p>
          <Link to="/projects" className="btn">
            All projects
          </Link>
        </div>
      )}
    </SheetPage>
  );
}

function ProjectTasks({ project, projects }: { project: Project; projects: Project[] }) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const isList = search.view === "list";
  const isTime = search.view === "time";
  const isArchived = project.archivedAt !== null;
  const setSearch = (patch: Partial<typeof search>) =>
    void navigate({ search: (current) => ({ ...current, ...patch }), replace: true });

  return (
    <SheetPage
      width="full"
      title={
        <>
          <ProjectDot projects={projects} projectId={project.id} />
          <span className="min-w-0 truncate">{projectName(project, projects)}</span>
          {isArchived && <span className="chip">Archived</span>}
        </>
      }
      tabs={
        <nav aria-label="Project views" className="flex gap-0.5">
          {[
            { label: "Board", view: undefined },
            { label: "List", view: "list" as const },
            { label: "Time", view: "time" as const },
          ].map(({ label, view }) => (
            <Link
              key={label}
              from={Route.fullPath}
              to="."
              search={(current) => ({ ...current, view })}
              activeOptions={{ exact: true }}
              className="tab"
            >
              {label}
            </Link>
          ))}
        </nav>
      }
      actions={!isArchived && <NewTaskButton projectId={project.id} />}
      toolbar={!isTime && <Filters filters={search} onChange={setSearch} />}
    >
      {isTime ? (
        <ProjectTime
          project={project}
          search={search}
          onSearch={({ range, from, to, person }) => setSearch({ range, from, to, person })}
        />
      ) : (
        <Tasks
          project={project}
          isList={isList}
          onClearFilters={() =>
            setSearch({ assignee: undefined, label: undefined, priority: undefined })
          }
          onShowAllDone={() => setSearch({ done: "all" })}
        />
      )}
    </SheetPage>
  );
}

type FiltersProps = { filters: TaskFilters; onChange: (filters: TaskFilters) => void };

function Filters({ filters, onChange }: FiltersProps) {
  const people = usePeople().data ?? [];
  const labels = labelChoices(useLabels().data ?? []);
  const { assignee, label, priority } = filters;
  const isFiltered = assignee !== undefined || label !== undefined || priority !== undefined;
  const look = (isOn: boolean) =>
    `min-h-8.5 max-w-42.5 flex-none cursor-pointer rounded-lg border px-1.5 pointer-coarse:min-h-11 pointer-coarse:text-[max(1rem,16px)] ${isOn ? "border-accent bg-accent-soft" : "border-line bg-bg"}`;

  return (
    <fieldset className="flex min-w-0 flex-none gap-1.5 overflow-x-auto px-3.5 pt-2.5 pb-0.5 sm:flex-wrap sm:px-5">
      <legend className="sr-only">Filters</legend>
      <select
        aria-label="Assignee"
        className={look(assignee !== undefined)}
        value={assignee ?? ""}
        onChange={(event) => onChange({ assignee: event.target.value || undefined })}
      >
        <option value="">Anyone</option>
        <option value={UNASSIGNED}>Unassigned</option>
        {people.map((person) => (
          <option key={person.id} value={person.id}>
            {person.name || person.email || "Someone"}
          </option>
        ))}
      </select>
      <select
        aria-label="Label"
        className={look(label !== undefined)}
        value={label ?? ""}
        onChange={(event) => onChange({ label: event.target.value || undefined })}
      >
        <option value="">Any label</option>
        {labels.map((item) => (
          <option key={item}>{item}</option>
        ))}
      </select>
      <select
        aria-label="Priority"
        className={look(priority !== undefined)}
        value={priority ?? ""}
        onChange={(event) => onChange({ priority: Number(event.target.value) || undefined })}
      >
        <option value="">Any priority</option>
        {[4, 3, 2, 1].map((item) => (
          <option key={item} value={item}>
            {PRIORITY_NAMES[item]}
          </option>
        ))}
      </select>
      {isFiltered && (
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => onChange({ assignee: undefined, label: undefined, priority: undefined })}
        >
          Clear
        </button>
      )}
    </fieldset>
  );
}

type TasksProps = {
  project: Project;
  isList: boolean;
  onClearFilters: () => void;
  onShowAllDone: () => void;
};

function Tasks({ project, isList, onClearFilters, onShowAllDone }: TasksProps) {
  const { task: selectedKey, done = "recent", ...filters } = Route.useSearch();
  const loaded = useProjectTasks(project.id, done);
  const projects = useProjects().data ?? [];

  if (loaded.isError && !loaded.data) {
    return <AlertBox>{errorMessage(loaded.error)}</AlertBox>;
  }

  if (!loaded.data) {
    return <p className="text-muted">Loading…</p>;
  }

  const { tasks, hiddenDoneCount } = loaded.data;
  const shown = filterTasks(tasks, filters).sort(byUrgency);

  if (tasks.length > 0 && shown.length === 0) {
    return (
      <div className="px-6 py-14 text-center text-muted">
        <p className="mb-4 font-semibold text-ink">No tasks match these filters</p>
        <button type="button" className="btn" onClick={onClearFilters}>
          Clear filters
        </button>
      </div>
    );
  }

  const View = isList ? TaskList : TaskBoard;

  if (tasks.length === 0 && hiddenDoneCount === 0) {
    return (
      <div className="px-6 py-14 text-center text-muted">
        <p className="font-semibold text-ink">No tasks in {projectName(project, projects)} yet</p>
        <p className="mb-4">Add a feature, then split it into subtasks.</p>
        {project.archivedAt === null && <NewTaskButton projectId={project.id} />}
      </div>
    );
  }

  return (
    <>
      {tasks.length === 0 && (
        <p className="px-6 py-10 text-center font-semibold text-ink">No open tasks</p>
      )}
      <View
        projectId={project.id}
        tasks={shown}
        hiddenDoneCount={hiddenDoneCount}
        showsAllDone={done === "all"}
        selectedKey={selectedKey}
        isArchived={project.archivedAt !== null}
        onShowAllDone={onShowAllDone}
      />
    </>
  );
}
