import { createApiTokenSchema } from "@jejak/shared/auth";
import { Hono } from "hono";

import { browserSessionOnly } from "../lib/access";
import { idParam } from "../lib/id-param";
import { zValidate } from "../lib/validate";
import { createApiToken, deleteApiToken, listApiTokens } from "../services/api-tokens";
import type { AppEnv, RouteDeps } from "../types";

export function apiTokenRoutes({ db }: RouteDeps) {
  return new Hono<AppEnv>()
    .use(browserSessionOnly)
    .get("/", async (c) => c.json(await listApiTokens(db, c.get("userId"))))
    .post("/", zValidate("json", createApiTokenSchema), async (c) =>
      c.json(await createApiToken(db, c.get("userId"), c.req.valid("json").name), 201),
    )
    .delete("/:id", idParam("Token not found"), async (c) => {
      await deleteApiToken(db, c.get("userId"), c.req.valid("param").id);
      return c.body(null, 204);
    });
}
