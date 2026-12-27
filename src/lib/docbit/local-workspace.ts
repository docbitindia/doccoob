import type { PersistedWorkspace } from "@/store/studio";
import { decideSave } from "./save-state.ts";
import { normalizeDocumentSnapshot, type DocumentSnapshot } from "./document-model.ts";

const DATABASE_NAME = "docbit-local-workspace";
const DATABASE_VERSION = 1;
const STORE_NAME = "snapshots";
const LATEST_KEY = "latest";
/** Holds the version that a deliberate "keep my version" overwrite replaced, so nothing is lost. */
const CONFLICT_BACKUP_KEY = "conflict-backup";

export type SavedWorkspace = {
  /** v3: showDate defaults to enabled for workspaces saved by older versions. */
  version: 3;
  savedAt: number;
  /** Monotonic write counter used to detect another tab saving in between. Absent in older records (treated as 0). */
  revision?: number;
  workspace?: PersistedWorkspace;
  /** PDF document is stored in the same IndexedDB record as its prepared dataset. */
  document?: DocumentSnapshot;
};

type LegacySavedWorkspace = { version: 1 | 2; savedAt: number; workspace: PersistedWorkspace };
type StoredWorkspace = SavedWorkspace | LegacySavedWorkspace;
export type { StoredWorkspace };

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("Local workspace storage is unavailable in this browser."));
      return;
    }
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local workspace storage."));
    request.onblocked = () => reject(new Error("Local workspace storage is blocked by another browser tab."));
  });
}

function transact<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore, finish: (value: T) => void) => void): Promise<T> {
  return openDatabase().then((database) => new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    let result: T;
    operation(transaction.objectStore(STORE_NAME), (value) => { result = value; });
    transaction.oncomplete = () => { database.close(); resolve(result!); };
    transaction.onerror = () => { database.close(); reject(transaction.error ?? new Error("Local workspace transaction failed.")); };
    transaction.onabort = () => { database.close(); reject(transaction.error ?? new Error("Local workspace transaction was aborted.")); };
  }));
}

function validWorkspaceShape(workspace: unknown): workspace is PersistedWorkspace {
  if (!workspace || typeof workspace !== "object") return false;
  const candidate = workspace as Partial<PersistedWorkspace>;
  const dataset = candidate.dataset;
  return Boolean(dataset) && Array.isArray(dataset?.columns) && Array.isArray(dataset?.rows)
    && Boolean(dataset?.meta) && Boolean(candidate.report) && Boolean(candidate.filters) && Boolean(candidate.preparation || (candidate as { cleaning?: unknown }).cleaning);
}

export function isValidSavedWorkspace(value: unknown): value is StoredWorkspace {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  if ((candidate.version !== 1 && candidate.version !== 2 && candidate.version !== 3) || typeof candidate.savedAt !== "number") return false;
  const hasWorkspace = validWorkspaceShape(candidate.workspace);
  const hasDocument = candidate.version !== 1 && normalizeDocumentSnapshot(candidate.document) !== null;
  // A document may be created before a dataset exists. Keep that document recoverable
  // without pretending that an empty/invalid dataset workspace is present.
  return hasWorkspace || hasDocument;
}

export class WorkspaceConflictError extends Error {
  readonly remoteRevision: number;
  readonly remoteSavedAt: number | null;
  constructor(remoteRevision: number, remoteSavedAt: number | null) {
    super("This workspace was changed in another tab.");
    this.name = "WorkspaceConflictError";
    this.remoteRevision = remoteRevision;
    this.remoteSavedAt = remoteSavedAt;
  }
}

export type SaveOptions = {
  /** The revision this tab last loaded or saved. Omit to skip the check (first save of a brand-new workspace). */
  expectedRevision?: number;
  /** Overwrite even if another tab wrote; the replaced version is kept as a conflict backup. */
  force?: boolean;
};

/** Writes the workspace atomically in one transaction and returns the new revision. */
export async function saveLocalWorkspace(workspace: PersistedWorkspace, options: SaveOptions = {}): Promise<{ revision: number; savedAt: number }> {
  type Outcome = { revision: number; savedAt: number } | { conflict: { revision: number; savedAt: number | null } };
  const outcome = await transact<Outcome>("readwrite", (store, finish) => {
    const request = store.get(LATEST_KEY);
    request.onsuccess = () => {
      const raw = request.result as { document?: DocumentSnapshot; revision?: number; savedAt?: number } | undefined;
      const existing = isValidSavedWorkspace(request.result) ? request.result : null;
      const existingRevision = raw?.revision;
      if (!options.force && options.expectedRevision !== undefined && raw && decideSave(existingRevision, options.expectedRevision) === "conflict") {
        finish({ conflict: { revision: existingRevision ?? 0, savedAt: typeof raw.savedAt === "number" ? raw.savedAt : null } });
        return;
      }
      if (options.force && raw) store.put(raw, CONFLICT_BACKUP_KEY);
      const revision = Math.max(existingRevision ?? 0, options.expectedRevision ?? 0) + 1;
      const savedAt = Date.now();
      const snapshot: SavedWorkspace = {
        version: 3,
        savedAt,
        revision,
        workspace,
        ...((existing && existing.version !== 1 && "document" in existing && existing.document) || raw?.document
          ? { document: normalizeDocumentSnapshot(existing && existing.version !== 1 && "document" in existing ? existing.document : raw?.document) ?? undefined } : {}),
      };
      store.put(snapshot, LATEST_KEY);
      finish({ revision, savedAt });
    };
  });
  if ("conflict" in outcome) throw new WorkspaceConflictError(outcome.conflict.revision, outcome.conflict.savedAt);
  return outcome;
}

/** The version a forced overwrite replaced, if any. */
export async function loadConflictBackup(): Promise<StoredWorkspace | null> {
  return transact<StoredWorkspace | null>("readonly", (store, finish) => {
    const request = store.get(CONFLICT_BACKUP_KEY);
    request.onsuccess = () => finish(isValidSavedWorkspace(request.result) ? request.result : null);
  });
}

export async function saveLocalDocument(document: DocumentSnapshot): Promise<void> {
  await transact<void>("readwrite", (store, finish) => {
    const request = store.get(LATEST_KEY);
    request.onsuccess = () => {
      const existing = isValidSavedWorkspace(request.result) ? request.result : null;
      const raw = request.result as { workspace?: PersistedWorkspace; revision?: number } | undefined;
      const workspace = existing?.workspace ?? (raw?.workspace && validWorkspaceShape(raw.workspace) ? raw.workspace : undefined);
      const snapshot = {
        version: 3 as const,
        savedAt: Date.now(),
        revision: (raw?.revision ?? 0) + 1,
        ...(workspace ? { workspace } : {}),
        document: normalizeDocumentSnapshot(document) ?? document,
      };
      store.put(snapshot, LATEST_KEY);
      finish(undefined);
    };
  });
}

export async function loadLocalWorkspace(): Promise<StoredWorkspace | null> {
  return transact<StoredWorkspace | null>("readonly", (store, finish) => {
    const request = store.get(LATEST_KEY);
    request.onsuccess = () => finish(isValidSavedWorkspace(request.result) ? request.result : null);
  });
}

export async function clearLocalWorkspace(): Promise<void> {
  await transact<void>("readwrite", (store, finish) => {
    const request = store.delete(LATEST_KEY);
    request.onsuccess = () => finish(undefined);
  });
}
