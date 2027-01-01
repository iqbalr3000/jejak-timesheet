import { beforeQuerySchema, createCommentSchema, markReadSchema } from "@jejak/shared/task-events";
import {
  createSubtasksSchema,
  createTaskSchema,
  openTasksQuerySchema,
  patchTaskSchema,
  projectTasksQuerySchema,
  searchQuerySchema,
  undoCreateSchema,
  undoStatusSchema,
} from "@jejak/shared/tasks";
import { Hono } from "hono";

import { idParam, taskRefParam } from "../lib/id-param";
import { zValidate } from "../lib/validate";
import { searchEverything, searchOpenTasks } from "../services/search";
import { addComment, getInbox, listTaskEvents, markRead } from "../services/task-events";
import {
  createSubtasks,
  createTask,
  deleteTask,
  getTask,
  listLabels,
  listOwnOpenTasks,
  listProjectTasks,
  patchTask,
  undoCreate,
  undoStatusChanges,
} from "../services/tasks";
import type { AppEnv, RouteDeps } from "../types";

const projectId = idParam("Project not found");
const taskRef = taskRefParam("Task not found");

export function projectTaskRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>()
    .get("/:id/tasks", projectId, zValidate("query", projectTasksQuerySchema), async (c) =>
      c.json(await listProjectTasks(db, c.req.valid("param").id, c.req.valid("query").done, now())),
    )
    .post("/:id/tasks", projectId, zValidate("json", createTaskSchema), async (c) =>
      c.json(await createTask(db, c.var, c.req.valid("param").id, c.req.valid("json"), now()), 201),
    );
}

export function taskRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>()
    .get("/", zValidate("query", openTasksQuerySchema), async (c) => {
      const query = c.req.valid("query");
      const userId = c.get("userId");

      return c.json(
        "q" in query
          ? await searchOpenTasks(db, userId, query.q, now())
          : await listOwnOpenTasks(db, userId, now()),
      );
    })
    .get("/labels", async (c) => c.json(await listLabels(db)))
    .post("/undo-status", zValidate("json", undoStatusSchema), async (c) => {
      await undoStatusChanges(db, c.var, c.req.valid("json"), now());
      return c.body(null, 204);
    })
    .post("/undo-create", zValidate("json", undoCreateSchema), async (c) => {
      await undoCreate(db, c.var, c.req.valid("json"), now());
      return c.body(null, 204);
    })
    .get("/:id", taskRef, async (c) =>
      c.json(await getTask(db, c.req.valid("param").id, c.var, now())),
    )
    .patch("/:id", taskRef, zValidate("json", patchTaskSchema), async (c) =>
      c.json(await patchTask(db, c.var, c.req.valid("param").id, c.req.valid("json"), now())),
    )
    .delete("/:id", taskRef, async (c) => {
      await deleteTask(db, c.var, c.req.valid("param").id, now());
      return c.body(null, 204);
    })
    .get("/:id/events", taskRef, zValidate("query", beforeQuerySchema), async (c) =>
      c.json(await listTaskEvents(db, c.req.valid("param").id, c.req.valid("query").before)),
    )
    .post("/:id/comments", taskRef, zValidate("json", createCommentSchema), async (c) =>
      c.json(
        await addComment(db, c.var, c.req.valid("param").id, c.req.valid("json").body, now()),
        201,
      ),
    )
    .post("/:id/subtasks", taskRef, zValidate("json", createSubtasksSchema), async (c) =>
      c.json(
        await createSubtasks(
          db,
          c.var,
          c.req.valid("param").id,
          c.req.valid("json").subtasks,
          now(),
        ),
        201,
      ),
    );
}

export function inboxRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>()
    .get("/", zValidate("query", beforeQuerySchema), async (c) =>
      c.json(await getInbox(db, c.get("userId"), c.req.valid("query").before)),
    )
    .post("/read", zValidate("json", markReadSchema), async (c) => {
      await markRead(db, c.get("userId"), c.req.valid("json"), now());
      return c.body(null, 204);
    });
}

export function searchRoutes({ db, now }: RouteDeps) {
  return new Hono<AppEnv>().get("/", zValidate("query", searchQuerySchema), async (c) =>
    c.json(await searchEverything(db, c.req.valid("query").q, now())),
  );
}
