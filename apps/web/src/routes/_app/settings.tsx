import { type Settings, type Theme, themes } from "@jejak/shared/settings";
import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";

import { AccountSection } from "@/components/account-section";
import { ApiTokensSection } from "@/components/api-tokens-section";
import { useHasClients } from "@/components/client-usage";
import { FieldError } from "@/components/field-error";
import { CheckIcon } from "@/components/icons";
import { OwnLimits } from "@/components/own-limits";
import { SheetPage } from "@/components/sheet-page";
import { errorMessage, fieldErrors } from "@/lib/api";
import { useProjects } from "@/lib/project-queries";
import { useSettings, useUpdateSettings } from "@/lib/queries";
import { applyTheme } from "@/lib/theme";

export const Route = createFileRoute("/_app/settings")({
  component: SettingsPage,
});

const weekdays = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 7, label: "Sun" },
];

const themeLabels: Record<Theme, string> = { system: "System", light: "Light", dark: "Dark" };

const MAX_TEXT_LENGTH = 100;

const commonTimeZones = ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "Asia/Singapore"];

function SettingsPage() {
  const settings = useSettings().data;

  if (!settings) {
    return (
      <SheetPage title="Settings">
        <p className="text-muted">Loading…</p>
      </SheetPage>
    );
  }

  return (
    <SheetPage title="Settings">
      <SettingsForm settings={settings} />
      <ApiTokensSection timeZone={settings.timezone} />
      <AccountSection email={settings.email} />
    </SheetPage>
  );
}

function SettingsForm({ settings }: { settings: Settings }) {
  const [name, setName] = useState(settings.name);
  const [client, setClient] = useState(settings.client);
  const [targetHours, setTargetHours] = useState(String(settings.dailyTargetMinutes / 60));
  const [workDays, setWorkDays] = useState(settings.workDays);
  const [timezone, setTimezone] = useState(settings.timezone);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const hasNoProjects = useProjects().data?.length === 0;
  const hasClients = useHasClients();
  const save = useUpdateSettings();
  const saveTheme = useUpdateSettings();
  const timeZones = commonTimeZones.includes(settings.timezone)
    ? commonTimeZones
    : [settings.timezone, ...commonTimeZones];

  const toggleDay = (day: number) =>
    setWorkDays((current) =>
      current.includes(day) ? current.filter((value) => value !== day) : [...current, day],
    );

  const pickTheme = (theme: Theme) => {
    applyTheme(theme);
    saveTheme.mutate({ theme });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const hours = Number(targetHours);
    const found: Record<string, string> = {};

    if (!Number.isFinite(hours) || hours < 0.5 || hours > 24) {
      found.dailyTargetMinutes = "Enter between 0.5 and 24 hours.";
    }

    if (workDays.length === 0) {
      found.workDays = "Pick at least one work day.";
    }

    setErrors(found);

    if (Object.keys(found).length > 0) {
      return;
    }

    save.mutate(
      { name, client, dailyTargetMinutes: Math.round(hours * 60), workDays, timezone },
      { onError: (error) => setErrors(fieldErrors(error)) },
    );
  };

  return (
    <form onSubmit={submit} noValidate className="grid max-w-140 gap-5">
      <div>
        <label htmlFor="settings-name" className="label">
          Your name
        </label>
        <input
          id="settings-name"
          className="field"
          autoComplete="name"
          placeholder="First and last name"
          maxLength={MAX_TEXT_LENGTH}
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "settings-name-error" : undefined}
        />
        <p className="mt-1 text-sm text-muted">Shown on the report header.</p>
        <FieldError id="settings-name-error" message={errors.name} />
      </div>
      {hasNoProjects && (
        <div>
          <label htmlFor="settings-client" className="label">
            Client
          </label>
          <input
            id="settings-client"
            className="field"
            placeholder="e.g. Acme Studio"
            maxLength={MAX_TEXT_LENGTH}
            value={client}
            onChange={(event) => setClient(event.target.value)}
            aria-invalid={Boolean(errors.client)}
            aria-describedby={errors.client ? "settings-client-error" : undefined}
          />
          <FieldError id="settings-client-error" message={errors.client} />
        </div>
      )}
      {hasClients === true && <OwnLimits settings={settings} />}
      {hasClients === false && (
        <div>
          <label htmlFor="settings-target" className="label">
            Daily target (hours)
          </label>
          <input
            id="settings-target"
            type="number"
            inputMode="decimal"
            min="0.5"
            max="24"
            step="0.25"
            className="field max-w-40"
            value={targetHours}
            onChange={(event) => setTargetHours(event.target.value)}
            aria-invalid={Boolean(errors.dailyTargetMinutes)}
            aria-describedby={errors.dailyTargetMinutes ? "settings-target-error" : undefined}
          />
          <FieldError id="settings-target-error" message={errors.dailyTargetMinutes} />
        </div>
      )}
      <fieldset aria-describedby={errors.workDays ? "settings-days-error" : undefined}>
        <legend className="label">Work days</legend>
        <div className="flex flex-wrap gap-1.5">
          {weekdays.map((day) => (
            <button
              key={day.value}
              type="button"
              aria-pressed={workDays.includes(day.value)}
              onClick={() => toggleDay(day.value)}
              className="seg-option"
            >
              {day.label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-sm text-muted">
          Other days have no {hasClients ? "limits" : "target"}; hours on them still count.
        </p>
        <FieldError id="settings-days-error" message={errors.workDays} />
      </fieldset>
      <div>
        <label htmlFor="settings-timezone" className="label">
          Timezone
        </label>
        <select
          id="settings-timezone"
          className="field"
          value={timezone}
          onChange={(event) => setTimezone(event.target.value)}
          aria-invalid={Boolean(errors.timezone)}
          aria-describedby={errors.timezone ? "settings-timezone-error" : undefined}
        >
          {timeZones.map((zone) => (
            <option key={zone}>{zone}</option>
          ))}
        </select>
        <p className="mt-1 text-sm text-muted">
          An entry belongs to the day it starts in this timezone.
        </p>
        <FieldError id="settings-timezone-error" message={errors.timezone} />
      </div>
      <fieldset>
        <legend className="label">Theme</legend>
        <div className="flex flex-wrap gap-1.5">
          {themes.map((theme) => (
            <button
              key={theme}
              type="button"
              aria-pressed={(saveTheme.variables?.theme ?? settings.theme) === theme}
              onClick={() => pickTheme(theme)}
              className="seg-option"
            >
              {themeLabels[theme]}
            </button>
          ))}
        </div>
        {saveTheme.isError && (
          <p className="mt-1 text-sm text-danger">
            The theme wasn't saved: {errorMessage(saveTheme.error)}
          </p>
        )}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save settings"}
        </button>
        {save.isSuccess && (
          <span className="flex items-center gap-1.5 text-done">
            <CheckIcon />
            Saved
          </span>
        )}
        {save.isError && <span className="text-danger">{errorMessage(save.error)}</span>}
      </div>
    </form>
  );
}
