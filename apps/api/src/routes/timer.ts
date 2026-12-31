import { timerResumeSchema, timerStartSchema, timerStopSchema } from "@jejak/shared/entries";
import { undoStartSchema } from "@jejak/shared/tasks";
import { Hono } from "hono";

import { zValidate } from "../lib/validate";
import { getRunningEntry, resumeTimer, startTimer, stopTimer } from "../services/entries";
import { undoTimerStart } from "../services/tasks";
import type { AppEnv, RouteDeps } from "../types";

export function timerRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>()
    .get("/", async (c) => c.json(await getRunningEntry(db, c.get("userId"))))
    .post("/start", zValidate("json", timerStartSchema), async (c) =>
      c.json(await startTimer(db, c.get("userId"), c.req.valid("json"), now()), 201),
    )
    .post("/stop", zValidate("json", timerStopSchema), async (c) =>
      c.json(await stopTimer(db, c.get("userId"), c.req.valid("json").endedAt, now())),
    )
    .post("/resume", zValidate("json", timerResumeSchema), async (c) =>
      c.json(await resumeTimer(db, c.get("userId"), c.req.valid("json").entryId, now())),
    )
    .post("/undo-start", zValidate("json", undoStartSchema), async (c) =>
      c.json(await undoTimerStart(db, c.get("userId"), c.req.valid("json"), now())),
    );
}
