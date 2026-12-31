import { createEntrySchema, entriesQuerySchema, patchEntrySchema } from "@jejak/shared/entries";
import { Hono } from "hono";

import { idParam } from "../lib/id-param";
import { zValidate } from "../lib/validate";
import {
  createEntry,
  deleteEntry,
  listEntryRows,
  patchEntry,
  toEntries,
} from "../services/entries";
import { getSettings } from "../services/users";
import type { AppEnv, RouteDeps } from "../types";

const entryId = idParam("Entry not found");

export function entryRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>()
    .get("/", zValidate("query", entriesQuerySchema), async (c) => {
      const userId = c.get("userId");
      const { timezone } = await getSettings(db, userId);
      const rows = await listEntryRows(db, userId, timezone, c.req.valid("query"));

      return c.json(await toEntries(db, rows));
    })
    .post("/", zValidate("json", createEntrySchema), async (c) =>
      c.json(await createEntry(db, c.get("userId"), c.req.valid("json")), 201),
    )
    .patch("/:id", entryId, zValidate("json", patchEntrySchema), async (c) =>
      c.json(
        await patchEntry(db, c.get("userId"), c.req.valid("param").id, c.req.valid("json"), now()),
      ),
    )
    .delete("/:id", entryId, async (c) => {
      await deleteEntry(db, c.get("userId"), c.req.valid("param").id);
      return c.body(null, 204);
    });
}
