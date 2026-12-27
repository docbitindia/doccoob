import type { Cell, Column, DataRow } from "./types.ts";

export function selectedRowsInSourceOrder(rows: readonly DataRow[], selectedIds: readonly string[]): DataRow[] {
  const selected = new Set(selectedIds);
  return rows.filter((row) => selected.has(row.id));
}

export function selectAllRowIds(rows: readonly DataRow[]): string[] {
  return rows.map((row) => row.id);
}

export function resolveBulkRowsPasteAnchor(
  rows: readonly DataRow[],
  selectedIds: readonly string[],
  selectedCellRowId: string | null,
  clipboardRowIds: readonly string[],
  removedIds: readonly string[] = [],
): string | null {
  const validIds = new Set(rows.map((row) => row.id));
  const clipboardIds = new Set(clipboardRowIds);
  const cellTarget = selectedCellRowId && validIds.has(selectedCellRowId) && !clipboardIds.has(selectedCellRowId)
    ? selectedCellRowId
    : null;
  const checkedTarget = selectedIds.find((id) => validIds.has(id) && !clipboardIds.has(id)) ?? null;
  const selectedCellFallback = selectedCellRowId && validIds.has(selectedCellRowId) ? selectedCellRowId : null;
  let anchorId = cellTarget ?? checkedTarget ?? selectedRowsInSourceOrder(rows, selectedIds)[0]?.id ?? selectedCellFallback;

  if (anchorId && removedIds.includes(anchorId)) {
    const anchorIndex = rows.findIndex((row) => row.id === anchorId);
    return rows.slice(anchorIndex + 1).find((row) => !removedIds.includes(row.id))?.id ?? null;
  }
  return anchorId;
}

export function areAllRowsSelected(rows: readonly DataRow[], selectedIds: readonly string[]): boolean {
  if (rows.length === 0) return false;
  const selected = new Set(selectedIds);
  return rows.every((row) => selected.has(row.id));
}

export function clearRows(
  rows: readonly DataRow[],
  columns: readonly Column[],
  selectedIds: readonly string[],
): { rows: DataRow[]; clearedCount: number } {
  const selected = new Set(selectedIds);
  let clearedCount = 0;
  const columnIds = columns.filter((column) => !column.calculated).map((column) => column.id);
  const nextRows = rows.map((row) => {
    if (!selected.has(row.id)) return row;

    const hasValues = columnIds.some((columnId) => row.cells[columnId] !== null && row.cells[columnId] !== undefined);
    if (!hasValues && !row.viewAnchorId) return row;

    clearedCount += 1;
    return {
      ...row,
      cells: { ...row.cells, ...Object.fromEntries(columnIds.map((columnId) => [columnId, null])) } as Record<string, Cell>,
      viewAnchorId: undefined,
    };
  });

  return { rows: nextRows, clearedCount };
}

/** Delete one cell and move the values below it up within the same column. */
export function deleteCellShiftUp(rows: readonly DataRow[], rowId: string, columnId: string): DataRow[] | null {
  const index = rows.findIndex((row) => row.id === rowId);
  if (index < 0) return null;
  return rows.map((row, position) => position < index ? row : {
    ...row,
    viewAnchorId: undefined,
    cells: { ...row.cells, [columnId]: rows[position + 1]?.cells[columnId] ?? null },
  });
}

function escapeTsvCell(value: Cell): string {
  const text = value === null ? "" : String(value);
  return /[\t\r\n"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function rowsToTsv(rows: readonly DataRow[], columns: readonly Column[]): string {
  return rows
    .map((row) => columns.map((column) => escapeTsvCell(row.cells[column.id] ?? null)).join("\t"))
    .join("\r\n");
}

/** Ids of the records currently visible after filters and search (the "visible results"). */
export function selectVisibleRowIds(visibleRows: readonly DataRow[]): string[] {
  return visibleRows.map((row) => row.id);
}

export type SelectionScope = {
  /** Every record in the dataset. */
  total: number;
  /** Records visible after filters and search. */
  visible: number;
  selected: number;
  selectedVisible: number;
  /** Selected records that the current filter or search is hiding. */
  selectedHidden: number;
  /** True when filters or search hide at least one dataset record. */
  filtered: boolean;
};

export function selectionScope(sourceRows: readonly DataRow[], visibleRows: readonly DataRow[], selectedIds: readonly string[]): SelectionScope {
  const selected = new Set(selectedIds);
  const visibleIds = new Set(visibleRows.map((row) => row.id));
  const sourceSelected = sourceRows.filter((row) => selected.has(row.id));
  const selectedVisible = sourceSelected.filter((row) => visibleIds.has(row.id)).length;
  return {
    total: sourceRows.length,
    visible: visibleRows.length,
    selected: sourceSelected.length,
    selectedVisible,
    selectedHidden: sourceSelected.length - selectedVisible,
    filtered: visibleRows.length < sourceRows.length,
  };
}

/** Confirmation text for destructive row operations that states exactly which scope is affected. */
export function removeRowsPrompt(scope: SelectionScope): string {
  const noun = (n: number) => `${n.toLocaleString("en-US")} record${n === 1 ? "" : "s"}`;
  if (scope.selected === 1 && scope.selectedHidden === 0) return "Remove the selected row? This can be undone.";
  const lines = [`Remove ${noun(scope.selected)} from the dataset of ${noun(scope.total)}?`];
  if (scope.filtered) {
    lines.push(`${noun(scope.selectedVisible)} ${scope.selectedVisible === 1 ? "is" : "are"} visible in the current results.`);
    if (scope.selectedHidden > 0) lines.push(`${noun(scope.selectedHidden)} ${scope.selectedHidden === 1 ? "is" : "are"} currently hidden by a filter or search and will also be removed.`);
  }
  lines.push("This can be undone.");
  return lines.join("\n\n");
}
