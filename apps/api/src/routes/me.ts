import { settingsPatchSchema } from "@jejak/shared/settings";
import { Hono } from "hono";

import { zValidate } from "../lib/validate";
import { getSettings, updateSettings } from "../services/users";
import type { AppEnv, RouteDeps } from "../types";

export function meRoutes({ db }: RouteDeps) {
  return new Hono<AppEnv>()
    .get("/", async (c) => c.json(await getSettings(db, c.get("userId"))))
    .patch("/", zValidate("json", settingsPatchSchema), async (c) =>
      c.json(await updateSettings(db, c.get("userId"), c.req.valid("json"))),
    );
}
