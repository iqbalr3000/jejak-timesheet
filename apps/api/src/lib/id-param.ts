import { AppError } from "@jejak/shared/errors";
import { taskRefInput } from "@jejak/shared/task-ref";
import { validator } from "hono/validator";
import { z } from "zod";

function matchingParam(schema: z.ZodType<string>, notFoundMessage: string) {
  return validator("param", (params: Record<string, string>) => {
    const id = schema.safeParse(params.id);

    if (!id.success) {
      throw new AppError("not_found", 404, notFoundMessage);
    }

    return { id: id.data };
  });
}

export function idParam(notFoundMessage: string) {
  return matchingParam(z.uuid(), notFoundMessage);
}

export function taskRefParam(notFoundMessage: string) {
  return matchingParam(taskRefInput, notFoundMessage);
}
