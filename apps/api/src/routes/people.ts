import { Hono } from "hono";

import { listPeople } from "../services/people";
import type { AppEnv, RouteDeps } from "../types";

export function peopleRoutes({ db }: RouteDeps) {
  return new Hono<AppEnv>().get("/", async (c) => c.json(await listPeople(db, c.get("role"))));
}
