import type { Cell, DataRow } from "./types.ts";

/**
 * Builds a cell reader that falls back to a newly inserted row's anchor row
 * (the row it was inserted beside) so blank inserted rows inherit the values
 * they visually belong to until they are edited.
 */
export function readViewCellFactory(working: readonly DataRow[]): (row: DataRow, columnId: string) => Cell {
  const workingById = new Map(working.map((row) => [row.id, row] as const));
  const readViewCell = (row: DataRow, columnId: string, visited = new Set<string>()): Cell => {
    const ownValue = row.cells[columnId] ?? null;
    if (ownValue !== null && ownValue !== "") return ownValue;
    if (!row.viewAnchorId || visited.has(row.id)) return ownValue;
    const anchor = workingById.get(row.viewAnchorId);
    if (!anchor) return ownValue;
    visited.add(row.id);
    return readViewCell(anchor, columnId, visited);
  };
  return readViewCell;
}
