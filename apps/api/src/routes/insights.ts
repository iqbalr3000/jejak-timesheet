import { dateRangeSchema, entriesQuerySchema, titlesQuerySchema } from "@jejak/shared/entries";
import { withProjectNames } from "@jejak/shared/projects";
import { buildReport, reportToCsv } from "@jejak/shared/report";
import { minutesByDay } from "@jejak/shared/time";
import { Hono } from "hono";

import { zValidate } from "../lib/validate";
import { listEntryRows, listTitles } from "../services/entries";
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
      const { timezone } = await getSettings(db, userId);
      const rows = await listEntryRows(db, userId, timezone, c.req.valid("query"));
      const totals = minutesByDay(rows, timezone, now());

      return c.json([...totals].map(([date, minutes]) => ({ date, minutes })));
    })
    .get("/reports/entries.csv", zValidate("query", entriesQuerySchema), async (c) => {
      const userId = c.get("userId");
      const query = c.req.valid("query");
      const { timezone } = await getSettings(db, userId);
      const [rows, projects] = await Promise.all([
        listEntryRows(db, userId, timezone, query),
        listProjects(db),
      ]);
      const csv = reportToCsv(buildReport(withProjectNames(rows, projects), timezone));

      return c.body(csv, 200, {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="jejak-${query.from}-to-${query.to}.csv"`,
      });
    });
}
