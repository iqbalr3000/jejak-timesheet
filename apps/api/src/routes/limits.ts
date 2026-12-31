import { AppError } from "@jejak/shared/errors";
import { setLimitSchema } from "@jejak/shared/limits";
import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";

import { browserSessionOnly, ownerOnly } from "../lib/access";
import { zValidate } from "../lib/validate";
import { listLimits, removeLimit, setLimit } from "../services/limits";
import type { AppEnv, RouteDeps } from "../types";

const limitKey = validator("param", (params: Record<string, string>) => {
  const key = z
    .object({ id: z.uuid(), clientId: z.uuid() })
    .transform(({ id, clientId }) => ({ userId: id, clientId }))
    .safeParse(params);

  if (!key.success) {
    throw new AppError("not_found", 404, "Limit not found");
  }

  return key.data;
});

export function limitRoutes({ db }: RouteDeps) {
  return new Hono<AppEnv>().get("/", async (c) =>
    c.json(await listLimits(db, { userId: c.get("userId"), role: c.get("role") })),
  );
}

export function personLimitRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>()
    .use("/:id/limits/*", browserSessionOnly, ownerOnly)
    .put("/:id/limits/:clientId", limitKey, zValidate("json", setLimitSchema), async (c) =>
      c.json(await setLimit(db, c.req.valid("param"), c.req.valid("json").dailyMinutes, now())),
    )
    .delete("/:id/limits/:clientId", limitKey, async (c) => {
      await removeLimit(db, c.req.valid("param"), now());
      return c.body(null, 204);
    });
}
