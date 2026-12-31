import { useSettings } from "@/lib/queries";

import { useEditEntry } from "./edit-entry";
import { EntryDialog } from "./entry-dialog";

export function EditEntryDialog() {
  const { entry, edit } = useEditEntry();
  const settings = useSettings().data;

  return settings ? (
    <EntryDialog
      mode={entry && { kind: "edit", entry }}
      timeZone={settings.timezone}
      onClose={() => edit(null)}
    />
  ) : null;
}
