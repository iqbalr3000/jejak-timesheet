import { dayOffParamSchema, markDayOffSchema } from "@jejak/shared/days-off";
import { dateRangeSchema } from "@jejak/shared/entries";
import { Hono } from "hono";

import { zValidate } from "../lib/validate";
import { listDaysOff, markDayOff, removeDayOff } from "../services/days-off";
import type { AppEnv, RouteDeps } from "../types";

export function dayOffRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>()
    .get("/", zValidate("query", dateRangeSchema), async (c) =>
      c.json(await listDaysOff(db, c.get("userId"), c.req.valid("query"))),
    )
    .put(
      "/:date",
      zValidate("param", dayOffParamSchema),
      zValidate("json", markDayOffSchema),
      async (c) => {
        const { date } = c.req.valid("param");
        const { reason } = c.req.valid("json");

        return c.json(await markDayOff(db, c.get("userId"), { date, reason }, now()));
      },
    )
    .delete("/:date", zValidate("param", dayOffParamSchema), async (c) => {
      await removeDayOff(db, c.get("userId"), c.req.valid("param").date);
      return c.body(null, 204);
    });
}
