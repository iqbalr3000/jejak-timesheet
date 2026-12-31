import { z } from "zod";

const TASK_KEY_PATTERN = /^([A-Z][A-Z0-9]{1,4})-([1-9]\d{0,8})$/i;

export type TaskKeyParts = { projectKey: string; number: number };

export function parseTaskKey(value: string): TaskKeyParts | null {
  const [, projectKey, number] = TASK_KEY_PATTERN.exec(value) ?? [];

  return projectKey && number
    ? { projectKey: projectKey.toUpperCase(), number: Number(number) }
    : null;
}

export function taskKey(projectKey: string, number: number): string {
  return `${projectKey}-${number}`;
}

export const taskRefInput = z.union([z.uuid(), z.string().trim().regex(TASK_KEY_PATTERN)], {
  error: "must be a task's id or number, such as SHOP-12",
});
