import { type EntryFilter, NO_PROJECT } from "@jejak/shared/entries";
import { type Client, type Project, projectName } from "@jejak/shared/projects";

const DOT_COLORS = [
  "bg-blue-500",
  "bg-orange-600",
  "bg-purple-500",
  "bg-teal-600",
  "bg-pink-500",
  "bg-yellow-700",
  "bg-indigo-500",
  "bg-lime-700",
];

export function projectDotColor(projects: Project[], projectId: string): string {
  const position = Math.max(
    0,
    projects.findIndex((project) => project.id === projectId),
  );

  return DOT_COLORS[position % DOT_COLORS.length] ?? "bg-muted";
}

export function openProjectId(projects: Project[], projectId: string | null): string | null {
  const project = projects.find((item) => item.id === projectId);
  return project && !project.archivedAt ? project.id : null;
}

export function startingProjectId(projects: Project[], lastUsedId: string | null): string | null {
  const [first, ...others] = projects.filter((project) => !project.archivedAt);

  return first && others.length === 0 ? first.id : openProjectId(projects, lastUsedId);
}

export function clientsOf(projects: Project[]): Client[] {
  const byId = new Map(
    projects.flatMap(({ client }) => (client ? [[client.id, client] as const] : [])),
  );

  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export type ProjectGroup = { client: Client | null; projects: Project[] };

export function groupByClient(projects: Project[]): ProjectGroup[] {
  const groups: ProjectGroup[] = clientsOf(projects).map((client) => ({
    client,
    projects: projects.filter((project) => project.client?.id === client.id),
  }));
  const withoutClient = projects.filter((project) => !project.client);

  return withoutClient.length > 0 ? [...groups, { client: null, projects: withoutClient }] : groups;
}

export function knownFilter(
  projects: Project[],
  { project, client }: EntryFilter,
): EntryFilter | null {
  if (project !== undefined) {
    const isKnown = project === NO_PROJECT || projects.some((item) => item.id === project);
    return isKnown ? { project } : null;
  }

  if (client !== undefined) {
    return projects.some((item) => item.client?.id === client) ? { client } : null;
  }

  return {};
}

export function reportSubject(projects: Project[], filter: EntryFilter): string[] {
  const project = projects.find((item) => item.id === filter.project);
  const client = filter.client
    ? clientsOf(projects).find((item) => item.id === filter.client)
    : project?.client;

  return [project && projectName(project, projects), client && `for ${client.name}`].filter(
    (part) => part !== undefined && part !== null,
  );
}
