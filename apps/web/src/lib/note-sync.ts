export type NoteState = { local: string; synced: string };
export type RunningNote = NoteState & { entryId: string };

export function receiveServerNote<State extends NoteState>(
  state: State,
  serverNote: string,
): State {
  const hasUnsavedEdits = state.local !== state.synced;

  // The server trims notes. Taking its copy would delete the space typed before the next word.
  if (serverNote.trim() === state.synced.trim() || hasUnsavedEdits) {
    return state;
  }

  return { ...state, local: serverNote, synced: serverNote };
}

export function noteToSave(state: NoteState, debouncedLocal: string): string | null {
  return debouncedLocal === state.local && debouncedLocal !== state.synced ? debouncedLocal : null;
}

export function followRunningEntry(
  current: RunningNote | null,
  running: { id: string; note: string } | null,
  unsavedNote: string | null,
): RunningNote | null {
  if (!running) {
    return null;
  }

  return current?.entryId === running.id
    ? receiveServerNote(current, running.note)
    : { entryId: running.id, local: unsavedNote ?? running.note, synced: running.note };
}

export function noteLeftBehind(
  current: RunningNote | null,
  running: { id: string } | null,
): { entryId: string; note: string } | null {
  if (!current || current.entryId === running?.id || current.local === current.synced) {
    return null;
  }

  return { entryId: current.entryId, note: current.local };
}
