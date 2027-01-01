import { describe, expect, it } from "vitest";

import { isLongNote, linkLabel, noteLinks, noteParts, textWithoutLinkLines } from "./note-links";

const PULL = "https://github.com/acme-studio/shop-api/pull/301";
const lines = (count: number) => Array.from({ length: count }, (_, i) => `Line ${i}`).join("\n");

describe("linkLabel", () => {
  it.each([
    [PULL, "shop-api #301"],
    ["https://github.com/acme-studio/tracker/issues/41?tab=1", "tracker #41"],
    [
      "https://github.com/orgs/acme/projects/3?pane=issue&itemId=9&issue=acme%7Cshop-web%7C95",
      "shop-web #95",
    ],
    ["https://www.example.com/", "example.com"],
    ["http://localhost:3100/report", "localhost:3100/report"],
  ])("shortens %s to %s", (url, label) => {
    expect(linkLabel(url)).toBe(label);
  });

  it("names a repository only for addresses on github.com", () => {
    expect(linkLabel("https://evil.example/github.com/a/shop-api/pull/301")).toBe(
      "evil.example/github.com/a/shop-api/pull/301",
    );
  });

  it("cuts a long address to 44 characters", () => {
    const label = linkLabel(`https://docs.example.com/${"a".repeat(60)}`);

    expect(label).toHaveLength(44);
    expect(label.endsWith("…")).toBe(true);
  });
});

describe("noteParts", () => {
  it("keeps the text around a link, line breaks included", () => {
    expect(noteParts(`Link PR:\n${PULL}\nDone`)).toEqual([
      { text: "Link PR:\n" },
      { text: "shop-api #301", url: PULL },
      { text: "\nDone" },
    ]);
  });

  it.each([".", ",", ")", "]", "!", "?", ":", "`", "”", "’", "…"])(
    "leaves a %s after the address out of it",
    (mark) => {
      expect(noteParts(`See ${PULL}${mark}`)).toEqual([
        { text: "See " },
        { text: "shop-api #301", url: PULL },
        { text: mark },
      ]);
    },
  );

  it.each([
    "https://en.wikipedia.org/wiki/Foo_(bar)",
    "https://example.com/what's-new",
    "https://example.com/list?ids=[1]",
  ])("keeps the whole address %s", (url) => {
    expect(noteParts(url)[0]?.url).toBe(url);
    expect(noteParts(`(see ${url})`)[1]?.url).toBe(url);
    expect(noteParts(`[see ${url}]`)[1]?.url).toBe(url);
  });

  it("reads a Markdown link that shows its own address as that address", () => {
    expect(noteLinks(`See [${PULL}](${PULL}).`)).toEqual([{ url: PULL, label: "shop-api #301" }]);
  });

  it("leaves Markdown marks around an address out of it", () => {
    expect(noteParts(`**${PULL}**`)[1]?.url).toBe(PULL);
  });

  it.each([
    "https://[broken",
    "https://",
    "javascript:alert(1)",
    "data:text/html,x",
    "ftp://example.com/file",
    "<a href='#'>x</a>",
    "no link here",
  ])("keeps %s as plain text", (note) => {
    expect(noteParts(note)).toEqual([{ text: note }]);
  });

  it("gives nothing for an empty note", () => {
    expect(noteParts("")).toEqual([]);
  });
});

describe("a long note", () => {
  it("starts at 7 lines", () => {
    expect(isLongNote(lines(6))).toBe(false);
    expect(isLongNote(lines(7))).toBe(true);
  });

  it("starts over 480 characters, counting a link as short", () => {
    expect(isLongNote("a".repeat(480))).toBe(false);
    expect(isLongNote("a".repeat(481))).toBe(true);
    expect(isLongNote(`https://example.com/${"a".repeat(600)}`)).toBe(false);
  });

  it("still offers every link once when folded", () => {
    const other = "https://github.com/acme-studio/shop-web/pull/95";

    expect(noteLinks(`${lines(7)}\n${PULL}\n${other}\n${PULL}`)).toEqual([
      { url: PULL, label: "shop-api #301" },
      { url: other, label: "shop-web #95" },
    ]);
  });

  it("keeps a full sentence that leads to a link", () => {
    const sentence = "Fixed the checkout total for EU customers, PR:";

    expect(textWithoutLinkLines(`${sentence}\n${PULL}`)).toBe(sentence);
  });

  it("shows its text without the lines that only introduce or hold links", () => {
    const note = `Rewrote the errors.\n\nLink PR:\n${PULL}\n\nAsked for a review of ${PULL}.`;

    expect(textWithoutLinkLines(note)).toBe(`Rewrote the errors.\nAsked for a review of ${PULL}.`);
  });
});
