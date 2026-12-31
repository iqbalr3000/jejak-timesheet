import type { Task } from "@jejak/shared/tasks";
import type { ReactNode } from "react";

import { FieldError } from "./field-error";
import { WorkField } from "./work-field";

type Props = {
  title: string;
  ticket: string;
  onTitle: (title: string) => void;
  onTicket: (ticket: string) => void;
  onPickTask?: (task: Task) => void;
  onPickFree?: () => void;
  titleLabel: string;
  errors: Record<string, string>;
  idPrefix: string;
  projectField?: ReactNode;
};

export function TitleFields({
  title,
  ticket,
  onTitle,
  onTicket,
  onPickTask,
  onPickFree,
  titleLabel,
  errors,
  idPrefix,
  projectField,
}: Props) {
  const changeTitle = (value: string, pastTicket: string) => {
    onTitle(value);

    if (pastTicket && !ticket) {
      onTicket(pastTicket);
    }
  };

  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-title`} className="label">
          {titleLabel}
        </label>
        <WorkField
          id={`${idPrefix}-title`}
          placeholder={onPickTask ? "Search a task, or type anything" : "e.g. Fix checkout total"}
          value={title}
          onValue={changeTitle}
          onPickTask={onPickTask}
          onPickFree={onPickFree}
          suggestsPastTitles
          isInvalid={Boolean(errors.title)}
          errorId={`${idPrefix}-title-error`}
        />
        <FieldError id={`${idPrefix}-title-error`} message={errors.title} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {projectField}
        <div>
          <label htmlFor={`${idPrefix}-ticket`} className="label">
            Ticket <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id={`${idPrefix}-ticket`}
            className="field"
            autoComplete="off"
            placeholder="ACME-123"
            value={ticket}
            onChange={(event) => onTicket(event.target.value)}
            aria-invalid={Boolean(errors.ticket)}
            aria-describedby={errors.ticket ? `${idPrefix}-ticket-error` : undefined}
          />
          <FieldError id={`${idPrefix}-ticket-error`} message={errors.ticket} />
        </div>
      </div>
    </>
  );
}
