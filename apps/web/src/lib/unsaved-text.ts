import { errorMessage } from "./api";

export type KeptText = { text: string; problem?: string; savingText?: string };

export type SaveResult =
  { outcome: "saved" } | { outcome: "unchanged" } | { outcome: "failed"; problem: string };

type SaveRules = {
  saved: string;
  validate: (text: string) => string | undefined;
  save: (text: string) => Promise<unknown>;
};

export const TIMER_NOTE = "timer-note";

const texts = new Map<string, KeptText>();
const listeners = new Set<() => void>();

function announce(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeToTexts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function keptText(id: string): KeptText | undefined {
  return texts.get(id);
}

export function unsavedText(id: string): string | null {
  return texts.get(id)?.text ?? null;
}

function changeKept(id: string, patch: Partial<KeptText>): void {
  const current = texts.get(id);

  if (current) {
    texts.set(id, { ...current, ...patch });
    announce();
  }
}

export function keepText(id: string, text: string): void {
  texts.set(id, { savingText: texts.get(id)?.savingText, text });
  announce();
}

export function dropText(id: string, savedText?: string): void {
  if (savedText === undefined || unsavedText(id) === savedText) {
    texts.delete(id);
    announce();
  }
}

export function forgetUnsavedTexts(): void {
  texts.clear();
  announce();
}

type SendRules = {
  validate: SaveRules["validate"];
  send: SaveRules["save"];
};

export async function sendKeptText(id: string, { validate, send }: SendRules): Promise<SaveResult> {
  if (texts.get(id)?.savingText !== undefined) {
    return { outcome: "unchanged" };
  }

  return saveKeptText(id, { saved: "", validate, save: send });
}

export async function saveKeptText(
  id: string,
  { saved, validate, save }: SaveRules,
): Promise<SaveResult> {
  const kept = texts.get(id);

  if (!kept || kept.savingText === kept.text) {
    return { outcome: "unchanged" };
  }

  const { text } = kept;

  if (text.trim() === saved) {
    dropText(id, text);
    return { outcome: "unchanged" };
  }

  const refusal = validate(text);

  if (refusal) {
    changeKept(id, { problem: refusal });
    return { outcome: "failed", problem: refusal };
  }

  changeKept(id, { savingText: text, problem: undefined });

  try {
    await save(text.trim());
    dropText(id, text);
    return { outcome: "saved" };
  } catch (error) {
    const problem = errorMessage(error);

    if (unsavedText(id) === text) {
      changeKept(id, { problem });
    }

    return { outcome: "failed", problem };
  } finally {
    if (texts.get(id)?.savingText === text) {
      changeKept(id, { savingText: undefined });
    }
  }
}
