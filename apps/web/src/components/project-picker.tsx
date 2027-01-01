import { projectName } from "@jejak/shared/projects";
import { useState } from "react";

import { useProjects } from "@/lib/project-queries";

import { FieldError } from "./field-error";

type Props = {
  id: string;
  projectId: string | null;
  onPick: (projectId: string | null) => void;
  error?: string;
  isCompact?: boolean;
};

export function ProjectPicker({ id, projectId, onPick, error, isCompact = false }: Props) {
  const projects = useProjects().data ?? [];
  const [initialId] = useState(projectId);
  const choices = projects.filter((project) => !project.archivedAt || project.id === initialId);

  if (choices.length === 0) {
    return null;
  }

  const select = (
    <select
      id={id}
      className={isCompact ? "field w-28 flex-none sm:w-44" : "field"}
      value={projectId ?? ""}
      onChange={(event) => onPick(event.target.value || null)}
      aria-label={isCompact ? "Project" : undefined}
      aria-invalid={Boolean(error)}
      aria-describedby={error ? `${id}-error` : undefined}
    >
      <option value="">No project</option>
      {choices.map((project) => (
        <option key={project.id} value={project.id}>
          {projectName(project, projects)}
          {project.archivedAt ? " (archived)" : ""}
        </option>
      ))}
    </select>
  );

  if (isCompact) {
    return select;
  }

  return (
    <div>
      <label htmlFor={id} className="label">
        Project
      </label>
      {select}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
