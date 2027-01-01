import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "./api";
import { createNoteSaver } from "./note-saver";
import {
  entryNoteId,
  forgetUnsavedTexts,
  keepText,
  keptText,
  unsavedEntryNotes,
  unsavedText,
} from "./unsaved-text";

const NOTE = entryNoteId("a");
const flush = () => new Promise((resolve) => setTimeout(resolve));

function heldServer() {
  const answers: { resolve: () => void; reject: (error: Error) => void }[] = [];
  const send = vi.fn(
    (_entryId: string, _note: string) =>
      new Promise<void>((resolve, reject) => answers.push({ resolve, reject })),
  );

  return { send, answers };
}

afterEach(forgetUnsavedTexts);

describe("saving a note", () => {
  it("forgets the kept text once the server has it", async () => {
    const { save } = createNoteSaver(() => Promise.resolve());
    keepText(NOTE, "Typed");

    await save("a", "Typed");

    expect(unsavedText(NOTE)).toBeNull();
  });

  it("sends one version at a time, and the last one last", async () => {
    const { send, answers } = heldServer();
    const { save } = createNoteSaver(send);

    const first = save("a", "One");
    const second = save("a", "One two");
    const third = save("a", "One two three");
    expect(send.mock.calls).toEqual([["a", "One"]]);

    answers[0]?.resolve();
    await first;
    await flush();
    answers[1]?.resolve();
    await Promise.all([second, third]);

    expect(send.mock.calls).toEqual([
      ["a", "One"],
      ["a", "One two three"],
    ]);
  });

  it("still sends the newest version after the one before it failed", async () => {
    const { send, answers } = heldServer();
    const { save } = createNoteSaver(send);

    const first = save("a", "One");
    const second = save("a", "One two");
    answers[0]?.reject(new Error("Offline"));
    await expect(first).rejects.toThrow("Offline");
    await flush();
    answers[1]?.resolve();

    await expect(second).resolves.toBeUndefined();
  });

  it("doesn't send a version twice while it is on its way", async () => {
    const { send, answers } = heldServer();
    const { save } = createNoteSaver(send);

    const both = [save("a", "One"), save("a", "One")];
    answers[0]?.resolve();
    await Promise.all(both);

    expect(send).toHaveBeenCalledOnce();
  });

  it("saves the notes of two entries side by side", () => {
    const { send } = heldServer();
    const { save } = createNoteSaver(send);

    void save("a", "One");
    void save("b", "Two");

    expect(send.mock.calls).toEqual([
      ["a", "One"],
      ["b", "Two"],
    ]);
  });

  it("keeps the text with the reason after a failure", async () => {
    const refusal = new ApiError("forbidden", 403, "Ask the owner");
    const { save } = createNoteSaver(() => Promise.reject(refusal));
    keepText(NOTE, "Typed");

    await expect(save("a", "Typed")).rejects.toBe(refusal);

    expect(keptText(NOTE)).toMatchObject({ text: "Typed", problem: "Ask the owner" });
  });

  it("forgets the text of an entry that was deleted", async () => {
    const gone = new ApiError("not_found", 404, "Entry not found");
    const { save } = createNoteSaver(() => Promise.reject(gone));
    keepText(NOTE, "Typed");

    await expect(save("a", "Typed")).rejects.toBe(gone);

    expect(unsavedText(NOTE)).toBeNull();
  });

  it("refuses a note that is too long, and keeps it", async () => {
    const { send } = heldServer();
    const { save } = createNoteSaver(send);
    const long = "x".repeat(5001);
    keepText(NOTE, long);

    await expect(save("a", long)).rejects.toThrow("Use at most 5,000 characters.");

    expect(send).not.toHaveBeenCalled();
    expect(unsavedText(NOTE)).toBe(long);
  });

  it("doesn't bring a text back when its owner signed out during the save", async () => {
    const { send, answers } = heldServer();
    const { save } = createNoteSaver(send);
    keepText(NOTE, "Typed");
    const saving = save("a", "Typed");

    forgetUnsavedTexts();
    answers[0]?.reject(new Error("Signed out"));
    await expect(saving).rejects.toThrow();

    expect(unsavedEntryNotes()).toEqual([]);
  });
});

describe("the retry round", () => {
  it("sends what was left behind, also for a timer that no longer runs", async () => {
    const send = vi.fn(() => Promise.resolve());
    const { retry } = createNoteSaver(send);
    keepText(NOTE, "Left behind");

    retry("b");
    await flush();

    expect(send.mock.calls).toEqual([["a", "Left behind"]]);
    expect(unsavedText(NOTE)).toBeNull();
  });

  it("leaves the note that is being typed alone until a save of it failed", async () => {
    const send = vi.fn(() => Promise.reject(new Error("Offline")));
    const { save, retry } = createNoteSaver(send);
    keepText(NOTE, "Typed");

    retry("a");
    expect(send).not.toHaveBeenCalled();

    await expect(save("a", "Typed")).rejects.toThrow();
    retry("a");
    expect(send).toHaveBeenCalledTimes(2);
    await flush();
  });

  it("doesn't send a note that is too long", () => {
    const send = vi.fn(() => Promise.resolve());
    keepText(NOTE, "x".repeat(5001));

    createNoteSaver(send).retry(undefined);

    expect(send).not.toHaveBeenCalled();
  });
});
