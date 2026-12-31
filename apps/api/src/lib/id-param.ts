import { AppError } from "@jejak/shared/errors";
import { validator } from "hono/validator";
import { z } from "zod";

export function idParam(notFoundMessage: string) {
  return validator("param", (params: Record<string, string>) => {
    const id = z.uuid().safeParse(params.id);

    if (!id.success) {
      throw new AppError("not_found", 404, notFoundMessage);
    }

    return { id: id.data };
  });
}
