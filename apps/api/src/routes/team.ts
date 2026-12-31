import { createInviteSchema, personPatchSchema } from "@jejak/shared/auth";
import { Hono } from "hono";

import { browserSessionOnly, ownerOnly } from "../lib/access";
import { idParam } from "../lib/id-param";
import { zValidate } from "../lib/validate";
import {
  createInvite,
  createResetLink,
  listPendingInvites,
  revokeInvite,
} from "../services/invites";
import { setPersonActive } from "../services/people";
import type { AppEnv, RouteDeps } from "../types";

const inviteId = idParam("Invite not found");
const personId = idParam("Person not found");

export function teamRoutes(deps: RouteDeps) {
  const { db, now } = deps;

  return new Hono<AppEnv>()
    .use(browserSessionOnly, ownerOnly)
    .get("/invites", async (c) => c.json(await listPendingInvites(db, now())))
    .post("/invites", zValidate("json", createInviteSchema), async (c) =>
      c.json(await createInvite(deps, c.req.valid("json").email, c.get("userId")), 201),
    )
    .delete("/invites/:id", inviteId, async (c) => {
      await revokeInvite(db, c.req.valid("param").id);
      return c.body(null, 204);
    })
    .post("/people/:id/reset-link", personId, async (c) =>
      c.json(await createResetLink(deps, c.req.valid("param").id, c.get("userId")), 201),
    )
    .patch("/people/:id", personId, zValidate("json", personPatchSchema), async (c) =>
      c.json(
        await setPersonActive(
          db,
          {
            personId: c.req.valid("param").id,
            isActive: c.req.valid("json").isActive,
            changedBy: c.get("userId"),
          },
          now(),
        ),
      ),
    );
}
