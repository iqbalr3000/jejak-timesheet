import { type Database, projects, tasks } from "@jejak/db";
import type { Project } from "@jejak/shared/projects";
import type { Task } from "@jejak/shared/tasks";
import { and, desc, eq, getTableColumns, ilike, isNull, or, sql } from "drizzle-orm";

import { escapeLike } from "../lib/escape-like";
import { listProjects } from "./projects";
import { describeWithoutSubtasks, findOpenTasks } from "./tasks";

const MAX_RESULTS = 8;

const keyOfTask = sql`(${projects.key} || '-' || ${tasks.number})`;

function matchesTask(query: string) {
  const text = escapeLike(query);
  return or(ilike(tasks.title, `%${text}%`), ilike(keyOfTask, `${text}%`));
}

const exactKeyFirst = (query: string) => sql`(${keyOfTask} = ${query.toUpperCase()}) desc`;

export async function searchOpenTasks(
  db: Database,
  userId: string,
  query: string,
  now: Date,
): Promise<Task[]> {
  const rows = await findOpenTasks(
    db,
    matchesTask(query),
    [
      exactKeyFirst(query),
      sql`(${tasks.assigneeId} is not distinct from ${userId}::uuid) desc`,
      desc(tasks.updatedAt),
    ],
    MAX_RESULTS,
  );

  return describeWithoutSubtasks(db, rows, now);
}

export async function searchEverything(
  db: Database,
  query: string,
  now: Date,
): Promise<{ projects: Project[]; tasks: Task[] }> {
  const [allProjects, rows] = await Promise.all([
    listProjects(db),
    db
      .select(getTableColumns(tasks))
      .from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(and(isNull(projects.archivedAt), matchesTask(query)))
      .orderBy(exactKeyFirst(query), sql`(${tasks.status} = 'done') asc`, desc(tasks.updatedAt))
      .limit(MAX_RESULTS),
  ]);
  const text = query.toLowerCase();
  const matching = allProjects.filter(
    ({ name, key, archivedAt }) =>
      !archivedAt && (name.toLowerCase().includes(text) || key.toLowerCase().startsWith(text)),
  );

  return {
    projects: matching.slice(0, MAX_RESULTS),
    tasks: await describeWithoutSubtasks(db, rows, now),
  };
}
