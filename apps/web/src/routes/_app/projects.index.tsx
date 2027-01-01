import { type Project, projectName } from "@jejak/shared/projects";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { AlertBox } from "@/components/alert-box";
import { PlusIcon } from "@/components/icons";
import { ProjectDialog, type ProjectDialogMode } from "@/components/project-dialog";
import { ProjectDot } from "@/components/project-label";
import { SheetPage } from "@/components/sheet-page";
import { useToast } from "@/components/toast";
import { errorMessage } from "@/lib/api";
import { usePatchProject, useProjects } from "@/lib/project-queries";
import { useSettings } from "@/lib/queries";

export const Route = createFileRoute("/_app/projects/")({
  component: ProjectsPage,
});

function ProjectsPage() {
  const isOwner = useSettings().data?.role === "owner";
  const [dialog, setDialog] = useState<ProjectDialogMode | null>(null);

  return (
    <SheetPage
      title="Projects"
      actions={
        isOwner && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setDialog({ kind: "create" })}
          >
            <PlusIcon />
            New project
          </button>
        )
      }
    >
      <ProjectLists isOwner={isOwner} onEdit={(project) => setDialog({ kind: "edit", project })} />
      <ProjectDialog mode={dialog} onClose={() => setDialog(null)} />
    </SheetPage>
  );
}

type ListProps = { isOwner: boolean; onEdit: (project: Project) => void };

function ProjectLists({ isOwner, onEdit }: ListProps) {
  const projects = useProjects();

  if (projects.isError && !projects.data) {
    return <AlertBox>{errorMessage(projects.error)}</AlertBox>;
  }

  if (!projects.data) {
    return <p className="text-muted">Loading…</p>;
  }

  const all = projects.data;
  const open = all.filter((project) => !project.archivedAt);
  const archived = all.filter((project) => project.archivedAt);

  const listOf = (items: Project[]) => (
    <ul className="border-t border-line">
      {items.map((project) => (
        <ProjectRow
          key={project.id}
          project={project}
          projects={all}
          isOwner={isOwner}
          onEdit={onEdit}
        />
      ))}
    </ul>
  );

  return (
    <>
      {open.length > 0 ? (
        listOf(open)
      ) : (
        <div className="px-6 py-14 text-center text-muted">
          <p className="font-semibold text-ink">No open projects</p>
          <p>
            {isOwner
              ? "Create one to plan its tasks and report on its hours."
              : "The owner of this Jejak can create one."}
          </p>
        </div>
      )}
      {archived.length > 0 && (
        <section aria-labelledby="archived-title" className="mt-10">
          <h2 id="archived-title" className="mb-3 text-xl">
            Archived
          </h2>
          {listOf(archived)}
        </section>
      )}
    </>
  );
}

function ProjectRow({
  project,
  projects,
  isOwner,
  onEdit,
}: ListProps & { project: Project; projects: Project[] }) {
  const patch = usePatchProject();
  const toast = useToast();
  const name = projectName(project, projects);

  // The row moves to the other list before this is done, which would drop callbacks given to mutate.
  const setArchived = (archived: boolean): void =>
    void patch
      .mutateAsync({ id: project.id, patch: { archived } })
      .then(() =>
        toast({
          message: archived ? `Archived ${name}` : `Restored ${name}`,
          undo: archived ? () => setArchived(false) : undefined,
        }),
      )
      .catch((error: unknown) =>
        toast({ message: `${name} wasn't changed. ${errorMessage(error)}` }),
      );

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-3">
      <ProjectDot projects={projects} projectId={project.id} />
      <div className="min-w-0 flex-[1_1_220px]">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          <Link
            to="/projects/$key"
            params={{ key: project.key }}
            className="wrap-anywhere hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center"
          >
            {project.name}
          </Link>
          <span className="chip">{project.key}</span>
        </p>
        <p className="text-sm text-muted wrap-anywhere">{project.client?.name ?? "No client"}</p>
      </div>
      {isOwner && (
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            className="btn btn-ghost"
            aria-label={`Edit ${name}`}
            onClick={() => onEdit(project)}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            aria-label={`${project.archivedAt ? "Restore" : "Archive"} ${name}`}
            onClick={() => setArchived(!project.archivedAt)}
            disabled={patch.isPending}
          >
            {project.archivedAt ? "Restore" : "Archive"}
          </button>
        </div>
      )}
    </li>
  );
}
