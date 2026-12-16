import { useId } from "react";

import { useDebounced } from "@/lib/hooks";
import { useTitles } from "@/lib/queries";

import { FieldError } from "./field-error";

const SUGGEST_DEBOUNCE_MS = 250;

type Props = {
  title: string;
  ticket: string;
  onTitle: (title: string) => void;
  onTicket: (ticket: string) => void;
  titleLabel: string;
  errors: Record<string, string>;
  idPrefix: string;
};

export function TitleFields({
  title,
  ticket,
  onTitle,
  onTicket,
  titleLabel,
  errors,
  idPrefix,
}: Props) {
  const listId = useId();
  const query = useDebounced(title.trim(), SUGGEST_DEBOUNCE_MS);
  const suggestions = useTitles(query).data ?? [];

  const changeTitle = (value: string) => {
    onTitle(value);
    const match = suggestions.find((suggestion) => suggestion.title === value);

    if (match?.ticket && !ticket) {
      onTicket(match.ticket);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_160px]">
      <div>
        <label htmlFor={`${idPrefix}-title`} className="label">
          {titleLabel}
        </label>
        <input
          id={`${idPrefix}-title`}
          className="field"
          list={listId}
          autoComplete="off"
          placeholder="e.g. Fix checkout total"
          value={title}
          onChange={(event) => changeTitle(event.target.value)}
          aria-invalid={Boolean(errors.title)}
          aria-describedby={errors.title ? `${idPrefix}-title-error` : undefined}
        />
        <datalist id={listId}>
          {suggestions.map((suggestion) => (
            <option key={`${suggestion.title}|${suggestion.ticket ?? ""}`} value={suggestion.title}>
              {suggestion.ticket ?? ""}
            </option>
          ))}
        </datalist>
        <FieldError id={`${idPrefix}-title-error`} message={errors.title} />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-ticket`} className="label">
          Ticket <span className="font-normal text-muted">(optional)</span>
        </label>
        <input
          id={`${idPrefix}-ticket`}
          className="field"
          autoComplete="off"
          placeholder="BSK-123"
          value={ticket}
          onChange={(event) => onTicket(event.target.value)}
          aria-invalid={Boolean(errors.ticket)}
          aria-describedby={errors.ticket ? `${idPrefix}-ticket-error` : undefined}
        />
        <FieldError id={`${idPrefix}-ticket-error`} message={errors.ticket} />
      </div>
    </div>
  );
}
