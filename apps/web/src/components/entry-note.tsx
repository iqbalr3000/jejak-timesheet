import { useState } from "react";

import { isLongNote, noteLinks, noteParts, textWithoutLinkLines } from "@/lib/note-links";

type LinkProps = { url: string; label: string; isListed?: boolean };

export function NoteLink({ url, label, isListed = false }: LinkProps) {
  const touchSize = isListed
    ? "pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center"
    : "";

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title={url}
      className={`font-medium text-accent hover:underline ${touchSize}`}
    >
      {label}
    </a>
  );
}

export function NoteLinks({ note }: { note: string }) {
  const links = noteLinks(note);

  return links.length === 0 ? null : (
    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
      {links.map((link) => (
        <NoteLink key={link.url} url={link.url} label={link.label} isListed />
      ))}
    </div>
  );
}

function NoteText({ note, isFolded }: { note: string; isFolded: boolean }) {
  let position = 0;

  return (
    <p
      className={`leading-relaxed wrap-anywhere whitespace-pre-line ${isFolded ? "line-clamp-6" : ""}`}
    >
      {noteParts(note).map((part) => {
        const key = position;
        position += part.text.length;

        return part.url && !isFolded ? (
          <NoteLink key={key} url={part.url} label={part.text} />
        ) : (
          <span key={key}>{part.text}</span>
        );
      })}
    </p>
  );
}

export function EntryNote({ note }: { note: string }) {
  const [isOpen, setIsOpen] = useState(false);

  if (!isLongNote(note)) {
    return <NoteText note={note} isFolded={false} />;
  }

  return (
    <>
      <NoteText note={isOpen ? note : textWithoutLinkLines(note)} isFolded={!isOpen} />
      {!isOpen && <NoteLinks note={note} />}
      <button
        type="button"
        className="min-h-9 cursor-pointer font-medium text-muted hover:text-ink pointer-coarse:min-h-11"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((current) => !current)}
      >
        {isOpen ? "Show less" : "Show full note"}
      </button>
    </>
  );
}
