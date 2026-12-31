import { createProjectSchema, patchClientSchema, patchProjectSchema } from "@jejak/shared/projects";
import { Hono } from "hono";

import { ownerOnly } from "../lib/access";
import { idParam } from "../lib/id-param";
import { zValidate } from "../lib/validate";
import {
  countEntriesWithoutProject,
  createProject,
  listProjects,
  patchProject,
  renameClient,
} from "../services/projects";
import type { AppEnv, RouteDeps } from "../types";

const projectId = idParam("Project not found");
const clientId = idParam("Client not found");

export function projectRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>()
    .get("/", async (c) => c.json(await listProjects(db)))
    .post("/", ownerOnly, zValidate("json", createProjectSchema), async (c) =>
      c.json(await createProject(db, c.get("userId"), c.req.valid("json")), 201),
    )
    .get("/unassigned-entries", async (c) =>
      c.json({ count: await countEntriesWithoutProject(db, c.get("userId")) }),
    )
    .patch("/:id", ownerOnly, projectId, zValidate("json", patchProjectSchema), async (c) =>
      c.json(await patchProject(db, c.req.valid("param").id, c.req.valid("json"), now())),
    );
}

export function clientRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>().patch(
    "/:id",
    ownerOnly,
    clientId,
    zValidate("json", patchClientSchema),
    async (c) =>
      c.json(await renameClient(db, c.req.valid("param").id, c.req.valid("json").name, now())),
  );
}
