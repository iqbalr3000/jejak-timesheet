import { type Project, projectName } from "@jejak/shared/projects";

import { useProjects } from "@/lib/project-queries";
import { projectDotColor } from "@/lib/projects";

export function ProjectDot({ projects, projectId }: { projects: Project[]; projectId: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block size-2.25 flex-none rounded-[3px] ${projectDotColor(projects, projectId)}`}
    />
  );
}

type LabelProps = { projectId: string | null; taskKey?: string | null };

export function ProjectLabel({ projectId, taskKey }: LabelProps) {
  const projects = useProjects().data ?? [];
  const project = projects.find((item) => item.id === projectId);

  if (!project) {
    return null;
  }

  const name = projectName(project, projects);

  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 text-sm text-muted">
      <ProjectDot projects={projects} projectId={project.id} />
      <span className="min-w-0 truncate" title={name}>
        {name}
        {taskKey && `, ${taskKey}`}
      </span>
    </span>
  );
}
