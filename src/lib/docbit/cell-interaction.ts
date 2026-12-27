import type { Cell } from "./types.ts";

export type CellAddress = { rowId: string; columnId: string };

export type CellInteractionState =
  | { status: "idle" }
  | { status: "selected"; cell: CellAddress }
  | {
      status: "editing";
      cell: CellAddress;
      originalValue: Cell;
      originalText: string;
      draftText: string;
      selectAllOnFocus: boolean;
      initialKey?: string;
      error: string | null;
      sessionId: number;
    }
  | {
      status: "committing";
      cell: CellAddress;
      originalValue: Cell;
      originalText: string;
      draftText: string;
      selectAllOnFocus: boolean;
      initialKey?: string;
      error: null;
      sessionId: number;
    };

export type CellInteractionAction =
  | { type: "select"; cell: CellAddress }
  | { type: "clear-selection" }
  | {
      type: "begin-edit";
      cell: CellAddress;
      originalValue: Cell;
      originalText: string;
      selectAllOnFocus?: boolean;
      initialKey?: string;
      sessionId: number;
    }
  | { type: "change-draft"; draftText: string }
  | { type: "commit-start" }
  | { type: "commit-success" }
  | { type: "commit-error"; error: string }
  | { type: "cancel" };

export const INITIAL_CELL_INTERACTION: CellInteractionState = { status: "idle" };

export function sameCellAddress(a: CellAddress | null | undefined, b: CellAddress | null | undefined): boolean {
  return Boolean(a && b && a.rowId === b.rowId && a.columnId === b.columnId);
}

export function isCellDraftDirty(state: CellInteractionState): state is Extract<CellInteractionState, { status: "editing" | "committing" }> {
  return (state.status === "editing" || state.status === "committing") && state.draftText !== state.originalText;
}

/** A single-state reducer prevents multiple independent cell editors from becoming active. */
export function reduceCellInteraction(state: CellInteractionState, action: CellInteractionAction): CellInteractionState {
  switch (action.type) {
    case "clear-selection":
      return state.status === "selected" || state.status === "idle" ? INITIAL_CELL_INTERACTION : state;
    case "select":
      // An active edit must be explicitly committed or cancelled before selection moves.
      if (state.status === "editing" || state.status === "committing") return state;
      return { status: "selected", cell: action.cell };
    case "begin-edit":
      // Editing is only entered from the same explicitly selected cell.
      if (state.status !== "selected" || !sameCellAddress(state.cell, action.cell)) return state;
      return {
        status: "editing",
        cell: action.cell,
        originalValue: action.originalValue,
        originalText: action.originalText,
        draftText: action.originalText,
        selectAllOnFocus: action.selectAllOnFocus ?? false,
        ...(action.initialKey !== undefined ? { initialKey: action.initialKey } : {}),
        error: null,
        sessionId: action.sessionId,
      };
    case "change-draft":
      return state.status === "editing" ? { ...state, draftText: action.draftText, error: null, initialKey: undefined } : state;
    case "commit-start":
      return state.status === "editing" ? { ...state, status: "committing", error: null } : state;
    case "commit-success":
      return state.status === "committing" ? { status: "selected", cell: state.cell } : state;
    case "commit-error":
      return state.status === "committing" ? { ...state, status: "editing", error: action.error } : state;
    case "cancel":
      return state.status === "editing" ? { status: "selected", cell: state.cell } : state;
  }
}
