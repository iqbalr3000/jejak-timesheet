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
import { readablePerson } from "../services/people";
import type { AppEnv, RouteDeps } from "../types";

const entryId = idParam("Entry not found");

export function entryRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>()
    .get("/", zValidate("query", entriesQuerySchema), async (c) => {
      const { person, ...query } = c.req.valid("query");
      const viewer = { userId: c.get("userId"), role: c.get("role") };
      const rows = await listEntryRows(db, await readablePerson(db, viewer, person), query);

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
