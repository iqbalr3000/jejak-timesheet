import { timerStartSchema, timerStopSchema } from "@jejak/shared/entries";
import { Hono } from "hono";

import { zValidate } from "../lib/validate";
import { getRunningEntry, startTimer, stopTimer } from "../services/entries";
import type { AppEnv, RouteDeps } from "../types";

export function timerRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>()
    .get("/", async (c) => c.json(await getRunningEntry(db, c.get("userId"))))
    .post("/start", zValidate("json", timerStartSchema), async (c) =>
      c.json(await startTimer(db, c.get("userId"), c.req.valid("json"), now()), 201),
    )
    .post("/stop", zValidate("json", timerStopSchema), async (c) =>
      c.json(await stopTimer(db, c.get("userId"), c.req.valid("json").endedAt, now())),
    );
}
