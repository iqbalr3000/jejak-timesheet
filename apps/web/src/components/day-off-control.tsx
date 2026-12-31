import { type DayOff, MAX_REASON_LENGTH } from "@jejak/shared/days-off";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { fieldErrors } from "@/lib/api";
import { longDate } from "@/lib/dates";
import { useMarkDayOff, useRemoveDayOff } from "@/lib/queries";

import { FieldError } from "./field-error";
import { useToast } from "./toast";

type Props = { date: string; dayOff: DayOff | undefined; isWorkDay: boolean };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown error";
}

export function DayOffControl({ date, dayOff, isWorkDay }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const mark = useMarkDayOff();
  const remove = useRemoveDayOff();
  const toast = useToast();

  const restoreMark = async (marked: DayOff) => {
    try {
      await mark.mutateAsync(marked);
    } catch (error) {
      toast({ message: `Couldn't restore the day off: ${errorMessage(error)}` });
    }
  };

  const removeMark = async (marked: DayOff) => {
    try {
      await remove.mutateAsync(marked.date);
      toast({
        message: `${longDate(marked.date)} is no longer a day off`,
        undo: () => void restoreMark(marked),
      });
    } catch (error) {
      toast({ message: `Couldn't remove the day off: ${errorMessage(error)}` });
    }
  };

  const handleClick = () => {
    if (remove.isPending) {
      return;
    }

    if (dayOff) {
      void removeMark(dayOff);
      return;
    }

    setIsOpen(true);
  };

  const label = dayOff ? "Remove day off" : "Mark as day off";

  return (
    <>
      {(dayOff || isWorkDay) && (
        <button
          type="button"
          className="btn btn-ghost aria-disabled:cursor-not-allowed aria-disabled:opacity-55"
          onClick={handleClick}
          aria-disabled={remove.isPending}
        >
          {remove.isPending ? "Removing…" : label}
        </button>
      )}
      <DayOffDialog date={date} isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  );
}

function DayOffDialog({
  date,
  isOpen,
  onClose,
}: {
  date: string;
  isOpen: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (isOpen) {
      dialog.current?.showModal();
    } else {
      dialog.current?.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="day-off-title"
      className="m-auto w-[min(560px,calc(100vw-32px))] rounded-xl border border-line bg-bg p-0 text-ink shadow-2xl"
    >
      {isOpen && <DayOffForm date={date} onDone={onClose} />}
    </dialog>
  );
}

function DayOffForm({ date, onDone }: { date: string; onDone: () => void }) {
  const form = useRef<HTMLFormElement>(null);
  const [reason, setReason] = useState("");
  const mark = useMarkDayOff();
  const toast = useToast();
  const error = mark.error && (fieldErrors(mark.error).reason ?? mark.error.message);

  const save = async () => {
    try {
      await mark.mutateAsync({ date, reason });
      toast({ message: `${longDate(date)} marked as a day off` });
      onDone();
    } catch (failure) {
      const isClosed = form.current === null;

      if (isClosed) {
        toast({
          message: `Couldn't mark ${longDate(date)} as a day off: ${errorMessage(failure)}`,
        });
      }
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save();
  };

  return (
    <form ref={form} onSubmit={submit} className="grid gap-4 p-6">
      <div>
        <h2 id="day-off-title" className="text-xl">
          Mark as day off
        </h2>
        <p className="text-muted">{longDate(date)}</p>
      </div>
      <div>
        <label htmlFor="day-off-reason" className="label">
          Reason (optional)
        </label>
        <input
          id="day-off-reason"
          className="field"
          placeholder="e.g. Annual leave"
          maxLength={MAX_REASON_LENGTH}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "day-off-hint day-off-error" : "day-off-hint"}
        />
        <p id="day-off-hint" className="mt-1 text-sm text-muted">
          Your client sees this in the report, for example “Day off: Christmas”.
        </p>
        <FieldError id="day-off-error" message={error ?? undefined} />
      </div>
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={mark.isPending}>
          {mark.isPending ? "Saving…" : "Mark as day off"}
        </button>
      </div>
    </form>
  );
}
