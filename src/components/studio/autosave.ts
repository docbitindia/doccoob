import { create } from "zustand";
import type { DataRow } from "@/lib/docbit/types.ts";
import type { PersistedWorkspace } from "@/store/studio";

// Session-only baseline for highlighting edited cells. No browser storage is used.
export const useSavedCellsStore = create<{ workspaceId: string | null; rows: Map<string, DataRow> }>(() => ({ workspaceId: null, rows: new Map() }));
export function setSavedCells(workspace: Pick<PersistedWorkspace, "workspaceId" | "dataset"> | null) {
  useSavedCellsStore.setState({ workspaceId: workspace?.workspaceId ?? null, rows: new Map((workspace?.dataset?.rows ?? []).map((row) => [row.id, row])) });
}
