import { URL_PATTERN } from "@jejak/shared/links";

export type NotePart = { text: string; url?: string };
export type NoteLink = { url: string; label: string };

const TRAILING_MARKS = ".,;:!?'*_";
const FOLD_LINES = 6;
const FOLD_CHARACTERS = 480;
const MAX_LABEL_LENGTH = 44;
const MAX_HEADING_WORDS = 5;
const LINK_WIDTH = "x".repeat(20);

function countOf(text: string, character: string): number {
  return text.split(character).length - 1;
}

function withoutTrailingMarks(address: string): string {
  let end = address.length;
  let unopened = countOf(address, ")") - countOf(address, "(");

  while (end > 0) {
    const last = address.charAt(end - 1);

    if (last === ")" && unopened > 0) {
      unopened -= 1;
    } else if (last !== "]" && !TRAILING_MARKS.includes(last)) {
      break;
    }

    end -= 1;
  }

  return address.slice(0, end);
}

function gitHubLabel({ hostname, pathname, searchParams }: URL): string | null {
  if (hostname !== "github.com") {
    return null;
  }

  const [, path, pathNumber] = /^\/[^/]+\/([^/]+)\/(?:pull|issues)\/(\d+)/.exec(pathname) ?? [];
  const [, board, boardNumber] = searchParams.get("issue")?.split("|") ?? [];

  if (path && pathNumber) {
    return `${path} #${pathNumber}`;
  }

  return board && boardNumber ? `${board} #${boardNumber}` : null;
}

export function linkLabel(url: string): string {
  const label = gitHubLabel(new URL(url));

  if (label) {
    return label;
  }

  const address = url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

  return address.length > MAX_LABEL_LENGTH ? `${address.slice(0, MAX_LABEL_LENGTH - 1)}…` : address;
}

export function noteParts(note: string): NotePart[] {
  const parts: NotePart[] = [];
  let end = 0;

  for (const match of note.matchAll(URL_PATTERN)) {
    const url = withoutTrailingMarks(match[0]);

    if (!URL.canParse(url)) {
      continue;
    }

    if (match.index > end) {
      parts.push({ text: note.slice(end, match.index) });
    }

    parts.push({ text: linkLabel(url), url });
    end = match.index + url.length;
  }

  if (end < note.length) {
    parts.push({ text: note.slice(end) });
  }

  return parts;
}

export function noteLinks(note: string): NoteLink[] {
  const labels = new Map(noteParts(note).flatMap(({ text, url }) => (url ? [[url, text]] : [])));

  return [...labels].map(([url, label]) => ({ url, label }));
}

function withLinksAs(note: string, replacement: string): string {
  return noteParts(note)
    .map((part) => (part.url ? replacement : part.text))
    .join("");
}

export function isLongNote(note: string): boolean {
  return (
    note.split("\n").length > FOLD_LINES || withLinksAs(note, LINK_WIDTH).length > FOLD_CHARACTERS
  );
}

function isOnlyLinks(line: string): boolean {
  return line.trim() !== "" && withLinksAs(line, "").trim() === "";
}

function isShortHeading(line: string): boolean {
  return /:\s*$/.test(line) && line.trim().split(/\s+/).length <= MAX_HEADING_WORDS;
}

export function textWithoutLinkLines(note: string): string {
  const lines = note.split("\n");
  const introducesLinks = (index: number) => {
    const next = lines.slice(index + 1).find((line) => line.trim() !== "");
    return isShortHeading(lines[index] ?? "") && next !== undefined && isOnlyLinks(next);
  };

  return lines
    .filter((line, index) => !isOnlyLinks(line) && !introducesLinks(index))
    .join("\n")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}
