import { acceptInviteSchema } from "@jejak/shared/auth";
import { Hono } from "hono";

import { startSession } from "../lib/session";
import { zValidate } from "../lib/validate";
import { acceptInvite, previewInvite } from "../services/invites";
import { getSettings } from "../services/users";
import type { AppEnv, RouteDeps } from "../types";

export function inviteRoutes(deps: RouteDeps) {
  const { db, now } = deps;

  return new Hono<AppEnv>()
    .get("/:token", async (c) => c.json(await previewInvite(db, c.req.param("token"), now())))
    .post("/:token/accept", zValidate("json", acceptInviteSchema), async (c) => {
      const account = await acceptInvite(db, c.req.param("token"), c.req.valid("json"), now());
      await startSession(c, deps, account);

      return c.json(await getSettings(db, account.userId));
    });
}
