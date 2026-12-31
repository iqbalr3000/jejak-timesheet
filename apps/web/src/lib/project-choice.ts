import { useState } from "react";

import { useProjects } from "./project-queries";
import { openProjectId, startingProjectId } from "./projects";

const LAST_PROJECT_KEY = "jejak.lastProject";

function readLastProject(): string | null {
  try {
    return localStorage.getItem(LAST_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function rememberProject(projectId: string | null): void {
  try {
    localStorage.setItem(LAST_PROJECT_KEY, projectId ?? "");
  } catch {
    // Storage can be unavailable (private mode); forms then start without a project.
  }
}

export function useProjectChoice() {
  const projects = useProjects().data ?? [];
  const [lastUsed] = useState(readLastProject);
  const [picked, setPicked] = useState<{ projectId: string | null }>();
  const projectId = picked
    ? openProjectId(projects, picked.projectId)
    : startingProjectId(projects, lastUsed);
  const pickProject = (next: string | null) => setPicked({ projectId: next });

  return { projectId, pickProject };
}
