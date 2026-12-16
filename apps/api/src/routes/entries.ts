import { createEntrySchema, dateRangeSchema, patchEntrySchema } from "@jejak/shared/entries";
import { AppError } from "@jejak/shared/errors";
import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";

import { zValidate } from "../lib/validate";
import { createEntry, deleteEntry, listEntryRows, patchEntry, toEntry } from "../services/entries";
import { getSettings } from "../services/users";
import type { AppEnv, RouteDeps } from "../types";

const entryId = validator("param", (params: Record<string, string>) => {
  const id = z.uuid().safeParse(params.id);

  if (!id.success) {
    throw new AppError("not_found", 404, "Entry not found");
  }

  return { id: id.data };
});

export function entryRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>()
    .get("/", zValidate("query", dateRangeSchema), async (c) => {
      const userId = c.get("userId");
      const { timezone } = await getSettings(db, userId);
      const rows = await listEntryRows(db, userId, timezone, c.req.valid("query"));

      return c.json(rows.map(toEntry));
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
