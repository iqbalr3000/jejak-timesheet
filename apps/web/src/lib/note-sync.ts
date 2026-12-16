export type NoteState = { local: string; synced: string };

export function receiveServerNote(state: NoteState, serverNote: string): NoteState {
  const hasUnsavedEdits = state.local !== state.synced;

  if (serverNote === state.synced || hasUnsavedEdits) {
    return state;
  }

  return { local: serverNote, synced: serverNote };
}

export function noteToSave(state: NoteState, debouncedLocal: string): string | null {
  return debouncedLocal === state.local && debouncedLocal !== state.synced ? debouncedLocal : null;
}
