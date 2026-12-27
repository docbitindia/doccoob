/**
 * Pure save-state model for local autosave. The UI renders it, the unload
 * warning reads `dirty`, and revision checks decide whether a write may proceed.
 */
export type SaveStatus = "idle" | "pending" | "saving" | "saved" | "failed" | "conflict";

export type SaveState = {
  status: SaveStatus;
  /** True while changes exist that are not safely stored (pending, saving, failed or conflicting). */
  dirty: boolean;
  lastSavedAt: number | null;
  error: string | null;
  /** Writes currently in flight. */
  pendingWrites: number;
  /** Savedat time of the version another tab wrote, when a conflict was detected. */
  remoteSavedAt: number | null;
};

export type SaveEvent =
  | { type: "changed" }
  | { type: "write-started" }
  | { type: "write-succeeded"; at: number; changedSinceStart: boolean }
  | { type: "write-failed"; message: string }
  | { type: "conflict"; remoteSavedAt: number | null }
  | { type: "conflict-resolved"; at: number }
  | { type: "cleared" };

export const initialSaveState: SaveState = { status: "idle", dirty: false, lastSavedAt: null, error: null, pendingWrites: 0, remoteSavedAt: null };

export function reduceSaveState(state: SaveState, event: SaveEvent): SaveState {
  switch (event.type) {
    case "changed":
      // A conflict stays a conflict until the user resolves it; later edits cannot hide it.
      return state.status === "conflict" ? state : { ...state, status: state.status === "saving" ? "saving" : "pending", dirty: true, error: null };
    case "write-started":
      return { ...state, status: "saving", dirty: true, pendingWrites: state.pendingWrites + 1 };
    case "write-succeeded": {
      const pendingWrites = Math.max(0, state.pendingWrites - 1);
      if (event.changedSinceStart) return { ...state, status: "pending", dirty: true, pendingWrites, lastSavedAt: event.at, error: null };
      return { ...state, status: "saved", dirty: false, pendingWrites, lastSavedAt: event.at, error: null, remoteSavedAt: null };
    }
    case "write-failed":
      return { ...state, status: "failed", dirty: true, pendingWrites: Math.max(0, state.pendingWrites - 1), error: event.message };
    case "conflict":
      return { ...state, status: "conflict", dirty: true, pendingWrites: Math.max(0, state.pendingWrites - (state.status === "saving" ? 1 : 0)), remoteSavedAt: event.remoteSavedAt, error: null };
    case "conflict-resolved":
      return { ...state, status: "saved", dirty: false, lastSavedAt: event.at, error: null, remoteSavedAt: null };
    case "cleared":
      return { ...initialSaveState };
  }
}

export type SaveDecision = "write" | "conflict";

/**
 * A write may proceed only if the stored revision is the one this tab last saw
 * (or loaded). Anything else means another tab wrote in between, so a silent
 * last-write-wins overwrite would lose its work. Missing revisions count as 0
 * so records saved by older versions of DocBit stay compatible.
 */
export function decideSave(existingRevision: number | undefined, expectedRevision: number): SaveDecision {
  return (existingRevision ?? 0) === expectedRevision ? "write" : "conflict";
}

export function describeSaveState(state: SaveState, now = Date.now()): string {
  switch (state.status) {
    case "saving": return "Saving…";
    case "pending": return "Updating…";
    case "failed": return "Couldn't save";
    case "conflict": return "Conflict in another tab";
    case "saved": return "Up to date";
    default: return state.lastSavedAt ? "Up to date" : "Not synced yet";
  }
}

export function formatSavedTime(at: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
