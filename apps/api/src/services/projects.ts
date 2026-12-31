import { clients, type Database, entries, projects, type Transaction } from "@jejak/db";
import { AppError } from "@jejak/shared/errors";
import type {
  Client,
  CreateProjectInput,
  PatchProjectInput,
  Project,
} from "@jejak/shared/projects";
import { and, asc, count, eq, isNull, sql } from "drizzle-orm";

import { isPgViolation, PG_UNIQUE_VIOLATION } from "../lib/pg-error";
import { copyTargetToFirstClient } from "./limits";

// Arbitrary constant, distinct from the migration and setup locks, so only one project and one
// client are the first.
const PROJECT_SETUP_LOCK_KEY = 7_302_118_467n;

type Executor = Database | Transaction;

function selectProjects(db: Executor) {
  return db
    .select({
      id: projects.id,
      key: projects.key,
      name: projects.name,
      client: { id: clients.id, name: clients.name },
      archivedAt: projects.archivedAt,
    })
    .from(projects)
    .leftJoin(clients, eq(clients.id, projects.clientId))
    .$dynamic();
}

type ProjectWithClient = Awaited<ReturnType<typeof selectProjects>>[number];

function toProject(row: ProjectWithClient): Project {
  return { ...row, archivedAt: row.archivedAt?.toISOString() ?? null };
}

export async function listProjects(db: Database): Promise<Project[]> {
  const rows = await selectProjects(db).orderBy(asc(projects.createdAt), asc(projects.id));
  return rows.map(toProject);
}

async function getProject(db: Executor, id: string): Promise<Project> {
  const [row] = await selectProjects(db).where(eq(projects.id, id));

  if (!row) {
    throw new AppError("not_found", 404, "Project not found");
  }

  return toProject(row);
}

export async function assertProjectAcceptsTime(db: Executor, projectId: string): Promise<void> {
  const [project] = await db
    .select({ archivedAt: projects.archivedAt })
    .from(projects)
    .where(eq(projects.id, projectId));

  if (!project || project.archivedAt) {
    const reason = project ? "is archived" : "doesn't exist";

    throw new AppError("validation_failed", 400, `This project ${reason}`, [
      { path: ["projectId"], message: reason },
    ]);
  }
}

async function lockProjectSetup(tx: Transaction): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${PROJECT_SETUP_LOCK_KEY})`);
}

async function findOrCreateClient(tx: Transaction, name: string): Promise<string | null> {
  if (!name) {
    return null;
  }

  await lockProjectSetup(tx);

  const [created] = await tx
    .insert(clients)
    .values({ name })
    .onConflictDoNothing()
    .returning({ id: clients.id });

  if (created) {
    await copyTargetToFirstClient(tx, created.id);
    return created.id;
  }

  const [existing] = await tx
    .select({ id: clients.id })
    .from(clients)
    .where(eq(sql`lower(${clients.name})`, sql`lower(${name})`));

  if (!existing) {
    throw new AppError("internal", 500, "The client was not saved");
  }

  return existing.id;
}

async function writeOrExplainTakenKey<T>(
  db: Database,
  key: string | undefined,
  write: () => Promise<T>,
): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (!key || !isPgViolation(error, PG_UNIQUE_VIOLATION, "projects_key_unique")) {
      throw error;
    }

    const [holder] = await db
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.key, key));

    throw new AppError(
      "conflict",
      409,
      `${key} is already used by ${holder?.name ?? "another project"}.`,
    );
  }
}

const withoutProject = (userId: string) =>
  and(eq(entries.userId, userId), isNull(entries.projectId));

export async function countEntriesWithoutProject(db: Database, userId: string): Promise<number> {
  const [row] = await db.select({ count: count() }).from(entries).where(withoutProject(userId));
  return row?.count ?? 0;
}

export async function createProject(
  db: Database,
  ownerId: string,
  input: CreateProjectInput,
): Promise<Project> {
  const { key, name, client = "", includeExistingEntries = false } = input;

  return writeOrExplainTakenKey(db, key, () =>
    db.transaction(async (tx) => {
      await lockProjectSetup(tx);

      if (includeExistingEntries) {
        const [existing] = await tx.select({ id: projects.id }).from(projects).limit(1);

        if (existing) {
          throw new AppError(
            "validation_failed",
            400,
            "Existing entries can only be put in the first project",
            [{ path: ["includeExistingEntries"], message: "only for the first project" }],
          );
        }
      }

      const clientId = await findOrCreateClient(tx, client);
      const [created] = await tx
        .insert(projects)
        .values({ key, name, clientId })
        .returning({ id: projects.id });

      if (!created) {
        throw new AppError("internal", 500, "The project was not saved");
      }

      if (includeExistingEntries) {
        await tx.update(entries).set({ projectId: created.id }).where(withoutProject(ownerId));
      }

      return getProject(tx, created.id);
    }),
  );
}

async function assertKeyCanChange(tx: Transaction, id: string, key: string): Promise<void> {
  const [project] = await tx
    .select({ key: projects.key, nextTaskNumber: projects.nextTaskNumber })
    .from(projects)
    .where(eq(projects.id, id))
    .for("no key update");

  if (project && project.key !== key && project.nextTaskNumber > 1) {
    throw new AppError(
      "conflict",
      409,
      `${project.key} can't change any more, because task numbers and links use it.`,
    );
  }
}

export async function patchProject(
  db: Database,
  id: string,
  patch: PatchProjectInput,
  now: Date,
): Promise<Project> {
  const { key, name, client, archived } = patch;

  return writeOrExplainTakenKey(db, key, () =>
    db.transaction(async (tx) => {
      if (key !== undefined) {
        await assertKeyCanChange(tx, id, key);
      }

      const clientId = client === undefined ? undefined : await findOrCreateClient(tx, client);
      const archivedAt = archived
        ? sql`coalesce(${projects.archivedAt}, ${now.toISOString()}::timestamptz)`
        : null;

      await tx
        .update(projects)
        .set({
          key,
          name,
          clientId,
          archivedAt: archived === undefined ? undefined : archivedAt,
          updatedAt: now,
        })
        .where(eq(projects.id, id));

      return getProject(tx, id);
    }),
  );
}

export async function renameClient(
  db: Database,
  id: string,
  name: string,
  now: Date,
): Promise<Client> {
  try {
    const [client] = await db
      .update(clients)
      .set({ name, updatedAt: now })
      .where(eq(clients.id, id))
      .returning({ id: clients.id, name: clients.name });

    if (!client) {
      throw new AppError("not_found", 404, "Client not found");
    }

    return client;
  } catch (error) {
    if (isPgViolation(error, PG_UNIQUE_VIOLATION, "clients_name_unique")) {
      throw new AppError("conflict", 409, `There is already a client named ${name}.`);
    }

    throw error;
  }
}
