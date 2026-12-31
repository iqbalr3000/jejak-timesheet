import {
  dateRangeSchema,
  EVERYONE,
  entriesQuerySchema,
  titlesQuerySchema,
} from "@jejak/shared/entries";
import { dayTotals } from "@jejak/shared/limits";
import { withProjectNames } from "@jejak/shared/projects";
import { buildReport, reportToCsv } from "@jejak/shared/report";
import { Hono } from "hono";

import { zValidate } from "../lib/validate";
import { listEntryRows, listTitles } from "../services/entries";
import { listPeople, readablePerson } from "../services/people";
import { listProjects } from "../services/projects";
import { getSettings } from "../services/users";
import type { AppEnv, RouteDeps } from "../types";

export function insightRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>()
    .get("/titles", zValidate("query", titlesQuerySchema), async (c) =>
      c.json(await listTitles(db, c.get("userId"), c.req.valid("query").q)),
    )
    .get("/days", zValidate("query", dateRangeSchema), async (c) => {
      const userId = c.get("userId");
      const [{ timezone }, rows, projects] = await Promise.all([
        getSettings(db, userId),
        listEntryRows(db, userId, c.req.valid("query")),
        listProjects(db),
      ]);
      const clientIds = new Map(projects.map(({ id, client }) => [id, client?.id ?? null]));
      const clientOf = ({ projectId }: { projectId: string | null }) =>
        (projectId && clientIds.get(projectId)) || null;

      return c.json(dayTotals(rows, timezone, clientOf, now()));
    })
    .get("/reports/entries.csv", zValidate("query", entriesQuerySchema), async (c) => {
      const viewer = { userId: c.get("userId"), role: c.get("role") };
      const { person, ...query } = c.req.valid("query");
      const reader = await readablePerson(db, viewer, person);
      const [rows, projects, people] = await Promise.all([
        listEntryRows(db, reader, query),
        listProjects(db),
        listPeople(db, "owner"),
      ]);
      const peopleById = new Map(
        people.map(({ id, name, email, timezone }) => [
          id,
          { name: name || email || "Someone", timeZone: timezone ?? "UTC" },
        ]),
      );
      const isTeam = reader === EVERYONE;
      const source = withProjectNames(rows, projects).map((row) => ({
        ...row,
        person: isTeam ? peopleById.get(row.userId) : undefined,
      }));
      const timeZone = peopleById.get(reader)?.timeZone ?? "UTC";
      const csv = reportToCsv(buildReport(source, timeZone, [], isTeam));

      return c.body(csv, 200, {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="jejak-${query.from}-to-${query.to}.csv"`,
      });
    });
}
