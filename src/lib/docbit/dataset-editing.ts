import { coerceToType, inferColumnType, type DateOrder } from "./format.ts";
import { parseEditedCell } from "./editing.ts";
import type { Dataset } from "./types.ts";

export type CellAddress = { rowId: string; columnId: string };
export type CellMoveMode = "shift" | "replace";

/** Resolve an insertion point relative to a stable row ID (not a stale rendered index). */
export function relativeRowInsertionIndex(
  rows: Array<{ id: string }>,
  anchorRowId: string,
  position: "above" | "below",
): number | null {
  const anchorIndex = rows.findIndex((row) => row.id === anchorRowId);
  if (anchorIndex < 0) return null;
  return anchorIndex + (position === "below" ? 1 : 0);
}

/**
 * Moves one source cell into a destination cell without mutating the input dataset.
 * Shift mode inserts a blank row and shifts values in the destination column down,
 * preserving every displaced value. Replace mode overwrites only the destination.
 */
export function moveDatasetCell(
  dataset: Dataset,
  source: CellAddress,
  target: CellAddress,
  mode: CellMoveMode,
  dateOrder: DateOrder,
  makeRowId: () => string,
): { dataset?: Dataset; error?: string } {
  if (source.rowId === target.rowId && source.columnId === target.columnId) return { dataset };
  const sourceColumn = dataset.columns.find((column) => column.id === source.columnId);
  const targetColumn = dataset.columns.find((column) => column.id === target.columnId);
  const sourceRow = dataset.rows.find((row) => row.id === source.rowId);
  const targetIndex = dataset.rows.findIndex((row) => row.id === target.rowId);
  if (!sourceColumn || !targetColumn || !sourceRow || targetIndex < 0) return { error: "The selected source or destination cell no longer exists." };
  if (sourceColumn.calculated || targetColumn.calculated) return { error: "Calculated columns are read-only." };

  const raw = sourceRow.cells[source.columnId];
  let destinationColumn = targetColumn;
  let parsed = parseEditedCell(raw === null || raw === undefined ? "" : String(raw), targetColumn);
  if (!parsed.ok) return { error: `The destination column is incompatible: ${parsed.error}` };
  if (targetColumn.type === "empty" && parsed.value !== null) {
    const inferred = inferColumnType([parsed.value], dateOrder);
    if (inferred !== "empty") {
      destinationColumn = { ...targetColumn, type: inferred, align: "left" };
      parsed = { ok: true, value: coerceToType(parsed.value, inferred, dateOrder) };
    }
  }

  const rows = dataset.rows.map((row) => ({ ...row, cells: { ...row.cells } }));
  const sourceRowCopy = rows.find((row) => row.id === source.rowId);
  if (!sourceRowCopy) return { error: "The source cell no longer exists." };
  sourceRowCopy.cells[source.columnId] = null;
  sourceRowCopy.viewAnchorId = undefined;

  if (mode === "shift") {
    const previousValues = rows.map((row) => row.cells[target.columnId] ?? null);
    rows.splice(targetIndex, 0, {
      id: makeRowId(),
      cells: Object.fromEntries(dataset.columns.map((column) => [column.id, null])),
      structural: false,
    });
    for (let index = targetIndex + 1; index < rows.length; index += 1) {
      const current = rows[index];
      if (current) current.cells[target.columnId] = previousValues[index - 1] ?? null;
    }
  }

  const destinationRow = rows[targetIndex];
  if (!destinationRow) return { error: "Could not resolve the destination cell." };
  destinationRow.cells[target.columnId] = parsed.value;
  destinationRow.viewAnchorId = undefined;
  const columns = destinationColumn === targetColumn
    ? dataset.columns
    : dataset.columns.map((column) => column.id === target.columnId ? destinationColumn : column);
  return { dataset: { ...dataset, columns, rows } };
}


/** Paste a copied value into a destination cell, optionally inserting a row
 * and shifting values in the destination column to preserve existing data. */
export function pasteDatasetCellValue(
  dataset: Dataset,
  value: unknown,
  target: CellAddress,
  mode: CellMoveMode,
  dateOrder: DateOrder,
  makeRowId: () => string,
): { dataset?: Dataset; error?: string } {
  const targetColumn = dataset.columns.find((column) => column.id === target.columnId);
  const targetIndex = dataset.rows.findIndex((row) => row.id === target.rowId);
  if (!targetColumn || targetIndex < 0) return { error: "The destination cell no longer exists." };
  if (targetColumn.calculated) return { error: "Calculated columns are read-only." };
  let destinationColumn = targetColumn;
  let parsed = parseEditedCell(value === null || value === undefined ? "" : String(value), targetColumn);
  if (!parsed.ok) return { error: `The destination column is incompatible: ${parsed.error}` };
  if (targetColumn.type === "empty" && parsed.value !== null) {
    const inferred = inferColumnType([parsed.value], dateOrder);
    if (inferred !== "empty") {
      destinationColumn = { ...targetColumn, type: inferred, align: "left" };
      parsed = { ok: true, value: coerceToType(parsed.value, inferred, dateOrder) };
    }
  }
  const rows = dataset.rows.map((row) => ({ ...row, cells: { ...row.cells } }));
  if (mode === "shift") {
    const previousValues = rows.map((row) => row.cells[target.columnId] ?? null);
    rows.splice(targetIndex, 0, { id: makeRowId(), cells: Object.fromEntries(dataset.columns.map((column) => [column.id, null])), structural: false });
    for (let index = targetIndex + 1; index < rows.length; index += 1) {
      const current = rows[index];
      if (current) current.cells[target.columnId] = previousValues[index - 1] ?? null;
    }
  }
  const destinationRow = rows[targetIndex];
  if (!destinationRow) return { error: "Could not resolve the destination cell." };
  destinationRow.cells[target.columnId] = parsed.value;
  destinationRow.viewAnchorId = undefined;
  const columns = destinationColumn === targetColumn ? dataset.columns : dataset.columns.map((column) => column.id === target.columnId ? destinationColumn : column);
  return { dataset: { ...dataset, columns, rows } };
}
