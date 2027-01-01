import { z } from "zod";

import { errorMessage, hasErrorCode, wasRefused } from "./api";

export type KeptText = {
  text: string;
  base?: string;
  maybeSaved?: string;
  problem?: string;
  hasConflict?: boolean;
  savingText?: string;
};

export type SaveResult =
  { outcome: "saved" } | { outcome: "unchanged" } | { outcome: "failed"; problem: string };

type SaveRules = {
  saved: string;
  validate: (text: string) => string | undefined;
  save: (text: string) => Promise<unknown>;
};

export const TIMER_NOTE = "timer-note";

const ENTRY_NOTE_PREFIX = "entry-note:";

const STORAGE_KEY = "jejak.unsavedTexts";

const storedSchema = z.object({
  owner: z.string().nullable(),
  texts: z.array(
    z.tuple([
      z.string(),
      z.object({
        text: z.string(),
        base: z.string().optional(),
        maybeSaved: z.string().optional(),
        problem: z.string().optional(),
      }),
    ]),
  ),
});

function readStored(): z.infer<typeof storedSchema> {
  try {
    return storedSchema.parse(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? ""));
  } catch {
    return { owner: null, texts: [] };
  }
}

const stored = readStored();
const texts = new Map<string, KeptText>(stored.texts);
const saves = new Map<string, Promise<SaveResult>>();
const listeners = new Set<() => void>();
let owner = stored.owner;

function store(): void {
  const kept = [...texts].map(([id, { text, base, maybeSaved, problem }]) => [
    id,
    { text, base, maybeSaved, problem },
  ]);

  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ owner, texts: kept }));
  } catch {
    // Storage can be full or unavailable; texts then last until the page is reloaded.
  }
}

function announce(): void {
  store();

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

export function keepText(id: string, text: string, base?: string): void {
  const current = texts.get(id);
  texts.set(id, {
    text,
    base: current ? current.base : base,
    maybeSaved: current?.maybeSaved,
    savingText: current?.savingText,
  });
  announce();
}

export function replaceSavedText(id: string, savedText: string): void {
  changeKept(id, {
    base: savedText,
    maybeSaved: undefined,
    problem: undefined,
    hasConflict: undefined,
  });
}

export function moveDraftToEntry(entryId: string, sentNote: string): void {
  const typed = unsavedText(TIMER_NOTE);
  dropText(TIMER_NOTE);

  if (typed !== null && typed !== sentNote) {
    keepText(entryNoteId(entryId), typed);
  }
}

export function addToDraft(note: string): void {
  const draft = unsavedText(TIMER_NOTE)?.trimEnd();
  keepText(TIMER_NOTE, draft && draft !== note ? `${draft}\n\n${note}` : note);
}

export function dropText(id: string, savedText?: string): void {
  if (savedText === undefined || unsavedText(id) === savedText) {
    texts.delete(id);
    announce();
  }
}

export function reportProblem(id: string, text: string, error: unknown): void {
  if (unsavedText(id) === text) {
    changeKept(id, {
      problem: errorMessage(error),
      hasConflict: hasErrorCode(error, "conflict"),
    });
  }
}

export function entryNoteId(entryId: string): string {
  return ENTRY_NOTE_PREFIX + entryId;
}

export function unsavedEntryNotes(): { entryId: string; note: string; problem?: string }[] {
  return [...texts].flatMap(([id, { text, problem }]) =>
    id.startsWith(ENTRY_NOTE_PREFIX)
      ? [{ entryId: id.slice(ENTRY_NOTE_PREFIX.length), note: text, problem }]
      : [],
  );
}

export function forgetUnsavedTexts(): void {
  texts.clear();
  announce();
}

export function keepTextsOnlyFor(userId: string): void {
  if (owner !== userId) {
    owner = userId;
    forgetUnsavedTexts();
  }
}

type SendRules = {
  validate: SaveRules["validate"];
  send: SaveRules["save"];
};

export async function sendKeptText(id: string, { validate, send }: SendRules): Promise<SaveResult> {
  if (texts.get(id)?.savingText !== undefined) {
    return { outcome: "unchanged" };
  }

  changeKept(id, { base: undefined });

  return saveKeptText(id, { saved: "", validate, save: send });
}

export async function saveKeptText(id: string, rules: SaveRules): Promise<SaveResult> {
  const kept = texts.get(id);

  if (!kept || kept.savingText === kept.text) {
    return { outcome: "unchanged" };
  }

  const earlier = saves.get(id);

  if (earlier) {
    await earlier;
    return saveKeptText(id, rules);
  }

  const { text, base = rules.saved } = kept;

  if (text.trim() === base) {
    dropText(id, text);
    return { outcome: "unchanged" };
  }

  const refusal = rules.validate(text);

  if (refusal) {
    changeKept(id, { problem: refusal });
    return { outcome: "failed", problem: refusal };
  }

  const saving = send(id, text, rules.save);
  saves.set(id, saving);

  return saving.finally(() => saves.delete(id));
}

async function send(id: string, text: string, save: SaveRules["save"]): Promise<SaveResult> {
  changeKept(id, { savingText: text, problem: undefined, hasConflict: undefined });

  try {
    await save(text.trim());
    dropText(id, text);
    changeKept(id, { base: text.trim(), maybeSaved: undefined });
    return { outcome: "saved" };
  } catch (error) {
    if (!wasRefused(error)) {
      changeKept(id, { maybeSaved: text.trim() });
    }

    reportProblem(id, text, error);
    return { outcome: "failed", problem: errorMessage(error) };
  } finally {
    endSending(id, text);
  }
}

export function startSending(id: string, text: string): void {
  changeKept(id, { savingText: text });
}

export function endSending(id: string, text: string): void {
  if (texts.get(id)?.savingText === text) {
    changeKept(id, { savingText: undefined });
  }
}

export function textNotOnItsWay(id: string): string | null {
  const kept = texts.get(id);
  return kept && kept.text !== kept.savingText ? kept.text : null;
}
