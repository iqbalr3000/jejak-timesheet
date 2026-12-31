import type { Entry } from "@jejak/shared/entries";
import { createContext, type ReactNode, useContext, useState } from "react";

type EditEntry = { entry: Entry | null; edit: (entry: Entry | null) => void };

const EditEntryContext = createContext<EditEntry | null>(null);

export function EditEntryProvider({ children }: { children: ReactNode }) {
  const [entry, edit] = useState<Entry | null>(null);

  return <EditEntryContext value={{ entry, edit }}>{children}</EditEntryContext>;
}

export function useEditEntry(): EditEntry {
  const context = useContext(EditEntryContext);

  if (!context) {
    throw new Error("useEditEntry must be used inside EditEntryProvider");
  }

  return context;
}
