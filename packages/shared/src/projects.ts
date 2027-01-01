import { z } from "zod";

export const MAX_PROJECT_NAME_LENGTH = 100;
export const MAX_CLIENT_NAME_LENGTH = 100;
export const MAX_PROJECT_KEY_LENGTH = 5;

const SUGGESTED_KEY_LENGTH = 4;

const projectNameInput = z
  .string()
  .trim()
  .min(1, { error: "Enter a name." })
  .max(MAX_PROJECT_NAME_LENGTH, { error: `Use at most ${MAX_PROJECT_NAME_LENGTH} characters.` });

const projectKeyInput = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9]{1,4}$/, {
    error: "Use 2 to 5 letters or digits, starting with a letter.",
  });

const clientNameInput = z
  .string()
  .trim()
  .max(MAX_CLIENT_NAME_LENGTH, { error: `Use at most ${MAX_CLIENT_NAME_LENGTH} characters.` });

export const createProjectSchema = z
  .object({
    key: projectKeyInput,
    name: projectNameInput,
    client: clientNameInput.optional(),
    includeExistingEntries: z.boolean().optional(),
  })
  .strict();

export const patchProjectSchema = z
  .object({
    key: projectKeyInput,
    name: projectNameInput,
    client: clientNameInput,
    archived: z.boolean(),
  })
  .partial()
  .strict();

export const patchClientSchema = z
  .object({ name: clientNameInput.min(1, { error: "Enter a name." }) })
  .strict();

export type CreateProjectInput = z.output<typeof createProjectSchema>;
export type PatchProjectInput = z.output<typeof patchProjectSchema>;

export const clientSchema = z.object({ id: z.string(), name: z.string() });
export type Client = z.infer<typeof clientSchema>;

export const projectSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  client: clientSchema.nullable(),
  archivedAt: z.string().nullable(),
});
export type Project = z.infer<typeof projectSchema>;

export const unassignedEntriesSchema = z.object({ count: z.number() });

export function projectName({ id, key, name }: Project, projects: Project[]): string {
  const isShared = projects.some((other) => other.id !== id && other.name === name);
  return isShared ? `${name} (${key})` : name;
}

export function withProjectNames<Entry extends { projectId: string | null }>(
  entries: Entry[],
  projects: Project[],
): (Entry & { project: string | null })[] {
  const names = new Map(projects.map((project) => [project.id, projectName(project, projects)]));

  return entries.map((entry) => ({
    ...entry,
    project: entry.projectId ? (names.get(entry.projectId) ?? null) : null,
  }));
}

export function suggestProjectKey(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/^\d+/, "")
    .slice(0, SUGGESTED_KEY_LENGTH);
}
