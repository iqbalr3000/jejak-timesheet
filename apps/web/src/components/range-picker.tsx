import type { DateRange, RangePreset } from "@/lib/dates";

const PRESET_NAMES: Record<RangePreset, string> = {
  today: "Today",
  week: "This week",
  month: "This month",
  last: "Last month",
  custom: "Custom",
};

type Props<Preset extends RangePreset> = {
  idPrefix: string;
  presets: readonly Preset[];
  preset: Preset;
  range: DateRange;
  onPreset: (preset: Preset) => void;
  onRange: (patch: Partial<DateRange>) => void;
};

export function RangePicker<Preset extends RangePreset>({
  idPrefix,
  presets,
  preset,
  range,
  onPreset,
  onRange,
}: Props<Preset>) {
  const ends = [
    { field: "from", label: "From" },
    { field: "to", label: "To" },
  ] as const;

  return (
    <div>
      <fieldset className="flex flex-wrap gap-1.5">
        <legend className="sr-only">Range</legend>
        {presets.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={preset === value}
            onClick={() => onPreset(value)}
            className="seg-option"
          >
            {PRESET_NAMES[value]}
          </button>
        ))}
      </fieldset>
      {preset === "custom" && (
        <div className="mt-4 flex flex-wrap gap-4">
          {ends.map(({ field, label }) => (
            <div key={field} className="w-44">
              <label htmlFor={`${idPrefix}-${field}`} className="label">
                {label}
              </label>
              <input
                id={`${idPrefix}-${field}`}
                type="date"
                className="field"
                value={range[field]}
                onChange={(event) => event.target.value && onRange({ [field]: event.target.value })}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
