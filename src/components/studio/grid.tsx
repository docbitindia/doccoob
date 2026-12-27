import { useVirtualizer } from "@tanstack/react-virtual";
import * as Menu from "@radix-ui/react-dropdown-menu";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, MoreHorizontal, Plus, Copy, Scissors, ClipboardPaste, Trash2, Columns3, AlignLeft, AlignCenter, AlignRight, Undo2, Redo2, Search, X, Check, Eraser, Eye, EyeOff, Settings2, Hash, ChevronDown, ChevronUp, ChevronsDownUp, ChevronsUpDown, FileSpreadsheet } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";

import { formatMetric } from "@/lib/docbit/process.ts";
import { lintFormula } from "@/lib/docbit/formula.ts";
import { formatRowNumber } from "@/lib/docbit/row-number.ts";
import { cellTypeError, formatCell, inferColumnType, typeLabel } from "@/lib/docbit/format.ts";
import type { Cell, Column, ColumnType, DataRow, ProcessResult, ViewItem } from "@/lib/docbit/types.ts";
import { cn } from "@/lib/utils";
import { INITIAL_CELL_INTERACTION, isCellDraftDirty, reduceCellInteraction, sameCellAddress, type CellAddress, type CellInteractionAction, type CellInteractionState } from "@/lib/docbit/cell-interaction.ts";
import { useStudio } from "@/store/studio";
import { navigate, workspacePath } from "@/lib/app-router";
import { Button, Input, Modal, SearchableSelect, Select } from "@/components/ui/primitives";

import { useProcessed } from "./use-processed";
import { BottomSheet } from "./bottom-sheet";
import { CELL_EDIT_NAVIGATION_EVENT, commitActiveCellBeforeNavigation } from "./cell-edit-navigation";
import { showToast } from "./toast";
import { useSavedCellsStore } from "./autosave";
import { areAllRowsSelected, removeRowsPrompt, rowsToTsv, selectAllRowIds, selectedRowsInSourceOrder, selectionScope, selectVisibleRowIds } from "@/lib/docbit/row-actions.ts";

const COLUMN_MANAGER_WIDTH = 40;
const EMPTY_VIEW: ViewItem[] = [];
const EMPTY_COLUMNS: Column[] = [];
const EMPTY_INCLUDED: ProcessResult["included"] = [];
const EMPTY_ROWS: DataRow[] = [];

function rowHeight(item: ViewItem | undefined, density: "compact" | "comfortable") {
  if (!item) return 34;
  if (item.kind === "total") return 58;
  if (item.kind === "group") return 34;
  if (item.kind === "separator") return 12;
  const base = density === "compact" ? 30 : 38;
  return base;
}

export function DataGrid() {
  const processed = useProcessed();
  const density = useStudio((s) => s.report.density);
  const sorts = useStudio((s) => s.sorts);
  const rowNumbers = useStudio((s) => s.report.rowNumbers);
  const toggleHeaderSort = useStudio((s) => s.toggleHeaderSort);
  const undoEdit = useStudio((s) => s.undoEdit);
  const redoEdit = useStudio((s) => s.redoEdit);
  const historyIndex = useStudio((s) => s.historyIndex);
  const editHistoryLength = useStudio((s) => s.editHistory.length);
  const originalRows = useStudio((s) => s.originalRows);
  const savedRowsById = useSavedCellsStore((s) => s.rows);
  const sourceRows = useStudio((s) => s.dataset?.rows ?? EMPTY_ROWS);
  const sourceColumns = useStudio((s) => s.dataset?.columns ?? EMPTY_COLUMNS);
  const sourceRowsById = useMemo(() => new Map<string, DataRow>(sourceRows.map((row) => [row.id, row] as const)), [sourceRows]);
  const originalRowsById = useMemo(() => new Map<string, DataRow>((originalRows ?? EMPTY_ROWS).map((row) => [row.id, row] as const)), [originalRows]);
  const sourceRowIndexById = useMemo(() => new Map<string, number>(sourceRows.map((row, index) => [row.id, index] as const)), [sourceRows]);
  const sourceColumnIndexById = useMemo(() => new Map<string, number>(sourceColumns.map((column, index) => [column.id, index] as const)), [sourceColumns]);
  const updateSourceCell = useStudio((s) => s.updateSourceCell);
  const deleteDatasetCell = useStudio((s) => s.deleteDatasetCell);
  const resetSourceCell = useStudio((s) => s.resetSourceCell);
  const insertDatasetRowRelative = useStudio((s) => s.insertDatasetRowRelative);
  const removeDatasetRow = useStudio((s) => s.removeDatasetRow);
  const applyBulkRows = useStudio((s) => s.applyBulkRows);
  const clearDatasetRows = useStudio((s) => s.clearDatasetRows);
  const addDatasetColumn = useStudio((s) => s.addDatasetColumn);
  const duplicateDatasetColumn = useStudio((s) => s.duplicateDatasetColumn);
  const removeDatasetColumns = useStudio((s) => s.removeDatasetColumns);
  const setColumnsIncluded = useStudio((s) => s.setColumnsIncluded);
  const moveColumns = useStudio((s) => s.moveColumns);
  const setCalculationSourceColumn = useStudio((s) => s.setCalculationSourceColumn);
  const dateOrder = useStudio((s) => s.dateOrder);
  const moveDatasetCell = useStudio((s) => s.moveDatasetCell);
  const setColumnAlignment = useStudio((s) => s.setColumnAlignment);
  const pasteDatasetCell = useStudio((s) => s.pasteDatasetCell);
  const setTool = useStudio((s) => s.setTool);
  const search = useStudio((s) => s.search);
  const filters = useStudio((s) => s.filters);
  const clearFilters = useStudio((s) => s.clearFilters);
  const setSearch = useStudio((s) => s.setSearch);
  const [searchInput, setSearchInput] = useState(search);
  useEffect(() => {
    setSearchInput(search);
  }, [search]);
  useEffect(() => {
    if (searchInput === search) return;
    const timer = window.setTimeout(() => setSearch(searchInput), 160);
    return () => window.clearTimeout(timer);
  }, [searchInput, search, setSearch]);
  const parentRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cellElementsRef = useRef(new Map<string, HTMLDivElement>());
  const touchStartRef = useRef<{ cell: CellAddress; x: number; y: number; moved: boolean } | null>(null);
  const lastTouchTapRef = useRef<{ cell: CellAddress; at: number } | null>(null);
  const pinchPointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchStartRef = useRef<{ distance: number; zoom: number } | null>(null);
  const sessionIdRef = useRef(0);
  const datasetMeta = useStudio((s) => s.dataset?.meta);
  const busy = useStudio((s) => s.busy);
  const selectWorksheet = useStudio((s) => s.selectWorksheet);
  const sheetNames = datasetMeta?.sheetNames;
  const activeSheetName = datasetMeta?.sheetName ?? "";
  const hasMultipleSheets = Boolean(sheetNames && sheetNames.length > 1);
  const actionsExpanded = useStudio((s) => s.controlsBarOpen);
  const setActionsExpanded = useStudio((s) => s.setControlsBarOpen);
  const [tableZoom, setTableZoom] = useState(1);
  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);
  const [barEditing, setBarEditing] = useState(false);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const [interaction, setInteraction] = useState<CellInteractionState>(INITIAL_CELL_INTERACTION);
  const interactionRef = useRef<CellInteractionState>(INITIAL_CELL_INTERACTION);
  const [clipboard, setClipboard] = useState<{ value: Cell; source: { rowId: string; columnId: string } | null; cut: boolean } | null>(null);
  const [pendingRemove, setPendingRemove] = useState<
    | { kind: "rows"; ids: string[]; description: string }
    | { kind: "cell"; cell: CellAddress }
    | null
  >(null);
  const setClipboardMessage = useCallback((message: string | null) => {
    if (!message) return;
    const lower = message.toLowerCase();
    let title = message;
    let hint: string | undefined;
    let kind: "success" | "error" | "info" = "success";
    if (lower.includes("copied")) title = lower.includes("rows copied") ? message.replace(/\.$/, "") : "Cell copied";
    if (lower.includes("marked for moving") || lower.includes("ready for moving")) title = "Cell ready to move";
    if (lower.includes("moved")) title = "Cell moved";
    if (lower.includes("pasted")) title = "Cell pasted";
    if (lower.includes("cleared")) title = "Cell cleared";
    if (lower.includes("cell removed")) title = "Cell removed";
    else if (lower.includes("rows removed")) title = "Rows removed";
    else if (lower.includes("row removed") || lower.includes("deleted")) title = "Row removed";
    if (lower.includes("could not") || lower.includes("no rows") || lower.includes("not supported") || lower.includes("denied") || lower.includes("already empty") || lower.includes("not a valid") || lower.includes("use yes/no")) {
      kind = "error";
      title = lower.includes("not supported") || lower.includes("could not be used") ? "Invalid data" : lower.includes("denied") ? "Clipboard unavailable" : "Couldn't complete action";
      if (lower.includes("multi-cell") || lower.includes("not supported")) hint = "Copy one cell at a time.";
      else if (lower.includes("not a valid") || lower.includes("use yes/no") || lower.includes("column type")) { title = "Invalid data"; hint = "Change column type to Mixed."; }
      else if (lower.includes("already empty")) hint = "There is nothing to clear.";
      else hint = message.length > 110 ? `${message.slice(0, 107)}…` : message;
    }
    if (lower.includes("system clipboard access was unavailable")) {
      title = "Cell copied";
      hint = "System clipboard unavailable; copied inside DocBit.";
      kind = "info";
    }
    const rowMatch = message.match(/^(\d+) rows? (ready to move|moved|pasted|removed|cleared|copied)/i);
    if (rowMatch) title = `${rowMatch[1]} row${Number(rowMatch[1]) === 1 ? "" : "s"} ${rowMatch[2]}`;
    showToast({ message: title, hint, kind });
  }, []);
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [rowClipboard, setRowClipboard] = useState<{ rows: DataRow[]; cut: boolean } | null>(null);
  const cutRowIds = useMemo(() => new Set(rowClipboard?.cut ? rowClipboard.rows.map((row) => row.id) : []), [rowClipboard]);
  const selectedRowSet = useMemo(() => new Set(selectedRowIds), [selectedRowIds]);
  const selectedRows = useMemo(() => (selectedRowIds.length ? selectedRowsInSourceOrder(sourceRows, selectedRowIds) : EMPTY_ROWS), [sourceRows, selectedRowIds]);
  const selectedRowCount = selectedRows.length;
  const allRowsSelected = useMemo(() => areAllRowsSelected(sourceRows, selectedRowIds), [sourceRows, selectedRowIds]);
  const visibleRows = processed?.rows ?? EMPTY_ROWS;
  const scope = useMemo(() => selectionScope(sourceRows, visibleRows, selectedRowIds), [sourceRows, visibleRows, selectedRowIds]);
  const visibleRowsSelected = useMemo(() => areAllRowsSelected(visibleRows, selectedRowIds), [visibleRows, selectedRowIds]);
  const collapsedGroupKeys = useStudio((s) => s.collapsedGroupKeys);
  const toggleGroupCollapsed = useStudio((s) => s.toggleGroupCollapsed);
  const setCollapsedGroups = useStudio((s) => s.setCollapsedGroups);
  const collapsedSet = useMemo(() => new Set(collapsedGroupKeys), [collapsedGroupKeys]);
  useEffect(() => {
    setSelectedRowIds((current) => {
      if (current.length === 0) return current;
      const next = current.filter((id) => sourceRowsById.has(id));
      return next.length === current.length ? current : next;
    });
  }, [sourceRowsById]);
  const columnManagerOpen = useStudio((s) => s.columnManagerOpen);
  const setColumnManagerOpen = useStudio((s) => s.setColumnManagerOpen);
  const previousColumnManagerToolRef = useRef<ReturnType<typeof useStudio.getState>["tool"] | null>(null);
  function setColumnManager(open: boolean) {
    if (open) {
      // Switch to the columns tool first so the store's "close on tab change"
      // rule still sees the manager as closed, then open it.
      previousColumnManagerToolRef.current = useStudio.getState().tool;
      setTool("columns");
      setColumnManagerOpen(true);
    } else {
      setColumnManagerOpen(false);
      const previous = previousColumnManagerToolRef.current;
      previousColumnManagerToolRef.current = null;
      if (previous !== null) setTool(previous);
    }
  }
  const [columnTypeIssueSummary, setColumnTypeIssueSummary] = useState<{ columnId: string; count: number } | null>(null);
  const [columnToDelete, setColumnToDelete] = useState<Column | null>(null);
  const [columnToRename, setColumnToRename] = useState<Column | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [mobileColumnId, setMobileColumnId] = useState<string | null>(null);
  const [mobileColumnPage, setMobileColumnPage] = useState<"actions" | "type" | "alignment" | "rename">("actions");
  const [columnNameDraft, setColumnNameDraft] = useState("");
  const mobileColumn = sourceColumns.find((column) => column.id === mobileColumnId);
  const selectedCell = interaction.status === "idle" ? null : interaction.cell;
  const selectedRowIndex = selectedCell ? (sourceRowIndexById.get(selectedCell.rowId) ?? -1) : -1;
  const selectedColumnIndex = selectedCell ? (sourceColumnIndexById.get(selectedCell.columnId) ?? -1) : -1;

  const transition = useCallback((action: CellInteractionAction): CellInteractionState => {
    const next = reduceCellInteraction(interactionRef.current, action);
    interactionRef.current = next;
    setInteraction(next);
    return next;
  }, []);

  const commitActiveEdit = useCallback((): boolean => {
    const current = interactionRef.current;
    if (current.status === "idle" || current.status === "selected") return true;
    if (current.status === "committing") return false;

    if (!isCellDraftDirty(current)) {
      transition({ type: "cancel" });
      return true;
    }

    transition({ type: "commit-start" });
    const latest = useStudio.getState();
    const row = latest.dataset?.rows.find((item) => item.id === current.cell.rowId);
    const column = latest.dataset?.columns.find((item) => item.id === current.cell.columnId);
    if (!row || !column || column.calculated) {
      transition({ type: "commit-error", error: "This cell is no longer editable. Cancel the edit and select the cell again." });
      (mobileEditorOpen ? mobileInputRef.current : inputRef.current)?.focus();
      return false;
    }
    const latestValue = row.cells[current.cell.columnId] ?? null;
    if (!Object.is(latestValue, current.originalValue)) {
      transition({ type: "commit-error", error: "This cell changed while you were editing. Cancel and review the latest value." });
      (mobileEditorOpen ? mobileInputRef.current : inputRef.current)?.focus();
      return false;
    }
    let issue: string | null = null;
    try {
      issue = latest.updateSourceCell(current.cell.rowId, current.cell.columnId, current.draftText);
    } catch (error) {
      issue = error instanceof Error ? error.message : "The cell could not be saved. Review the value and try again.";
    }
    if (issue) {
      transition({ type: "commit-error", error: issue });
      (mobileEditorOpen ? mobileInputRef.current : inputRef.current)?.focus();
      return false;
    }
    transition({ type: "commit-success" });
    setMobileEditorOpen(false);
    return true;
  }, [mobileEditorOpen, transition]);

  const selectCell = useCallback((cell: CellAddress): boolean => {
    const current = interactionRef.current;
    if (current.status === "editing" || current.status === "committing") {
      if (sameCellAddress(current.cell, cell)) return true;
      if (!commitActiveEdit()) return false;
    }
    transition({ type: "select", cell });
    setSelectedRowIds([]);
    return true;
  }, [commitActiveEdit, transition]);

  const beginCellEdit = useCallback((cell: CellAddress, initialKey?: string, selectAllOnFocus = false): boolean => {
    const current = interactionRef.current;
    if ((current.status === "editing" || current.status === "committing") && sameCellAddress(current.cell, cell)) return true;
    if ((current.status === "editing" || current.status === "committing") && !commitActiveEdit()) return false;
    const latest = useStudio.getState();
    const row = latest.dataset?.rows.find((item) => item.id === cell.rowId);
    const column = latest.dataset?.columns.find((item) => item.id === cell.columnId);
    if (!row || !column || column.calculated) return false;
    const originalValue = row.cells[cell.columnId] ?? null;
    const originalText = originalValue === null ? "" : String(originalValue);
    transition({ type: "select", cell });
    transition({
      type: "begin-edit",
      cell,
      originalValue,
      originalText,
      selectAllOnFocus,
      ...(initialKey !== undefined ? { initialKey } : {}),
      sessionId: ++sessionIdRef.current,
    });
    setMobileEditorOpen(window.matchMedia("(max-width: 1023px)").matches);
    return true;
  }, [commitActiveEdit, transition]);

  function copySelected(cut = false) {
    if (!commitActiveEdit() || !selectedCell) return;
    const row = useStudio.getState().dataset?.rows.find((item) => item.id === selectedCell.rowId);
    if (!row) return;
    const value = row.cells[selectedCell.columnId] ?? null;
    setRowClipboard(null);
    setClipboard({ value, source: cut ? selectedCell : null, cut });
    if (!cut && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value === null ? "" : String(value)).then(
        () => setClipboardMessage("Cell copied to DocBit and system clipboard."),
        () => setClipboardMessage("Cell copied inside DocBit. System clipboard access was unavailable."),
      );
    } else {
      setClipboardMessage(cut ? "Cell marked for moving. Select a destination and paste." : "Cell copied inside DocBit.");
    }
  }
  function pasteSelected(mode: "shift" | "replace" = "replace") {
    if (!commitActiveEdit() || !selectedCell || !clipboard) return;
    if (clipboard.cut && clipboard.source) {
      const issue = moveDatasetCell(clipboard.source, selectedCell, mode);
      if (issue) { setClipboardMessage(issue); return; }
      if (mode === "shift") {
        const inserted = useStudio.getState().dataset?.rows.find((row) => !sourceRows.some((before) => before.id === row.id));
        if (inserted) transition({ type: "select", cell: { rowId: inserted.id, columnId: selectedCell.columnId } });
      }
      setClipboard(null);
      setClipboardMessage(mode === "shift" ? "Cell moved and destination values shifted down." : "Cell moved and destination replaced.");
      return;
    }
    const issue = mode === "shift"
      ? pasteDatasetCell(clipboard.value, selectedCell, "shift")
      : updateSourceCell(selectedCell.rowId, selectedCell.columnId, clipboard.value === null ? "" : String(clipboard.value));
    if (issue) { setClipboardMessage(issue); return; }
    if (mode === "shift") {
      const inserted = useStudio.getState().dataset?.rows.find((row) => !sourceRows.some((before) => before.id === row.id));
      if (inserted) transition({ type: "select", cell: { rowId: inserted.id, columnId: selectedCell.columnId } });
    }
    setClipboard({ ...clipboard, source: null, cut: false });
    setClipboardMessage(mode === "shift" ? "Copied cell pasted and destination values shifted down." : "Cell pasted and destination replaced.");
  }
  useEffect(() => {
    async function onClipboardShortcut(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLElement) {
        const isCheckbox = target instanceof HTMLInputElement && ["checkbox", "radio"].includes(target.type);
        if (target.isContentEditable || ["TEXTAREA", "SELECT"].includes(target.tagName) || (target.tagName === "INPUT" && !isCheckbox)) return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && selectedRowCount > 0) {
        event.preventDefault();
        if (event.shiftKey) removeCurrentSelection();
        else clearCurrentSelection();
        return;
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "c" || key === "x") {
        if (selectedRowCount > 0) {
          event.preventDefault();
          copySelectedRows(key === "x");
        } else if (selectedCell) {
          event.preventDefault();
          copySelected(key === "x");
        }
        return;
      }
      if (key === "v") {
        if (rowClipboard) {
          event.preventDefault();
          pasteSelectedRows();
          return;
        }
        if (selectedRowCount > 0) {
          if (clipboard) {
            event.preventDefault();
            setClipboardMessage("Deselect rows to paste the copied cell.");
          }
          return;
        }
        if (!selectedCell) return;
        event.preventDefault();
        if (clipboard) {
          pasteSelected("replace");
        } else if (navigator.clipboard?.readText) {
          try {
            const text = await navigator.clipboard.readText();
            if (text.includes("\t") || text.includes("\n")) {
              setClipboardMessage("Multi-cell system clipboard paste is not supported yet. Copy one cell at a time.");
              return;
            }
            const issue = updateSourceCell(selectedCell.rowId, selectedCell.columnId, text);
            setClipboardMessage(issue ?? "Pasted one cell from the system clipboard.");
          } catch {
            setClipboardMessage("System clipboard access was denied. Use Copy inside DocBit first.");
          }
        }
      }
    }
    window.addEventListener("keydown", onClipboardShortcut);
    return () => window.removeEventListener("keydown", onClipboardShortcut);
  });
  const view = processed?.view ?? EMPTY_VIEW;
  const columns = processed?.columns ?? EMPTY_COLUMNS;
  const included = processed?.included ?? EMPTY_INCLUDED;
  const columnsById = useMemo(() => new Map(columns.map((column) => [column.id, column] as const)), [columns]);
  const includedIndexById = useMemo(() => new Map(included.map((column, index) => [column.id, index] as const)), [included]);
  const sortsMap = useMemo(() => new Map(sorts.map((rule, index) => [rule.columnId, { rule, index }] as const)), [sorts]);
  const { maxRowNumber, rowViewIndexById, dataRowIds, dataRowIndexById } = useMemo(() => {
    let maxN = 1;
    const viewMap = new Map<string, number>();
    const rowIds: string[] = [];
    const dataMap = new Map<string, number>();
    for (let i = 0; i < view.length; i++) {
      const item = view[i]!;
      if (item.kind === "row") {
        if (item.n > maxN) maxN = item.n;
        viewMap.set(item.row.id, i);
        dataMap.set(item.row.id, rowIds.length);
        rowIds.push(item.row.id);
      }
    }
    return { maxRowNumber: maxN, rowViewIndexById: viewMap, dataRowIds: rowIds, dataRowIndexById: dataMap };
  }, [view]);
  const indexWidth = rowNumbers ? Math.min(74, Math.max(22, String(maxRowNumber).length * 8 + 10)) : 0;
  const leftLeadWidth = COLUMN_MANAGER_WIDTH + indexWidth;
  const rawColsTotal = useMemo(() => included.reduce((sum, column) => sum + column.width, 0), [included]);
  const totalWidth = leftLeadWidth + rawColsTotal;

  const virtualizer = useVirtualizer({
    count: view.length,
    getScrollElement: () => parentRef.current,
    estimateSize: (index) => rowHeight(view[index], density),
    getItemKey: (index) => view[index]?.key ?? index,
    overscan: 12,
  });
  const colVirtualizer = useVirtualizer({
    horizontal: true,
    count: included.length,
    getScrollElement: () => parentRef.current,
    estimateSize: (index) => included[index]?.width ?? 140,
    getItemKey: (index) => included[index]?.id ?? index,
    overscan: 4,
    paddingStart: leftLeadWidth,
  });
  const colLayoutKey = useMemo(() => included.map((col) => `${col.id}:${col.width}`).join("|"), [included]);
  useEffect(() => {
    colVirtualizer.measure();
  }, [colVirtualizer, colLayoutKey, leftLeadWidth]);
  useEffect(() => {
    virtualizer.measure();
  }, [virtualizer, density]);

  const virtualCols = colVirtualizer.getVirtualItems();
  const firstVCol = virtualCols[0];
  const lastVCol = virtualCols[virtualCols.length - 1];
  const firstVIndex = firstVCol?.index ?? -1;
  const lastVIndex = lastVCol?.index ?? -1;
  const firstVStart = firstVCol?.start ?? 0;
  const lastVEnd = lastVCol?.end ?? 0;
  const colWindow = useMemo(() => {
    if (included.length === 0) {
      return { items: EMPTY_INCLUDED, firstIndex: 0, leftSpacer: 0, rightSpacer: 0 };
    }
    if (firstVIndex < 0 || lastVIndex < firstVIndex) {
      const fallbackCount = Math.min(included.length, 16);
      const items = fallbackCount === included.length ? included : included.slice(0, fallbackCount);
      const renderedWidth = items.reduce((sum, col) => sum + col.width, 0);
      return {
        items,
        firstIndex: 0,
        leftSpacer: 0,
        rightSpacer: Math.max(0, rawColsTotal - renderedWidth),
      };
    }
    const items = included.slice(firstVIndex, lastVIndex + 1);
    return {
      items,
      firstIndex: firstVIndex,
      leftSpacer: Math.max(0, firstVStart - leftLeadWidth),
      rightSpacer: Math.max(0, totalWidth - lastVEnd),
    };
  }, [included, firstVIndex, lastVIndex, firstVStart, lastVEnd, leftLeadWidth, rawColsTotal, totalWidth]);

  const toggleRowSelection = useCallback((rowId: string, checked: boolean) => {
    if (!commitActiveEdit()) return;
    transition({ type: "clear-selection" });
    setSelectedRowIds((current) => checked ? [...new Set([...current, rowId])] : current.filter((id) => id !== rowId));
  }, [commitActiveEdit, transition]);
  function cancelRowSelection() {
    setSelectedRowIds([]);
    setClipboardMessage(null);
  }
  function cancelClipboard() {
    setClipboard(null);
    setRowClipboard(null);
    setClipboardMessage(null);
  }
  function selectAllRows() {
    if (!commitActiveEdit()) return;
    transition({ type: "clear-selection" });
    setSelectedRowIds(selectAllRowIds(sourceRows));
    setClipboardMessage(null);
  }
  function selectVisibleRows() {
    if (!commitActiveEdit()) return;
    transition({ type: "clear-selection" });
    setSelectedRowIds(selectVisibleRowIds(visibleRows));
    setClipboardMessage(null);
  }
  const toggleGroup = useCallback((key: string) => {
    if (!commitActiveEdit()) return;
    toggleGroupCollapsed(key);
  }, [commitActiveEdit, toggleGroupCollapsed]);
  function copySelectedRows(cut: boolean) {
    if (!commitActiveEdit()) return;
    const latestRows = useStudio.getState().dataset?.rows ?? [];
    const rowsToCopy = selectedRowsInSourceOrder(latestRows, selectedRowIds);
    if (rowsToCopy.length === 0) return;
    const copiedRows = rowsToCopy.map((row) => ({ ...row, cells: { ...row.cells } }));
    setClipboard(null);
    setRowClipboard({ rows: copiedRows, cut });
    setClipboardMessage(cut ? `${copiedRows.length} rows ready to move.` : `${copiedRows.length} rows copied.`);
    if (!cut && navigator.clipboard?.writeText) {
      const visibleColumns = sourceColumns.filter((column) => column.included);
      void navigator.clipboard.writeText(rowsToTsv(copiedRows, visibleColumns)).catch(() => undefined);
    }
  }
  function pasteSelectedRows(position: "above" | "below" = "below") {
    if (!rowClipboard?.rows.length || !commitActiveEdit()) return;

    const latestRows = useStudio.getState().dataset?.rows ?? [];
    const latestRowsById = new Map(latestRows.map((row) => [row.id, row] as const));
    const removedIds = rowClipboard.cut
      ? rowClipboard.rows.map((row) => row.id).filter((id) => latestRowsById.has(id))
      : [];
    const rowsToPaste = rowClipboard.cut
      ? selectedRowsInSourceOrder(latestRows, removedIds)
      : rowClipboard.rows;
    if (rowsToPaste.length === 0) {
      setRowClipboard(null);
      setClipboardMessage("The cut rows are no longer in this dataset, so there is nothing to move.");
      return;
    }

    const targetIds = new Set(selectedRowIds.length ? selectedRowIds : selectedCell ? [selectedCell.rowId] : []);
    const targetIndexes = latestRows.flatMap((row, index) => targetIds.has(row.id) ? [index] : []);
    const boundary = targetIndexes.length ? (position === "above" ? targetIndexes[0]! : targetIndexes[targetIndexes.length - 1]! + 1) : latestRows.length;
    const removedSet = new Set(removedIds);
    const anchorId = latestRows.slice(boundary).find((row) => !removedSet.has(row.id))?.id ?? null;
    const inserted = applyBulkRows(rowsToPaste, anchorId, removedIds);
    if (inserted.length === 0) {
      setClipboardMessage("No rows were pasted. The copied rows could not be added.");
      return;
    }
    if (rowClipboard.cut) setRowClipboard(null);
    transition({ type: "clear-selection" });
    setSelectedRowIds(inserted);
    setClipboardMessage(`${inserted.length} row${inserted.length === 1 ? "" : "s"} ${rowClipboard.cut ? "moved" : "pasted"}${inserted.length < rowsToPaste.length ? ` (${rowsToPaste.length - inserted.length} could not be added)` : ""}.`);
  }
  function clearCurrentSelection() {
    if (!commitActiveEdit()) return;
    if (selectedRowCount > 0) {
      const clearedCount = clearDatasetRows(selectedRows.map((row) => row.id));
      setClipboardMessage(clearedCount > 0
        ? `${clearedCount} row${clearedCount === 1 ? "" : "s"} cleared. Undo is available.`
        : "The selected rows are already empty.");
      return;
    }
    if (!selectedCell) return;
    const issue = updateSourceCell(selectedCell.rowId, selectedCell.columnId, "");
    setClipboardMessage(issue ?? "Cell cleared. Undo is available.");
  }
  function removeCurrentSelection() {
    if (selectedRowCount > 0) {
      setPendingRemove({ kind: "rows", ids: selectedRows.map((row) => row.id), description: removeRowsPrompt(scope) });
      return;
    }
    if (!selectedCell) return;
    setPendingRemove({ kind: "cell", cell: selectedCell });
  }
  function confirmRemoveSelection() {
    if (!pendingRemove || !commitActiveEdit()) return;
    if (pendingRemove.kind === "rows") {
      const { ids } = pendingRemove;
      if (ids.length === 1) removeDatasetRow(ids[0]!);
      else applyBulkRows([], null, ids);
      setSelectedRowIds([]);
      if (selectedCell && ids.includes(selectedCell.rowId)) transition({ type: "cancel" });
      setClipboardMessage(`${ids.length} row${ids.length === 1 ? "" : "s"} removed. Undo is available.`);
    } else {
      const issue = deleteDatasetCell(pendingRemove.cell.rowId, pendingRemove.cell.columnId);
      if (issue) setClipboardMessage(issue);
      else setClipboardMessage("Cell deleted and values shifted up. Undo is available.");
    }
    setPendingRemove(null);
  }

  function cellKey(cell: CellAddress) { return JSON.stringify([cell.rowId, cell.columnId]); }
  const registerCellElement = useCallback((cell: CellAddress, element: HTMLDivElement | null) => {
    const key = cellKey(cell);
    if (element) cellElementsRef.current.set(key, element);
    else cellElementsRef.current.delete(key);
  }, []);
  const focusCell = useCallback((cell: CellAddress) => {
    const viewIndex = rowViewIndexById.get(cell.rowId);
    if (viewIndex !== undefined) virtualizer.scrollToIndex(viewIndex, { align: "auto" });
    const colIndex = includedIndexById.get(cell.columnId);
    if (colIndex !== undefined) colVirtualizer.scrollToIndex(colIndex, { align: "auto" });
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      cellElementsRef.current.get(cellKey(cell))?.focus({ preventScroll: true });
    }));
  }, [rowViewIndexById, includedIndexById, virtualizer, colVirtualizer]);
  function insertRowRelativeToSelection(position: "above" | "below") {
    const cell = interactionRef.current.status === "idle" ? null : interactionRef.current.cell;
    if (!cell || !commitActiveEdit()) return;
    const insertedRowId = insertDatasetRowRelative(cell.rowId, position);
    if (!insertedRowId) {
      setClipboardMessage("The selected row could not be used as an insertion point. Select a data row and try again.");
      return;
    }
    const nextCell = { rowId: insertedRowId, columnId: cell.columnId };
    transition({ type: "select", cell: nextCell });
    window.requestAnimationFrame(() => focusCell(nextCell));
    showToast("Row added");
  }
  const adjacentCell = useCallback((cell: CellAddress, rowDelta: number, columnDelta: number): CellAddress | null => {
    const rowIndex = dataRowIndexById.get(cell.rowId);
    const columnIndex = includedIndexById.get(cell.columnId);
    if (rowIndex === undefined || columnIndex === undefined) return null;
    const nextRow = rowIndex + rowDelta;
    const nextColumn = columnIndex + columnDelta;
    if (nextRow < 0 || nextRow >= dataRowIds.length || nextColumn < 0 || nextColumn >= included.length) return null;
    return { rowId: dataRowIds[nextRow]!, columnId: included[nextColumn]!.id };
  }, [dataRowIndexById, dataRowIds, included, includedIndexById]);
  const commitAndMove = useCallback((rowDelta: number, columnDelta: number) => {
    const current = interactionRef.current;
    if (current.status !== "editing") return;
    const next = adjacentCell(current.cell, rowDelta, columnDelta);
    if (!commitActiveEdit()) return;
    if (next) {
      transition({ type: "select", cell: next });
      focusCell(next);
    } else {
      focusCell(current.cell);
    }
  }, [adjacentCell, commitActiveEdit, focusCell, transition]);
  const handleCellKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>, cell: CellAddress) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key;
    if (key.startsWith("Arrow")) {
      const delta = key === "ArrowUp" ? [-1, 0] : key === "ArrowDown" ? [1, 0] : key === "ArrowLeft" ? [0, -1] : [0, 1];
      const next = adjacentCell(cell, delta[0]!, delta[1]!);
      if (next) { event.preventDefault(); transition({ type: "select", cell: next }); focusCell(next); }
      return;
    }
    if (key === "Tab") {
      const next = adjacentCell(cell, 0, event.shiftKey ? -1 : 1);
      if (next) { event.preventDefault(); transition({ type: "select", cell: next }); focusCell(next); }
      return;
    }
    if (key === "F2" || key === "Enter") {
      event.preventDefault();
      beginCellEdit(cell);
      return;
    }
    if (key === "Delete") {
      event.preventDefault();
      const issue = useStudio.getState().updateSourceCell(cell.rowId, cell.columnId, "");
      setClipboardMessage(issue ?? "Cell cleared.");
      return;
    }
    if (key === "Backspace") {
      event.preventDefault();
      beginCellEdit(cell, "", true);
      return;
    }
    if (key.length === 1 && !event.nativeEvent.isComposing) {
      event.preventDefault();
      beginCellEdit(cell, key, true);
    }
  }, [adjacentCell, beginCellEdit, focusCell, setClipboardMessage, transition]);
  const handleEditorKeyDown = useCallback((event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      if (window.matchMedia("(pointer: coarse)").matches) {
        // Mobile Go commits the current value without commandeering native keyboard behavior
        // or moving focus to another cell. Desktop Enter keeps spreadsheet-style row movement.
        const current = interactionRef.current;
        if (commitActiveEdit() && current.status === "editing") focusCell(current.cell);
        return;
      }
      event.preventDefault();
      commitAndMove(event.shiftKey ? -1 : 1, 0);
    } else if (event.key === "Tab") {
      event.preventDefault();
      commitAndMove(0, event.shiftKey ? -1 : 1);
    } else if (event.key === "Escape") {
      // On coarse-pointer devices the soft-keyboard Back/Escape action must not
      // discard the draft. Let the OS dismiss the keyboard; use the × control to cancel.
      if (window.matchMedia("(pointer: coarse)").matches) return;
      event.preventDefault();
      transition({ type: "cancel" });
    }
    // Arrow keys remain native input-caret controls while the editor is active.
  }, [commitActiveEdit, commitAndMove, focusCell, transition]);
  const handleTouchPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>, cell: CellAddress) => {
    if (event.pointerType !== "touch") return;
    touchStartRef.current = { cell, x: event.clientX, y: event.clientY, moved: false };
  }, []);
  const handleTouchPointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    if (!start || event.pointerType !== "touch") return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) start.moved = true;
  }, []);
  const handleTouchPointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>, cell: CellAddress) => {
    if (event.pointerType !== "touch") return;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.moved || !sameCellAddress(start.cell, cell) || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) {
      lastTouchTapRef.current = null;
      return;
    }
    const now = Date.now();
    const previous = lastTouchTapRef.current;
    if (previous && sameCellAddress(previous.cell, cell) && now - previous.at <= 420) {
      lastTouchTapRef.current = null;
      beginCellEdit(cell);
    } else {
      // A tap on another cell resets the prior tap; scroll gestures never reach this branch.
      lastTouchTapRef.current = { cell, at: now };
    }
  }, [beginCellEdit]);
  const handleTouchPointerCancel = useCallback(() => {
    touchStartRef.current = null;
    lastTouchTapRef.current = null;
  }, []);
  function handleGridPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "touch") return;
    const points = pinchPointersRef.current;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (points.size === 2) {
      const [first, second] = Array.from(points.values());
      if (first && second) {
        pinchStartRef.current = { distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)), zoom: tableZoom };
        touchStartRef.current = null;
        lastTouchTapRef.current = null;
      }
    }
  }
  function handleGridPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "touch") return;
    const points = pinchPointersRef.current;
    if (!points.has(event.pointerId)) return;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const start = pinchStartRef.current;
    if (!start || points.size < 2) return;
    const [first, second] = Array.from(points.values());
    if (!first || !second) return;
    event.preventDefault();
    const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
    const nextZoom = Math.min(1.35, Math.max(0.8, start.zoom * distance / start.distance));
    setTableZoom(Number(nextZoom.toFixed(2)));
    touchStartRef.current = null;
    lastTouchTapRef.current = null;
  }
  function handleGridPointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "touch") return;
    pinchPointersRef.current.delete(event.pointerId);
    if (pinchPointersRef.current.size < 2) pinchStartRef.current = null;
    if (pinchPointersRef.current.size === 0) {
      touchStartRef.current = null;
      lastTouchTapRef.current = null;
    }
  }
  const handleEditorFocus = useCallback((session: Extract<CellInteractionState, { status: "editing" }>, input: HTMLInputElement) => {
    if (session.selectAllOnFocus) {
      input.setSelectionRange(0, input.value.length);
      if (session.initialKey !== undefined) {
        input.setRangeText(session.initialKey, 0, input.value.length, "end");
        transition({ type: "change-draft", draftText: input.value });
      }
    } else {
      input.setSelectionRange(input.value.length, input.value.length);
    }
    window.requestAnimationFrame(() => input.scrollIntoView({ block: "nearest", inline: "nearest" }));
  }, [transition]);
  const handleChangeDraft = useCallback((draftText: string) => {
    transition({ type: "change-draft", draftText });
  }, [transition]);
  const handleCancelEdit = useCallback(() => {
    transition({ type: "cancel" });
    setMobileEditorOpen(false);
  }, [transition]);

  useEffect(() => {
    function beforeNavigation(event: Event) {
      if (!commitActiveEdit()) event.preventDefault();
    }
    window.addEventListener(CELL_EDIT_NAVIGATION_EVENT, beforeNavigation);
    return () => window.removeEventListener(CELL_EDIT_NAVIGATION_EVENT, beforeNavigation);
  });

  if (!processed) return null;
  const inlineInteraction = (!barEditing && !mobileEditorOpen && (interaction.status === "editing" || interaction.status === "committing")) ? interaction : null;
  const hasSelection = selectedCell !== null;

  return (
    <div
      className="flex min-h-0 flex-1 flex-row"
      onClickCapture={(event) => {
        const target = event.target as HTMLElement;
        if (target.closest("[data-cell-editor-surface]")) return;
        const clickedCellKey = target.closest<HTMLElement>("[data-cell-key]")?.dataset.cellKey;
        const current = interactionRef.current;
        if ((current.status === "editing" || current.status === "committing") && clickedCellKey === cellKey(current.cell)) return;
        if (current.status === "editing" && !commitActiveEdit()) {
          event.preventDefault();
          event.stopPropagation();
          inputRef.current?.focus();
        }
      }}
    >
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
    <div
      role="toolbar"
      aria-label="Data table actions"
      className={cn(
        "shrink-0 border-b border-border transition-colors",
        actionsExpanded ? "bg-card px-2.5 py-2 sm:px-3" : "bg-muted/30 px-3 py-1.5"
      )}
    >
      {actionsExpanded ? (
        <div id="data-table-action-controls" className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
            {hasMultipleSheets && sheetNames ? (
              <div className="flex min-w-0 basis-full items-center gap-1.5 sm:basis-auto">
                <label htmlFor="docbit-worksheet" className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-foreground">
                  <FileSpreadsheet className="size-3.5 text-primary" aria-hidden="true" />
                  <span>Sheet</span>
                </label>
                <div className="min-w-[9.5rem] flex-1 sm:w-44 lg:w-48 sm:flex-none">
                  {sheetNames.length > 6 ? (
                    <SearchableSelect
                      id="docbit-worksheet"
                      ariaLabel="Select worksheet to import"
                      searchPlaceholder="Search worksheets…"
                      value={activeSheetName}
                      disabled={busy === "read"}
                      options={sheetNames.map((name) => ({ value: name, label: name }))}
                      onValueChange={(value) => void selectWorksheet(value)}
                      triggerClassName="h-8 rounded-md text-xs pointer-coarse:h-9"
                    />
                  ) : (
                    <Select
                      id="docbit-worksheet"
                      aria-label="Select worksheet to import"
                      value={activeSheetName}
                      disabled={busy === "read"}
                      onChange={(event) => void selectWorksheet(event.target.value)}
                      className="h-8 rounded-md text-xs pointer-coarse:h-9"
                    >
                      {sheetNames.map((name) => <option key={name} value={name}>{name}</option>)}
                    </Select>
                  )}
                </div>
              </div>
            ) : null}
            <label className="relative flex min-w-[10rem] flex-1 items-center sm:w-48 sm:max-w-56 sm:flex-none">
              <Search className="pointer-events-none absolute left-2 size-3.5 text-muted-foreground" aria-hidden="true" />
              <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search dataset" aria-label="Search dataset" type="search" className="h-8 w-full rounded-md border border-border bg-background pl-7 pr-7 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring pointer-coarse:h-9" />
              {searchInput ? <button type="button" aria-label="Clear dataset search" onClick={() => { setSearchInput(""); setSearch(""); }} className="absolute right-1 rounded p-1 text-muted-foreground hover:bg-muted"><X className="size-3"/></button> : null}
            </label>
            <div role="group" aria-label="Cell correction history" className="flex items-center gap-0.5">
              <button type="button" title="Undo cell correction (Ctrl/Cmd+Z)" aria-label="Undo cell correction" disabled={historyIndex === 0} onClick={undoEdit} className="inline-flex size-8 items-center justify-center rounded-md border border-border hover:bg-muted disabled:opacity-40 pointer-coarse:size-9"><Undo2 className="size-3.5" aria-hidden="true" /></button>
              <button type="button" title="Redo cell correction (Ctrl/Cmd+Shift+Z)" aria-label="Redo cell correction" disabled={historyIndex >= editHistoryLength} onClick={redoEdit} className="inline-flex size-8 items-center justify-center rounded-md border border-border hover:bg-muted disabled:opacity-40 pointer-coarse:size-9"><Redo2 className="size-3.5" aria-hidden="true" /></button>
            </div>
            <label title="Show row numbers in the workspace and PDF" className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-border px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground pointer-coarse:h-9"><input type="checkbox" checked={rowNumbers} onChange={(event) => useStudio.getState().updateReport({ rowNumbers: event.target.checked })} aria-label="Show row numbers in the workspace and PDF" className="size-3.5 accent-primary"/><Hash className="size-3.5" aria-hidden="true"/><span className="sr-only">Row numbers</span></label>
            <span className="hidden h-5 w-px bg-border sm:inline-block" aria-hidden="true" />
            <div role="group" aria-label="Insert row" className="flex items-center gap-0.5">
              <button type="button" disabled={selectedRowIndex < 0} onClick={() => insertRowRelativeToSelection("above")} title="Insert row above" aria-label="Insert row above" className="inline-flex h-8 min-w-8 items-center justify-center gap-0.5 rounded-md border border-border px-2 hover:bg-muted disabled:opacity-40 pointer-coarse:h-9 pointer-coarse:min-w-9"><Plus className="size-3.5" aria-hidden="true"/><ArrowUp className="size-3" aria-hidden="true"/></button>
              <button type="button" disabled={selectedRowIndex < 0} onClick={() => insertRowRelativeToSelection("below")} title="Insert row below" aria-label="Insert row below" className="inline-flex h-8 min-w-8 items-center justify-center gap-0.5 rounded-md border border-border px-2 hover:bg-muted disabled:opacity-40 pointer-coarse:h-9 pointer-coarse:min-w-9"><Plus className="size-3.5" aria-hidden="true"/><ArrowDown className="size-3" aria-hidden="true"/></button>
            </div>
            <span className="hidden h-5 w-px bg-border sm:inline-block" aria-hidden="true" />
            <button type="button" disabled={selectedRowCount === 0 && !selectedCell} onClick={() => selectedRowCount > 0 ? copySelectedRows(true) : copySelected(true)} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted disabled:opacity-40 pointer-coarse:h-9"><Scissors className="size-3.5"/> Cut</button>
            {(rowClipboard?.cut ?? clipboard?.cut) ? <button type="button" onClick={cancelClipboard} title="Cancel the pending cut" className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted pointer-coarse:h-9"><X className="size-3.5"/> Cancel cut</button> : null}
            <button type="button" disabled={selectedRowCount === 0 && !selectedCell} onClick={() => selectedRowCount > 0 ? copySelectedRows(false) : copySelected(false)} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted disabled:opacity-40 pointer-coarse:h-9"><Copy className="size-3.5"/> Copy</button>
            {(rowClipboard || clipboard) && !(rowClipboard?.cut ?? clipboard?.cut) ? <button type="button" onClick={cancelClipboard} title="Cancel the pending copy" className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted pointer-coarse:h-9"><X className="size-3.5"/> Cancel copy</button> : null}
            <div className="inline-flex items-center">
              <button type="button" disabled={!rowClipboard && !(selectedRowCount === 0 && clipboard && selectedCell)} title={selectedRowCount > 0 && clipboard && !rowClipboard ? "Deselect rows to paste the copied cell" : undefined} onClick={() => rowClipboard ? pasteSelectedRows() : pasteSelected("replace")} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted disabled:opacity-40 pointer-coarse:h-9"><ClipboardPaste className="size-3.5"/> Paste</button>
              {rowClipboard && (selectedRowCount > 0 || selectedCell) ? <Menu.Root>
                <Menu.Trigger asChild><button type="button" aria-label="Row paste options" title="Row paste options" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted pointer-coarse:size-9"><MoreHorizontal className="size-3.5"/></button></Menu.Trigger>
                <Menu.Portal><Menu.Content align="start" sideOffset={4} className="z-50 min-w-48 rounded-lg border border-border bg-card p-1 text-sm shadow-panel">
                  <Menu.Item onSelect={() => pasteSelectedRows("above")} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted">Insert rows above</Menu.Item>
                  <Menu.Item onSelect={() => pasteSelectedRows("below")} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted">Insert rows below</Menu.Item>
                </Menu.Content></Menu.Portal>
              </Menu.Root> : selectedRowCount === 0 && clipboard && selectedCell ? <Menu.Root>
                <Menu.Trigger asChild><button type="button" aria-label="More paste options" title="More paste options" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted pointer-coarse:size-9"><MoreHorizontal className="size-3.5"/></button></Menu.Trigger>
                <Menu.Portal><Menu.Content align="start" sideOffset={4} className="z-50 min-w-48 rounded-lg border border-border bg-card p-1 text-sm shadow-panel">
                  <Menu.Item onSelect={() => pasteSelected("shift")} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted">Paste and shift</Menu.Item>
                </Menu.Content></Menu.Portal>
              </Menu.Root> : null}
            </div>
            {selectedRowCount > 0 || selectedCell ? <button type="button" onClick={clearCurrentSelection} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted pointer-coarse:h-9"><Eraser className="size-3.5"/> {selectedRowCount > 0 ? selectedRowCount === 1 ? "Clear row" : "Clear rows" : "Clear cell"}</button> : null}
            {selectedRowCount > 0 || selectedCell ? <button type="button" onClick={removeCurrentSelection} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-destructive hover:bg-muted pointer-coarse:h-9"><Trash2 className="size-3.5"/> {selectedRowCount > 0 ? selectedRowCount === 1 ? "Delete row" : "Delete rows" : "Delete cell"}</button> : null}
            {selectedRowCount > 0 ? (scope.filtered ? <Menu.Root>
              <Menu.Trigger asChild><button type="button" title="Choose whether to select the visible results or the whole dataset" className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted pointer-coarse:h-9"><Check className="size-3.5"/> Select…</button></Menu.Trigger>
              <Menu.Portal><Menu.Content align="start" sideOffset={4} className="z-50 min-w-60 rounded-lg border border-border bg-card p-1 text-sm shadow-panel">
                <Menu.Item onSelect={selectVisibleRows} disabled={visibleRowsSelected} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted data-[disabled]:opacity-40">Select visible results ({scope.visible.toLocaleString("en-US")})</Menu.Item>
                <Menu.Item onSelect={selectAllRows} disabled={allRowsSelected} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted data-[disabled]:opacity-40">Select all dataset records ({scope.total.toLocaleString("en-US")})</Menu.Item>
                <Menu.Item onSelect={cancelRowSelection} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted">Deselect all</Menu.Item>
              </Menu.Content></Menu.Portal>
            </Menu.Root> : <button type="button" onClick={() => allRowsSelected ? cancelRowSelection() : selectAllRows()} title={allRowsSelected ? "Clear the row selection" : "Select every dataset record"} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted pointer-coarse:h-9"><Check className="size-3.5"/> {allRowsSelected ? "Deselect all" : "Select all"}</button>) : null}
            {(processed?.groupKeys.length ?? 0) > 0 ? <button type="button" onClick={() => { if (!commitActiveEdit()) return; setCollapsedGroups(collapsedGroupKeys.length > 0 ? [] : processed?.groupKeys ?? []); }} title={collapsedGroupKeys.length > 0 ? "Expand every group" : "Collapse every group"} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs hover:bg-muted pointer-coarse:h-9">{collapsedGroupKeys.length > 0 ? <ChevronsUpDown className="size-3.5"/> : <ChevronsDownUp className="size-3.5"/>} {collapsedGroupKeys.length > 0 ? "Expand all" : "Collapse all"}</button> : null}
            {selectedRowCount > 0 || selectedCell ? (
              <span className="max-w-64 truncate text-[11px] text-muted-foreground">{selectedRowCount > 0 ? `${selectedRowCount.toLocaleString("en-US")} of ${scope.total.toLocaleString("en-US")} selected${scope.selectedHidden > 0 ? ` · ${scope.selectedHidden.toLocaleString("en-US")} hidden by filters` : ""}` : "Cell selected · Ctrl/Cmd+C, X, V"}</span>
            ) : null}
          <button
            type="button"
            aria-label="Hide workspace controls"
            aria-expanded={true}
            aria-controls="data-table-action-controls"
            title="Hide controls"
            onClick={() => setActionsExpanded(false)}
            className="ml-auto inline-flex size-7 shrink-0 items-center justify-center rounded-md text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring xl:h-8 xl:w-auto xl:gap-1 xl:border xl:border-border xl:bg-background xl:px-2"
          >
            <ChevronUp className="size-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Hide</span>
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            {hasMultipleSheets && sheetNames ? (
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <FileSpreadsheet className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="truncate font-medium text-foreground">{activeSheetName}</span>
                <span className="hidden sm:inline shrink-0">({sheetNames.length} sheets)</span>
              </span>
            ) : null}
            <span className="truncate">
              {selectedRowCount > 0
                ? `${selectedRowCount.toLocaleString("en-US")} selected`
                : searchInput
                  ? `Filter: "${searchInput}"`
                  : hasMultipleSheets
                    ? "· Controls hidden"
                    : "Table controls hidden"}
            </span>
          </div>
          <button
            type="button"
            aria-label="Show workspace controls"
            aria-expanded={false}
            aria-controls="data-table-action-controls"
            title="Show controls"
            onClick={() => setActionsExpanded(true)}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronDown className="size-3.5" aria-hidden="true" />
            <span>Show controls</span>
          </button>
        </div>
      )}
    </div>
    {selectedCell ? (() => {
      const selectedColumn = selectedColumnIndex >= 0 ? sourceColumns[selectedColumnIndex] : undefined;
      const selectedValue = sourceRowsById.get(selectedCell.rowId)?.cells[selectedCell.columnId] ?? null;
      const editingSelected = (interaction.status === "editing" || interaction.status === "committing") && sameCellAddress(interaction.cell, selectedCell);
      const editingRowNumber = selectedRowIndex + 1;
      if (selectedColumn?.calculated) {
        const result = processed?.rows.find((row) => row.id === selectedCell.rowId)?.cells[selectedColumn.id] ?? null;
        return <CalculatedValueBar key={selectedColumn.id} column={selectedColumn} result={result} columns={sourceColumns} rowNumber={editingRowNumber} />;
      }
      return <div className="hidden lg:flex shrink-0 items-center gap-2 border-b border-border bg-card px-3 py-2" aria-label="Selected cell editor">
        <span className="flex min-w-0 flex-col leading-tight">
          <span className={cn("text-[0.62rem] font-semibold uppercase tracking-wide", editingSelected ? "text-primary" : "text-muted-foreground")}>{editingSelected ? "Editing" : "Selected cell"}</span>
          <span className="max-w-40 truncate text-xs font-medium text-muted-foreground">{selectedColumn?.name ?? "Cell"} · Row {editingRowNumber.toLocaleString("en-US")}</span>
        </span>
        <input aria-label={`Edit ${selectedColumn?.name ?? "selected cell"} value`} readOnly={Boolean(selectedColumn?.calculated)} value={editingSelected && interaction.status === "editing" ? interaction.draftText : selectedValue === null ? "" : String(selectedValue)} onFocus={() => { if (!selectedColumn?.calculated) { setBarEditing(true); if (!editingSelected) beginCellEdit(selectedCell); } }} onChange={(event) => { if (!editingSelected) beginCellEdit(selectedCell); transition({ type: "change-draft", draftText: event.target.value }); }} onBlur={() => { if (interactionRef.current.status === "editing") commitActiveEdit(); setBarEditing(false); }} onKeyDown={handleEditorKeyDown} className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-ring focus:ring-1 focus:ring-ring" />
        {barEditing && editingSelected ? <>
          <button type="button" aria-label="Cancel value edit" onMouseDown={(event) => event.preventDefault()} onClick={() => { transition({ type: "cancel" }); setBarEditing(false); focusCell(selectedCell); }} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted"><X className="size-4"/></button>
          <button type="button" aria-label="Save value edit" onMouseDown={(event) => event.preventDefault()} onClick={() => { if (commitActiveEdit()) { setBarEditing(false); focusCell(selectedCell); } }} className="grid size-8 place-items-center rounded-md text-primary hover:bg-muted"><Check className="size-4"/></button>
        </> : selectedColumn?.calculated ? <span className="text-xs text-muted-foreground">Read only</span> : null}
      </div>;
    })() : null}
    <div
      ref={parentRef}
      className="grid-scroll min-h-0 flex-1 overflow-auto bg-card"
      aria-label="Editable data table"
      aria-description="Pinch with two fingers to zoom the table. Workspace actions and navigation stay at their current size."
      onPointerDownCapture={handleGridPointerDown}
      onPointerMoveCapture={handleGridPointerMove}
      onPointerUpCapture={handleGridPointerEnd}
      onPointerCancelCapture={handleGridPointerEnd}
    >
      <div className="box-border" style={{ width: totalWidth, minWidth: totalWidth, zoom: tableZoom }}>
        <div role="row" className="sticky top-0 z-10 flex box-border border-b border-border bg-muted" style={{ width: totalWidth, minWidth: totalWidth }}>
          <div role="columnheader" className="flex h-10 shrink-0 items-center justify-center border-r border-border bg-muted" style={{ width: COLUMN_MANAGER_WIDTH, flexBasis: COLUMN_MANAGER_WIDTH }}>
            <button type="button" aria-label="Settings" title="Settings" onClick={() => setColumnManager(true)} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Settings2 className="size-4"/></button>
          </div>
          {rowNumbers ? (
            <div role="columnheader" className="box-border flex h-10 shrink-0 items-center justify-center border-r border-border bg-muted/70 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground" style={{ width: indexWidth, minWidth: indexWidth, flexBasis: indexWidth }}>No.</div>
          ) : null}
          {colWindow.leftSpacer > 0 ? <div aria-hidden="true" className="shrink-0" style={{ width: colWindow.leftSpacer, flexBasis: colWindow.leftSpacer }} /> : null}
          {colWindow.items.map((column) => {
            const sortEntry = sortsMap.get(column.id);
            const sort = sortEntry?.rule;
            const sortIndex = sortEntry?.index ?? -1;
            const colSourceIdx = sourceColumnIndexById.get(column.id) ?? 0;
            const colIncIdx = includedIndexById.get(column.id) ?? 0;
            return (
              <div key={column.id} role="columnheader" title={column.name === column.sourceName ? typeLabel(column.type) : `Source: ${column.sourceName}`} className="box-border flex h-10 min-w-0 shrink-0 grow-0 items-center border-l border-border" style={{ width: column.width, minWidth: column.width, maxWidth: column.width, flex: `0 0 ${column.width}px` }}>
                <button type="button" onClick={() => toggleHeaderSort(column.id)} className="flex h-full min-w-0 flex-1 items-center gap-2 px-3 text-left hover:bg-background">
                  <span className="min-w-0">
                    <span className="block truncate text-[0.8rem] font-medium leading-tight text-foreground">{column.name}</span>
                    <span className="block text-[0.65rem] leading-tight text-muted-foreground">{typeLabel(column.type)}</span>
                  </span>
                  {sort ? <span className="ml-auto inline-flex items-center text-muted-foreground">{sort.direction === "asc" ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />}{sorts.length > 1 ? <span className="text-xs tabular-nums">{sortIndex + 1}</span> : null}</span> : null}
                </button>
                <Menu.Root onOpenChange={(open) => {
                  if (!open) return;
                  const count = sourceRows.reduce((total, row) => total + (cellTypeError(row.cells[column.id] ?? null, column.type, dateOrder) ? 1 : 0), 0);
                  setColumnTypeIssueSummary({ columnId: column.id, count });
                }}>
                  <Menu.Trigger asChild><button type="button" aria-label={`Options for ${column.name}`} className="hidden size-8 shrink-0 items-center justify-center rounded hover:bg-background md:flex"><MoreHorizontal className="size-4"/></button></Menu.Trigger>
                  <Menu.Portal><Menu.Content style={{ zoom: tableZoom }} side="bottom" align="end" collisionPadding={10} sideOffset={4} className="z-50 max-h-[min(78dvh,560px)] min-w-48 max-w-[calc(100vw-20px)] overflow-y-auto overscroll-contain rounded-lg border border-border bg-card p-1 text-sm shadow-panel">
                    <Menu.Item onSelect={() => { window.requestAnimationFrame(() => { setRenameDraft(column.name); setColumnToRename(column); }); }} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted">Rename column</Menu.Item>
                    <Menu.Item onSelect={() => duplicateDatasetColumn(column.id)} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted">Duplicate column</Menu.Item>
                    <Menu.Item onSelect={() => { addDatasetColumn(colSourceIdx); showToast("Column added"); }} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted">Add column left</Menu.Item>
                    <Menu.Item onSelect={() => { addDatasetColumn(colSourceIdx + 1); showToast("Column added"); }} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted">Add column right</Menu.Item>
                    <Menu.Item disabled={colIncIdx <= 0} onSelect={() => moveColumns([column.id], -1)} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted data-[disabled]:opacity-40">Move left</Menu.Item>
                    <Menu.Item disabled={colIncIdx >= included.length - 1} onSelect={() => moveColumns([column.id], 1)} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted data-[disabled]:opacity-40">Move right</Menu.Item>
                    <Menu.Item onSelect={() => { if (!commitActiveCellBeforeNavigation()) return; const fileName = useStudio.getState().dataset?.meta.fileName; if (!fileName) return; useStudio.getState().setColumnCleanTarget(column.id); navigate(workspacePath(fileName, "clean")); }} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted">Clean values…</Menu.Item>
                    <Menu.Item disabled={Boolean(column.calculated)} onSelect={() => { if (!commitActiveCellBeforeNavigation()) return; const fileName = useStudio.getState().dataset?.meta.fileName; if (!fileName) return; setCalculationSourceColumn(column.id); navigate(workspacePath(fileName, "calculate")); }} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted data-[disabled]:opacity-40">Calculate…</Menu.Item>
                    <Menu.Sub>
                      <Menu.SubTrigger className="flex cursor-pointer items-center justify-between rounded px-2.5 py-2 outline-none hover:bg-muted">Change data type <span>›</span></Menu.SubTrigger>
                      <Menu.Portal><Menu.SubContent style={{ zoom: tableZoom }} align="start" collisionPadding={10} sideOffset={4} className="z-[60] max-h-[min(70dvh,480px)] min-w-44 max-w-[calc(100vw-20px)] overflow-y-auto overscroll-contain rounded-lg border border-border bg-card p-1 text-sm shadow-panel">
                        {(["text", "number", "date", "boolean", "url", "mixed", "empty"] as ColumnType[]).map((type) => (
                          <Menu.Item key={type} onSelect={() => useStudio.getState().updateColumn(column.id, { type, typeLocked: true })} className={cn("flex cursor-pointer items-center justify-between rounded px-2.5 py-2 outline-none hover:bg-muted", column.type === type && "font-semibold text-primary")}>
                            <span>{typeLabel(type)}</span>{column.type === type ? <Check className="size-3.5"/> : null}
                          </Menu.Item>
                        ))}
                        <Menu.Separator className="my-1 h-px bg-border"/>
                        <Menu.Item onSelect={() => { const latest = useStudio.getState(); const values = (latest.dataset?.rows ?? []).map((row) => row.cells[column.id] ?? null); const detected = inferColumnType(values, latest.dateOrder); latest.updateColumn(column.id, { type: detected, typeLocked: true }); }} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted">Auto-detect type</Menu.Item>
                        <Menu.Separator className="my-1 h-px bg-border"/>
                        <Menu.Item disabled className="cursor-default px-2.5 py-2 text-[11px] text-muted-foreground">{columnTypeIssueSummary && columnTypeIssueSummary.columnId === column.id ? `${columnTypeIssueSummary.count} invalid / error values` : "Checking values…"}</Menu.Item>
                      </Menu.SubContent></Menu.Portal>
                    </Menu.Sub>
                    <Menu.Separator className="my-1 h-px bg-border"/>
                    <Menu.Sub>
                      <Menu.SubTrigger className="flex cursor-pointer items-center justify-between rounded px-2.5 py-2 outline-none hover:bg-muted">Cell alignment <span>›</span></Menu.SubTrigger>
                      <Menu.Portal><Menu.SubContent style={{ zoom: tableZoom }} align="start" collisionPadding={10} sideOffset={4} className="z-[60] max-h-[min(70dvh,360px)] min-w-40 max-w-[calc(100vw-20px)] overflow-y-auto overscroll-contain rounded-lg border border-border bg-card p-1 text-sm shadow-panel">
                        <Menu.Item onSelect={() => setColumnAlignment(column.id, "left")} className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-2 outline-none hover:bg-muted"><AlignLeft className="size-4"/> Left</Menu.Item>
                        <Menu.Item onSelect={() => setColumnAlignment(column.id, "center")} className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-2 outline-none hover:bg-muted"><AlignCenter className="size-4"/> Center</Menu.Item>
                        <Menu.Item onSelect={() => setColumnAlignment(column.id, "right")} className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-2 outline-none hover:bg-muted"><AlignRight className="size-4"/> Right</Menu.Item>
                      </Menu.SubContent></Menu.Portal>
                    </Menu.Sub>
                    <Menu.Separator className="my-1 h-px bg-border"/>
                    <Menu.Item onSelect={() => setColumnsIncluded([column.id], false)} className="cursor-pointer rounded px-2.5 py-2 outline-none hover:bg-muted">Hide column</Menu.Item>
                    <Menu.Item onSelect={() => setColumnToDelete(column)} disabled={columns.length <= 1} className="cursor-pointer rounded px-2.5 py-2 text-destructive outline-none hover:bg-muted data-[disabled]:opacity-40">Delete column</Menu.Item>
                  </Menu.Content></Menu.Portal>
                </Menu.Root>
                <button type="button" aria-label={`Options for ${column.name}`} onClick={() => { setMobileColumnPage("actions"); setColumnNameDraft(column.name); setMobileColumnId(column.id); }} className="flex size-9 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-background md:hidden"><MoreHorizontal className="size-4"/></button>
              </div>
            );
          })}
          {colWindow.rightSpacer > 0 ? <div aria-hidden="true" className="shrink-0" style={{ width: colWindow.rightSpacer, flexBasis: colWindow.rightSpacer }} /> : null}
        </div>
        {included.length === 0 ? (
          <div className="flex min-h-32 items-center justify-center px-4 py-8 text-center">
            <div className="max-w-sm"><p className="text-sm font-medium text-foreground">All columns are hidden</p><p className="mt-1 text-xs text-muted-foreground">Open Settings to restore the columns you want to work with.</p><button type="button" onClick={() => setColumnManager(true)} className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-medium hover:bg-muted"><Columns3 className="size-3.5"/> Settings</button></div>
          </div>
        ) : processed.rows.length === 0 ? (
          <div className="space-y-3 px-4 py-8 text-sm text-muted-foreground">
            <p>{search || filters.conditions.length ? "No records match the current search or filters." : "No records are available in the current view."}</p>
            {search || filters.conditions.length ? <Button variant="outline" size="sm" onClick={clearFilters}>Clear search and filters</Button> : null}
          </div>
        ) : (
          <div role="rowgroup" className="relative" style={{ height: virtualizer.getTotalSize(), width: totalWidth }}>
            {virtualizer.getVirtualItems().map((virtual) => {
              const item = view[virtual.index];
              if (!item) return null;
              const isRow = item.kind === "row";
              const isRowSelected = isRow && selectedRowSet.has(item.row.id);
              const isActiveRow = isRow && selectedCell?.rowId === item.row.id;
              const rowEditing = isRow && inlineInteraction?.cell.rowId === item.row.id ? inlineInteraction : null;
              return (
                <div
                  key={item.key}
                  role={item.kind === "separator" ? "presentation" : "row"}
                  aria-selected={isRow ? isRowSelected : undefined}
                  className={cn("group absolute top-0 left-0 box-border", item.kind !== "separator" && "border-b border-border", item.kind === "total" ? "flex flex-col" : "flex", isRow && cutRowIds.has(item.row.id) && "opacity-45 saturate-50")}
                  style={{ height: virtual.size, width: totalWidth, transform: `translateY(${virtual.start}px)` }}
                >
                  <ViewRow
                    item={item}
                    columns={columns}
                    columnsById={columnsById}
                    colWindow={colWindow}
                    totalWidth={totalWidth}
                    rowNumbers={rowNumbers}
                    rowNumberWidth={indexWidth}
                    dateOrder={dateOrder}
                    originalRowsById={originalRowsById}
                    savedRowsById={savedRowsById}
                    sourceRowsById={sourceRowsById}
                    onReset={resetSourceCell}
                    selectedColumnId={isActiveRow ? selectedCell!.columnId : null}
                    editingInteraction={rowEditing}
                    firstRowFocusable={!hasSelection && isRow && item.n === 1}
                    rowSelected={isRowSelected}
                    collapsed={item.kind === "group" ? collapsedSet.has(item.key) : false}
                    onSelectCell={selectCell}
                    onBeginEdit={beginCellEdit}
                    onCellKeyDown={handleCellKeyDown}
                    onEditorKeyDown={handleEditorKeyDown}
                    onEditorFocus={handleEditorFocus}
                    onChangeDraft={handleChangeDraft}
                    onCommit={commitActiveEdit}
                    onCancel={handleCancelEdit}
                    onTouchPointerDown={handleTouchPointerDown}
                    onTouchPointerMove={handleTouchPointerMove}
                    onTouchPointerUp={handleTouchPointerUp}
                    onTouchPointerCancel={handleTouchPointerCancel}
                    inputRef={inputRef}
                    registerCellElement={registerCellElement}
                    onToggleGroup={toggleGroup}
                    onToggleRowSelection={toggleRowSelection}
                  />
                  {isRowSelected ? <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2] bg-primary/10 ring-1 ring-inset ring-primary" /> : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
    </div>
    <ColumnManagerDialog open={columnManagerOpen} onOpenChange={setColumnManager} columns={sourceColumns} onSetColumnsIncluded={setColumnsIncluded} onDeleteColumns={removeDatasetColumns} onMoveColumns={moveColumns} onRenameColumn={(id, name) => useStudio.getState().updateColumn(id, { name })} />
    <Modal open={pendingRemove !== null} onOpenChange={(open) => !open && setPendingRemove(null)} title={pendingRemove?.kind === "cell" ? "Delete this cell?" : pendingRemove?.ids.length === 1 ? "Delete this row?" : "Delete selected rows?"}>
      {pendingRemove ? <>
        <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{pendingRemove.kind === "rows" ? pendingRemove.description : "Delete this cell and shift the values below it up in this column? Other columns remain unchanged. This can be undone."}</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setPendingRemove(null)}>Cancel</Button>
          <Button variant="danger" onClick={confirmRemoveSelection}>{pendingRemove.kind === "cell" ? "Delete and shift up" : pendingRemove.ids.length === 1 ? "Delete row" : `Delete ${pendingRemove.ids.length.toLocaleString("en-US")} rows`}</Button>
        </div>
      </> : null}
    </Modal>
    <Modal open={columnToDelete !== null} onOpenChange={(open) => !open && setColumnToDelete(null)} title="Delete this column?">
      {columnToDelete ? <>
        <p className="text-sm text-muted-foreground">Delete <strong className="font-semibold text-foreground">{columnToDelete.name}</strong> and all its values? This can be undone from History.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setColumnToDelete(null)}>Cancel</Button>
          <Button variant="danger" onClick={() => {
            const issue = removeDatasetColumns([columnToDelete.id]);
            if (issue) setClipboardMessage(issue);
            else showToast("Column deleted. Undo is available in History.");
            setColumnToDelete(null);
          }}>Delete column</Button>
        </div>
      </> : null}
    </Modal>
    <Modal open={columnToRename !== null} onOpenChange={(open) => { if (!open) setColumnToRename(null); }} title="Rename column">
      {columnToRename ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = renameDraft.trim();
            if (!trimmed) return;
            useStudio.getState().updateColumn(columnToRename.id, { name: trimmed });
            setColumnToRename(null);
          }}
          className="space-y-4"
        >
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Column name</span>
            <Input
              autoFocus
              aria-label="Column name"
              value={renameDraft}
              onChange={(event) => setRenameDraft(event.target.value)}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setColumnToRename(null)}>Cancel</Button>
            <Button type="submit" disabled={!renameDraft.trim()}>Save name</Button>
          </div>
        </form>
      ) : null}
    </Modal>
    <Dialog.Root open={Boolean(mobileColumn)} onOpenChange={(open) => { if (!open) setMobileColumnId(null); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fade-in fixed inset-0 z-[70] bg-slate-950/40 backdrop-blur-[2px]" />
        <Dialog.Content aria-describedby={undefined} className="sheet-in docbit-sheet-above-nav docbit-sheet-edge fixed inset-x-0 bottom-0 z-[80] flex max-h-[82dvh] flex-col overflow-hidden rounded-t-2xl border border-b-0 border-border bg-card shadow-2xl outline-none">
          <div className="docbit-sheet-header flex items-center justify-between border-b border-border px-5 py-4">
            <div className="min-w-0"><Dialog.Title className="font-semibold text-foreground">{mobileColumnPage === "actions" ? "Column actions" : mobileColumnPage === "type" ? "Change data type" : mobileColumnPage === "alignment" ? "Cell alignment" : "Rename column"}</Dialog.Title><p className="mt-0.5 truncate text-xs text-muted-foreground">{mobileColumn?.name}</p></div>
            <Dialog.Close asChild><button type="button" aria-label="Close column actions" className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><X size={18}/></button></Dialog.Close>
          </div>
      {mobileColumn ? <div className="min-h-0 space-y-1 overflow-y-auto px-3 pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
        {mobileColumnPage !== "actions" ? <button type="button" onClick={() => setMobileColumnPage("actions")} className="mb-2 min-h-11 w-full rounded-lg px-3 text-left text-sm text-primary">‹ Back to column actions</button> : null}
        {mobileColumnPage === "actions" ? <>
          {([
            ["Rename column", () => setMobileColumnPage("rename"), false],
            ["Duplicate column", () => { duplicateDatasetColumn(mobileColumn.id); setMobileColumnId(null); }, false],
            ["Add column left", () => { addDatasetColumn(sourceColumns.findIndex((item) => item.id === mobileColumn.id)); setMobileColumnId(null); showToast("Column added"); }, false],
            ["Add column right", () => { addDatasetColumn(sourceColumns.findIndex((item) => item.id === mobileColumn.id) + 1); setMobileColumnId(null); showToast("Column added"); }, false],
            ["Move left", () => { moveColumns([mobileColumn.id], -1); setMobileColumnId(null); }, included.findIndex((item) => item.id === mobileColumn.id) <= 0],
            ["Move right", () => { moveColumns([mobileColumn.id], 1); setMobileColumnId(null); }, included.findIndex((item) => item.id === mobileColumn.id) >= included.length - 1],
            ["Clean values…", () => { if (!commitActiveCellBeforeNavigation()) return; const fileName = useStudio.getState().dataset?.meta.fileName; if (!fileName) return; useStudio.getState().setColumnCleanTarget(mobileColumn.id); setMobileColumnId(null); navigate(workspacePath(fileName, "clean")); }, false],
            ["Calculate…", () => { if (!commitActiveCellBeforeNavigation()) return; const fileName = useStudio.getState().dataset?.meta.fileName; if (!fileName) return; setCalculationSourceColumn(mobileColumn.id); setMobileColumnId(null); navigate(workspacePath(fileName, "calculate")); }, Boolean(mobileColumn.calculated)],
            ["Change data type", () => setMobileColumnPage("type"), false],
            ["Cell alignment", () => setMobileColumnPage("alignment"), false],
            ["Hide column", () => { setColumnsIncluded([mobileColumn.id], false); setMobileColumnId(null); }, false],
            ["Delete column", () => { setMobileColumnId(null); setColumnToDelete(mobileColumn); }, sourceColumns.length <= 1],
          ] as Array<[string, () => void, boolean]>).map(([label, action, disabled]) => <button key={label} type="button" disabled={disabled} onClick={action} className={cn("block min-h-11 w-full rounded-lg px-3 text-left text-sm hover:bg-muted disabled:opacity-40", label === "Delete column" && "text-destructive")}>{label}</button>)}
        </> : mobileColumnPage === "type" ? <>
          {(["text", "number", "date", "boolean", "url", "mixed", "empty"] as ColumnType[]).map((type) => <button key={type} type="button" onClick={() => { useStudio.getState().updateColumn(mobileColumn.id, { type, typeLocked: true }); setMobileColumnId(null); }} className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-sm hover:bg-muted">{typeLabel(type)} {mobileColumn.type === type ? <Check className="size-4"/> : null}</button>)}
          <button type="button" onClick={() => { const latest = useStudio.getState(); const type = inferColumnType((latest.dataset?.rows ?? []).map((row) => row.cells[mobileColumn.id] ?? null), latest.dateOrder); latest.updateColumn(mobileColumn.id, { type, typeLocked: true }); setMobileColumnId(null); }} className="min-h-11 w-full rounded-lg px-3 text-left text-sm hover:bg-muted">Auto-detect type</button>
        </> : mobileColumnPage === "alignment" ? (["left", "center", "right"] as const).map((align) => <button key={align} type="button" onClick={() => { setColumnAlignment(mobileColumn.id, align); setMobileColumnId(null); }} className="block min-h-11 w-full rounded-lg px-3 text-left text-sm capitalize hover:bg-muted">{align}</button>) : <div className="space-y-3 p-1">
          <input aria-label="Column name" value={columnNameDraft} onChange={(event) => setColumnNameDraft(event.target.value)} className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm" />
          <button type="button" disabled={!columnNameDraft.trim()} onClick={() => { useStudio.getState().updateColumn(mobileColumn.id, { name: columnNameDraft }); setMobileColumnId(null); }} className="min-h-11 w-full rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-40">Save name</button>
        </div>}
      </div> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
    <BottomSheet
      cellEditor
      open={mobileEditorOpen}
      onOpenChange={(open) => { if (open) { setMobileEditorOpen(true); return; } if (!commitActiveEdit()) return; setMobileEditorOpen(false); }}
      title="Edit cell"
      subtitle={selectedColumnIndex >= 0 && selectedCell ? `${sourceColumns[selectedColumnIndex]?.name ?? "Selected value"} · Row ${(selectedRowIndex + 1).toLocaleString("en-US")}` : "Selected value"}
      headerHint="Enter to save"
      initialHeight="82dvh"
      footer={
        <>
          <button
            type="button"
            onClick={() => { transition({ type: "cancel" }); setMobileEditorOpen(false); }}
            className="h-11 flex-1 rounded-lg border border-border text-sm font-medium text-foreground hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => { if (commitActiveEdit()) setMobileEditorOpen(false); }}
            className="h-11 flex-1 rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
          >
            Save cell
          </button>
        </>
      }
    >
      <div data-cell-editor-surface className="space-y-2 p-4">
        <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
          <span>Value</span>
          <input
            ref={mobileInputRef}
            autoFocus
            value={interaction.status === "editing" ? interaction.draftText : ""}
            onChange={(event) => transition({ type: "change-draft", draftText: event.target.value })}
            onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); if (commitActiveEdit()) setMobileEditorOpen(false); } else handleEditorKeyDown(event); }}
            enterKeyHint="done"
            aria-label="Edit full cell value"
            className="h-11 w-full rounded-lg border border-border bg-background px-3 text-base text-foreground outline-none focus:border-ring focus:ring-1 focus:ring-ring"
          />
        </label>
        {interaction.status === "editing" && interaction.error ? <p role="alert" className="text-xs text-destructive">{interaction.error}</p> : null}
      </div>
    </BottomSheet>
    </div>
  );
}

function ColumnManagerDialog({
  open, onOpenChange, columns, onSetColumnsIncluded, onDeleteColumns, onMoveColumns, onRenameColumn,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  columns: Column[];
  onSetColumnsIncluded: (ids: string[], included: boolean) => void;
  onDeleteColumns: (ids: string[]) => string | null;
  onMoveColumns: (ids: string[], direction: -1 | 1) => void;
  onRenameColumn: (id: string, name: string) => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [editingColumnId, setEditingColumnId] = useState<string | null>(null);
  const [editingColumnName, setEditingColumnName] = useState("");
  const overlayHistoryRef = useRef(false);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  useEffect(() => {
    if (!open) return;
    window.history.pushState({ docbitOverlay: "manage-columns" }, "", window.location.href);
    overlayHistoryRef.current = true;
    const closeOnBack = () => { overlayHistoryRef.current = false; onOpenChangeRef.current(false); };
    window.addEventListener("popstate", closeOnBack);
    return () => {
      window.removeEventListener("popstate", closeOnBack);
      if (overlayHistoryRef.current && window.history.state?.docbitOverlay === "manage-columns") {
        overlayHistoryRef.current = false;
        window.history.back();
      }
    };
  }, [open]);
  useEffect(() => { if (open) { setSelectedIds([]); setActionMessage(null); } }, [open]);
  const selected = new Set(selectedIds);
  const selectedCount = selectedIds.filter((id) => columns.some((column) => column.id === id)).length;
  const allSelected = columns.length > 0 && selectedCount === columns.length;
  const visibleColumns = columns.filter((column) => column.included);
  const hiddenColumns = columns.filter((column) => !column.included);
  const orderedColumns = [...visibleColumns, ...hiddenColumns];
  const visiblePosition = new Map(visibleColumns.map((column, index) => [column.id, index] as const));
  function toggle(id: string, checked: boolean) { setSelectedIds((current) => checked ? [...new Set([...current, id])] : current.filter((item) => item !== id)); }
  function deleteSelected() {
    const ids = columns.filter((column) => selected.has(column.id)).map((column) => column.id);
    if (!ids.length || columns.length - ids.length < 1) return;
    const names = columns.filter((column) => selected.has(column.id)).map((column) => column.name);
    if (!window.confirm(`Delete ${ids.length} selected column${ids.length === 1 ? "" : "s"} and all their values?\n\n${names.slice(0, 5).join(", ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}\n\nThis can be undone.`)) return;
    const issue = onDeleteColumns(ids);
    if (issue) { setActionMessage(issue); return; }
    onOpenChange(false);
  }
  const panel = <>
    <div className="docbit-sheet-header flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-4"><div className="min-w-0"><h2 id="settings-heading" className="text-base font-semibold text-foreground">Editor Settings</h2><p className="mt-0 text-xs leading-relaxed text-muted-foreground">Control editor display and manage the columns included in your report.</p></div><button type="button" aria-label="Close settings" onClick={() => onOpenChange(false)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted"><X className="size-4"/></button></div>
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-3"><button type="button" onClick={() => setSelectedIds(allSelected ? [] : columns.map((column) => column.id))} className="inline-flex min-w-0 items-center gap-2 text-xs font-medium text-primary hover:underline"><span className="grid size-4 place-items-center rounded border border-primary">{allSelected ? <Check className="size-3"/> : null}</span>{allSelected ? "Deselect all" : "Select all columns"}</button><span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{selectedCount}/{columns.length}</span></div>
    <div className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 py-2">{actionMessage ? <p role="alert" className="mb-2 rounded-lg border border-amber-200 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-200">{actionMessage}</p> : null}{visibleColumns.length ? <p className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Visible columns</p> : null}
      {orderedColumns.map((column, index) => { const visibleIndex = visiblePosition.get(column.id) ?? -1; const canMoveUp = visibleIndex > 0; const canMoveDown = visibleIndex >= 0 && visibleIndex < visibleColumns.length - 1; const finishRename = () => { const name = editingColumnName.trim(); if (name && name !== column.name) onRenameColumn(column.id, name); setEditingColumnId(null); }; return <div key={column.id}>{index === visibleColumns.length && hiddenColumns.length ? <p className="px-2 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Hidden columns</p> : null}<div className="flex min-w-0 items-center gap-2 rounded-xl border border-transparent px-2 py-2.5 hover:border-border hover:bg-muted/60"><input type="checkbox" checked={selected.has(column.id)} onChange={(event) => toggle(column.id, event.target.checked)} className="size-4 shrink-0 accent-primary" aria-label={`Select ${column.name} for deletion`}/><span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-[11px] font-semibold text-muted-foreground">{index + 1}</span><span className="min-w-0 flex-1">{editingColumnId === column.id ? <input autoFocus value={editingColumnName} onChange={(event) => setEditingColumnName(event.target.value)} onBlur={finishRename} onKeyDown={(event) => { if (event.key === "Enter") finishRename(); if (event.key === "Escape") setEditingColumnId(null); }} aria-label={`Rename ${column.name}`} className="h-8 w-full rounded-md border border-ring bg-background px-2 text-sm text-foreground outline-none"/> : <button type="button" onClick={() => { setEditingColumnId(column.id); setEditingColumnName(column.name); }} className="block max-w-full truncate text-left text-sm font-medium text-foreground hover:text-primary" title="Rename column">{column.name}<span className="ml-1.5 text-[10px] font-normal text-muted-foreground">Edit name</span></button>}<span className="block text-[11px] text-muted-foreground">{typeLabel(column.type)}{column.calculated ? " · calculated" : ""}</span></span>{column.included ? <div className="flex shrink-0 items-center gap-0.5"><button type="button" disabled={!canMoveUp} onClick={() => onMoveColumns([column.id], -1)} aria-label={`Move ${column.name} left`} title="Move left" className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-25"><ArrowUp className="size-4"/></button><button type="button" disabled={!canMoveDown} onClick={() => onMoveColumns([column.id], 1)} aria-label={`Move ${column.name} right`} title="Move right" className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-25"><ArrowDown className="size-4"/></button></div> : null}<button type="button" onClick={() => onSetColumnsIncluded([column.id], !column.included)} aria-label={column.included ? `Hide ${column.name}` : `Show ${column.name}`} title={column.included ? "Click to hide this column" : "Click to show this column"} className={cn("inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[10px] font-semibold", column.included ? "bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-white dark:hover:bg-emerald-400" : "bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground")}>{column.included ? <Eye className="size-3"/> : <EyeOff className="size-3"/>}{column.included ? "Visible" : "Hidden"}</button></div></div>; })}
    </div>
    <div className="shrink-0 border-t border-border bg-card px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom,0px))]"><div className="mb-2 grid grid-cols-2 gap-2"><button type="button" disabled={!selectedCount || !columns.some((column) => selected.has(column.id) && column.included)} onClick={() => { onSetColumnsIncluded(columns.filter((column) => selected.has(column.id)).map((column) => column.id), false); setActionMessage("Selected columns hidden."); }} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-border px-2 text-xs font-semibold hover:bg-muted disabled:opacity-40"><EyeOff className="size-3.5"/>Hide selected</button><button type="button" disabled={!selectedCount || !columns.some((column) => selected.has(column.id) && !column.included)} onClick={() => { onSetColumnsIncluded(columns.filter((column) => selected.has(column.id)).map((column) => column.id), true); setActionMessage("Selected columns restored."); }} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-border px-2 text-xs font-semibold hover:bg-muted disabled:opacity-40"><Eye className="size-3.5"/>Restore selected</button></div><button type="button" disabled={!selectedCount || columns.length - selectedCount < 1} onClick={deleteSelected} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-3 text-xs font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-40"><Trash2 className="size-3.5"/>Delete selected ({selectedCount})</button>{columns.length - selectedCount < 1 && selectedCount > 0 ? <p className="mt-2 text-center text-[11px] text-muted-foreground">At least one column must remain in the dataset.</p> : null}</div>
  </>;
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <Dialog.Portal>
        <Dialog.Overlay className="fade-in fixed inset-0 z-[70] bg-slate-950/40 backdrop-blur-[2px]" />
        <Dialog.Content aria-labelledby="settings-heading" aria-describedby={undefined} aria-modal={false} className="sheet-in docbit-sheet-above-nav docbit-sheet-centered fixed inset-x-0 bottom-0 z-[80] flex max-h-[min(82dvh,48rem)] flex-col overflow-hidden rounded-t-2xl border border-b-0 border-border bg-card shadow-2xl outline-none md:inset-x-1/2 md:top-1/2 md:bottom-auto md:w-[min(680px,calc(100vw-2rem))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:border-b">
          {panel}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function CalculatedValueBar({ column, result, columns, rowNumber }: { column: Column; result: Cell; columns: Column[]; rowNumber: number }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(column.calculated?.formula ?? "");
  const [error, setError] = useState<string | null>(null);
  function save() {
    const issue = lintFormula(draft, columns, column.id);
    if (!draft.trim() || issue) { setError(issue ?? "Enter a formula."); return; }
    if (draft !== column.calculated?.formula) useStudio.getState().updateCalc(column.id, draft);
    setEditing(false);
    setError(null);
  }
  return <div className="hidden lg:flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-2" aria-label="Calculated cell formula">
    <span className="flex min-w-0 flex-col leading-tight">
      <span className="text-[0.62rem] font-semibold uppercase tracking-wide text-muted-foreground">Formula</span>
      <span className="max-w-40 truncate text-xs font-medium">{column.name} · Row {rowNumber.toLocaleString("en-US")}</span>
    </span>
    {editing ? <input autoFocus aria-label={`Formula for ${column.name}`} value={draft} onChange={(event) => { setDraft(event.target.value); setError(null); }} onKeyDown={(event) => { if (event.key === "Enter") save(); if (event.key === "Escape") { setEditing(false); setError(null); } }} className="h-9 min-w-32 flex-1 rounded-lg border border-input bg-background px-3 font-mono text-sm" /> :
      <code className="min-w-0 flex-1 truncate text-sm" title={column.calculated?.formula}>{column.calculated?.formula}</code>}
    <span className="max-w-48 truncate text-xs text-muted-foreground" title={result === null ? "Blank" : String(result)}>Result · {formatCell(result, column) || "Blank"}</span>
    {editing ? <>
      <button type="button" onClick={() => { setEditing(false); setError(null); }} className="rounded-md border border-border px-2 py-1 text-xs">Cancel</button>
      <button type="button" onClick={save} className="rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground">Save formula</button>
    </> : <button type="button" onClick={() => { setDraft(column.calculated?.formula ?? ""); setError(null); setEditing(true); }} className="rounded-md border border-border px-2 py-1 text-xs">Edit formula</button>}
    {error ? <p role="alert" className="w-full text-xs text-destructive">{error}</p> : null}
    {editing ? <p className="w-full text-xs text-muted-foreground">Saving updates the entire calculated column.</p> : null}
  </div>;
}

type ColumnWindow = {
  items: ProcessResult["included"];
  firstIndex: number;
  leftSpacer: number;
  rightSpacer: number;
};

const ViewRow = memo(function ViewRow({
  item,
  columns,
  columnsById,
  colWindow,
  totalWidth,
  rowNumbers,
  rowNumberWidth,
  dateOrder,
  originalRowsById,
  savedRowsById,
  sourceRowsById,
  onReset,
  selectedColumnId,
  editingInteraction,
  firstRowFocusable,
  rowSelected,
  collapsed,
  onSelectCell,
  onBeginEdit,
  onCellKeyDown,
  onEditorKeyDown,
  onEditorFocus,
  onChangeDraft,
  onCommit,
  onCancel,
  onTouchPointerDown,
  onTouchPointerMove,
  onTouchPointerUp,
  onTouchPointerCancel,
  inputRef,
  registerCellElement,
  onToggleGroup,
  onToggleRowSelection,
}: {
  item: ViewItem;
  columns: Column[];
  columnsById: Map<string, Column>;
  colWindow: ColumnWindow;
  totalWidth: number;
  rowNumbers: boolean;
  rowNumberWidth: number;
  dateOrder: "dmy" | "mdy";
  originalRowsById: Map<string, DataRow>;
  savedRowsById: Map<string, DataRow>;
  sourceRowsById: Map<string, DataRow>;
  onReset: (rowId: string, columnId: string) => void;
  selectedColumnId: string | null;
  editingInteraction: Extract<CellInteractionState, { status: "editing" | "committing" }> | null;
  firstRowFocusable: boolean;
  rowSelected: boolean;
  collapsed: boolean;
  onSelectCell: (cell: CellAddress) => boolean;
  onBeginEdit: (cell: CellAddress, initialKey?: string, selectAllOnFocus?: boolean) => boolean;
  onCellKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>, cell: CellAddress) => void;
  onEditorKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  onEditorFocus: (session: Extract<CellInteractionState, { status: "editing" }>, input: HTMLInputElement) => void;
  onChangeDraft: (draftText: string) => void;
  onCommit: () => boolean;
  onCancel: () => void;
  onTouchPointerDown: (event: ReactPointerEvent<HTMLDivElement>, cell: CellAddress) => void;
  onTouchPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onTouchPointerUp: (event: ReactPointerEvent<HTMLDivElement>, cell: CellAddress) => void;
  onTouchPointerCancel: () => void;
  inputRef: { current: HTMLInputElement | null };
  registerCellElement: (cell: CellAddress, element: HTMLDivElement | null) => void;
  onToggleGroup: (key: string) => void;
  onToggleRowSelection: (rowId: string, checked: boolean) => void;
}) {
  if (item.kind === "separator") return <div aria-hidden="true" className="h-full w-full bg-card" />;
  if (item.kind === "group") {
    return (
      <div
        role="cell"
        className="flex h-full w-full items-center gap-2 bg-accent text-sm font-medium text-accent-foreground"
        style={{ paddingLeft: COLUMN_MANAGER_WIDTH + (rowNumbers ? rowNumberWidth : 0) + 8 + item.depth * 18 }}
      >
        <button type="button" aria-expanded={!collapsed} aria-label={`${collapsed ? "Expand" : "Collapse"} ${item.label}`} onClick={() => onToggleGroup(item.key)} className="grid size-6 shrink-0 place-items-center rounded hover:bg-background/40"><ChevronDown className={cn("size-4 transition-transform", collapsed && "-rotate-90")} /></button>
        <span className="min-w-0 truncate">{item.label}</span>
        <span className="shrink-0 rounded-full bg-background/50 px-2 py-0.5 text-[11px] font-normal tabular-nums text-muted-foreground">{item.count.toLocaleString("en-US")} {item.count === 1 ? "record" : "records"}</span>
      </div>
    );
  }
  if (item.kind === "total") {
    const isGrand = item.variant === "grand";
    const metricByColId = new Map(item.metrics.map((entry) => [entry.columnId, entry] as const));
    return (
      <div className="flex h-full min-w-0 flex-col" style={{ width: totalWidth, minWidth: totalWidth }}>
        <div className={cn("flex h-[23px] shrink-0 items-center px-3 text-[0.68rem] font-semibold tracking-wide", isGrand ? "bg-primary text-primary-foreground" : "bg-muted text-foreground")}>
          {item.label}
        </div>
        <div className={cn("flex min-h-0 flex-1", isGrand ? "bg-primary/10" : "bg-muted/40")}>
          <CellFrame width={COLUMN_MANAGER_WIDTH} align="left" tone={isGrand ? "grand-value" : "sub-value"} />
          {rowNumbers ? <CellFrame width={rowNumberWidth} align="center" tone={isGrand ? "grand-value" : "sub-value"} rowNumber /> : null}
          {colWindow.leftSpacer > 0 ? <div aria-hidden="true" className="shrink-0" style={{ width: colWindow.leftSpacer, flexBasis: colWindow.leftSpacer }} /> : null}
          {colWindow.items.map((column) => {
            const metric = metricByColId.get(column.id);
            return <CellFrame key={column.id} width={column.width} align={column.align} tone={isGrand ? "grand-value" : "sub-value"} text={metric ? formatMetric(metric, columns) : ""} strong numeric />;
          })}
          {colWindow.rightSpacer > 0 ? <div aria-hidden="true" className="shrink-0" style={{ width: colWindow.rightSpacer, flexBasis: colWindow.rightSpacer }} /> : null}
        </div>
      </div>
    );
  }
  const zebra = item.n % 2 === 0;
  const original = originalRowsById.get(item.row.id);
  const source = sourceRowsById.get(item.row.id);
  const saved = savedRowsById.get(item.row.id);
  return (
    <>
      <div role="cell" className={cn("flex shrink-0 items-center justify-center border-r border-border", zebra ? "bg-muted/20" : "bg-card")} style={{ width: COLUMN_MANAGER_WIDTH, flexBasis: COLUMN_MANAGER_WIDTH }}><input type="checkbox" aria-label={`Select row ${item.n}`} checked={rowSelected} onChange={(event) => onToggleRowSelection(item.row.id, event.target.checked)} onClick={(event) => event.stopPropagation()} className="size-3.5 cursor-pointer accent-primary" /></div>
      {rowNumbers ? <CellFrame width={rowNumberWidth} align="center" text={formatRowNumber(item.n)} zebra={zebra} numeric rowNumber /> : null}
      {colWindow.leftSpacer > 0 ? <div aria-hidden="true" className="shrink-0" style={{ width: colWindow.leftSpacer, flexBasis: colWindow.leftSpacer }} /> : null}
      {colWindow.items.map((column, offsetIdx) => {
        const columnIndex = colWindow.firstIndex + offsetIdx;
        const value = item.row.cells[column.id] ?? null;
        const full = columnsById.get(column.id);
        const text = full ? formatCell(value, full) : value === null ? "" : String(value);
        const sourceValue = source?.cells[column.id] ?? null;
        const modified = Boolean(original && !Object.is(original.cells[column.id] ?? null, sourceValue));
        const selected = selectedColumnId === column.id;
        const cellInteraction = editingInteraction && editingInteraction.cell.columnId === column.id ? editingInteraction : null;
        return (
          <EditableCellFrame
            key={column.id}
            rowId={item.row.id}
            column={full!}
            width={column.width}
            align={column.align}
            text={text}
            zebra={zebra}
            numeric={full?.type === "number"}
            typeError={full ? cellTypeError(value, full.type, dateOrder) : null}
            modified={modified}
            selected={selected}
            focusable={selected || (firstRowFocusable && columnIndex === 0)}
            cellInteraction={cellInteraction}
            onSelectCell={onSelectCell}
            onBeginEdit={onBeginEdit}
            onCellKeyDown={onCellKeyDown}
            onEditorKeyDown={onEditorKeyDown}
            onEditorFocus={onEditorFocus}
            onChangeDraft={onChangeDraft}
            onCommit={onCommit}
            onCancel={onCancel}
            onTouchPointerDown={onTouchPointerDown}
            onTouchPointerMove={onTouchPointerMove}
            onTouchPointerUp={onTouchPointerUp}
            onTouchPointerCancel={onTouchPointerCancel}
            inputRef={inputRef}
            registerCellElement={registerCellElement}
            onReset={onReset}
            rowNumber={item.n}
          />
        );
      })}
      {colWindow.rightSpacer > 0 ? <div aria-hidden="true" className="shrink-0" style={{ width: colWindow.rightSpacer, flexBasis: colWindow.rightSpacer }} /> : null}
    </>
  );
});

const EditableCellFrame = memo(function EditableCellFrame({
  rowId,
  column,
  width,
  align,
  text,
  zebra,
  numeric,
  typeError,
  modified,
  selected,
  focusable,
  cellInteraction,
  onSelectCell,
  onBeginEdit,
  onCellKeyDown,
  onEditorKeyDown,
  onEditorFocus,
  onChangeDraft,
  onCommit,
  onCancel,
  onTouchPointerDown,
  onTouchPointerMove,
  onTouchPointerUp,
  onTouchPointerCancel,
  inputRef,
  registerCellElement,
  onReset,
  rowNumber,
}: {
  rowId: string;
  column: Column;
  width: number;
  align: "left" | "center" | "right";
  text: string;
  zebra: boolean;
  numeric: boolean;
  typeError: string | null;
  modified: boolean;
  selected: boolean;
  focusable: boolean;
  cellInteraction: Extract<CellInteractionState, { status: "editing" | "committing" }> | null;
  onSelectCell: (cell: CellAddress) => boolean;
  onBeginEdit: (cell: CellAddress, initialKey?: string, selectAllOnFocus?: boolean) => boolean;
  onCellKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>, cell: CellAddress) => void;
  onEditorKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  onEditorFocus: (session: Extract<CellInteractionState, { status: "editing" }>, input: HTMLInputElement) => void;
  onChangeDraft: (draftText: string) => void;
  onCommit: () => boolean;
  onCancel: () => void;
  onTouchPointerDown: (event: ReactPointerEvent<HTMLDivElement>, cell: CellAddress) => void;
  onTouchPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onTouchPointerUp: (event: ReactPointerEvent<HTMLDivElement>, cell: CellAddress) => void;
  onTouchPointerCancel: () => void;
  inputRef: { current: HTMLInputElement | null };
  registerCellElement: (cell: CellAddress, element: HTMLDivElement | null) => void;
  onReset: (rowId: string, columnId: string) => void;
  rowNumber?: number;
}) {
  const [expandedWidth, setExpandedWidth] = useState(width);
  const [expanded, setExpanded] = useState(false);
  const cellRef = useRef<HTMLDivElement | null>(null);
  const editable = !column.calculated;
  const address = useMemo<CellAddress>(() => ({ rowId, columnId: column.id }), [rowId, column.id]);
  const cellDomRef = useCallback((element: HTMLDivElement | null) => {
    cellRef.current = element;
    registerCellElement(address, element);
  }, [registerCellElement, address]);

  useEffect(() => {
    if (!expanded) return;
    const collapseOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !cellRef.current?.contains(event.target)) setExpanded(false);
    };
    document.addEventListener("pointerdown", collapseOutside, true);
    return () => document.removeEventListener("pointerdown", collapseOutside, true);
  }, [expanded]);

  function selectOrExpand(event: React.MouseEvent<HTMLDivElement>) {
    onSelectCell(address);
    event.currentTarget.focus({ preventScroll: true });
    if (expanded) { setExpanded(false); return; }
    const content = event.currentTarget.querySelector<HTMLElement>("[data-cell-content]");
    if (!content || content.scrollWidth <= content.clientWidth + 1) return;
    const grid = event.currentTarget.closest<HTMLElement>(".grid-scroll");
    const maxWidth = Math.min(520, Math.max(width, window.innerWidth - 32));
    const nextWidth = Math.max(width, Math.min(maxWidth, content.scrollWidth + 28));
    setExpandedWidth(nextWidth);
    setExpanded(nextWidth > width);
    if (grid && nextWidth > width) {
      window.requestAnimationFrame(() => {
        const cellRect = cellRef.current?.getBoundingClientRect();
        const gridRect = grid.getBoundingClientRect();
        if (cellRect && cellRect.right + Math.max(nextWidth - width, 0) > gridRect.right - 8) {
          grid.scrollLeft += cellRect.right + (nextWidth - width) - gridRect.right + 16;
        }
      });
    }
  }

  if (cellInteraction?.status === "editing") {
    return (
      <div
        ref={cellDomRef}
        data-cell-key={JSON.stringify([rowId, column.id])}
        data-cell-editor-surface
        role="gridcell"
        aria-selected="true"
        className="hidden lg:flex box-border h-full shrink-0 items-center gap-1 border-l-2 border-primary bg-card px-1"
        style={{ width, minWidth: width, maxWidth: width, flex: `0 0 ${width}px` }}
        title={`Editing ${column.name} · Row ${rowNumber ?? ""}${cellInteraction.error ? ` · ${cellInteraction.error}` : ""}`}
      >
        <input
          ref={inputRef}
          autoFocus
          enterKeyHint="go"
          aria-label={`Edit ${column.name}`}
          aria-invalid={Boolean(cellInteraction.error)}
          value={cellInteraction.draftText}
          onChange={(event) => onChangeDraft(event.target.value)}
          onFocus={(event) => onEditorFocus(cellInteraction, event.currentTarget)}
          onKeyDown={onEditorKeyDown}
          className={cn("min-w-0 flex-1 rounded bg-background px-1.5 py-1 text-xs text-foreground outline-none", cellInteraction.error && "ring-1 ring-destructive")}
        />
        <button type="button" title="Save correction" aria-label="Save correction" className="grid size-7 shrink-0 place-items-center rounded-md text-primary hover:bg-muted" onMouseDown={(event) => event.preventDefault()} onClick={onCommit}><Check className="size-4"/></button>
        <button type="button" title="Cancel edit" aria-label="Cancel edit" className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted" onMouseDown={(event) => event.preventDefault()} onClick={onCancel}><X className="size-4"/></button>
        {modified ? <button type="button" title="Reset to imported value" aria-label="Reset to imported value" className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted" onMouseDown={(event) => event.preventDefault()} onClick={() => { onReset(rowId, column.id); onCancel(); }}>↺</button> : null}
      </div>
    );
  }

  if (cellInteraction?.status === "committing") {
    return (
      <div ref={cellDomRef} data-cell-key={JSON.stringify([rowId, column.id])} data-cell-editor-surface role="gridcell" aria-selected="true" className="box-border flex h-full shrink-0 items-center border-l-2 border-primary bg-card px-2" style={{ width, minWidth: width, maxWidth: width, flex: `0 0 ${width}px` }}>
        <span className="text-xs text-muted-foreground">Saving…</span>
      </div>
    );
  }

  return (
    <div
      ref={cellDomRef}
      data-cell-key={JSON.stringify([rowId, column.id])}
      role="gridcell"
      aria-selected={selected}
      tabIndex={focusable && editable ? 0 : -1}
      onClick={selectOrExpand}
      onDoubleClick={() => onBeginEdit(address)}
      onPointerDown={(event) => onTouchPointerDown(event, address)}
      onPointerMove={onTouchPointerMove}
      onPointerUp={(event) => onTouchPointerUp(event, address)}
      onPointerCancel={onTouchPointerCancel}
      onKeyDown={(event) => onCellKeyDown(event, address)}
      title={`${text}${typeError ? ` · Error: ${typeError}` : ""}${modified ? " · Modified" : ""}${editable ? " · Double-tap or double-click to edit" : ""}`}
      className={cn(
        "relative box-border flex h-full shrink-0 items-center border-l border-border px-3 text-[0.8rem] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        align === "right" && "justify-end text-right",
        align === "center" && "justify-center text-center",
        numeric && "tabular-nums",
        zebra ? "bg-background text-foreground" : "bg-card text-foreground",
        editable && "cursor-cell group-hover:bg-muted",
        selected && "z-[1] ring-2 ring-inset ring-primary bg-primary/10",
        expanded && "z-20 ring-1 ring-inset ring-primary bg-card shadow-lg",
      )}
      style={{ width: expanded ? expandedWidth : width, minWidth: expanded ? expandedWidth : width, maxWidth: expanded ? expandedWidth : width, flex: `0 0 ${expanded ? expandedWidth : width}px` }}
    >
      <span data-cell-content className="truncate">{text}</span>
      {typeError ? <span className="absolute bottom-1 right-1 size-1.5 rounded-full bg-destructive" aria-label={`Invalid value: ${typeError}`} /> : null}
    </div>
  );
});

const CellFrame = memo(function CellFrame({
  width,
  align,
  text = "",
  zebra,
  tone,
  strong,
  numeric,
  rowNumber = false,
}: {
  width: number;
  align: "left" | "center" | "right";
  text?: string;
  zebra?: boolean;
  tone?: "sub" | "grand" | "sub-value" | "grand-value";
  strong?: boolean;
  numeric?: boolean;
  rowNumber?: boolean;
}) {
  return (
    <div
      role="cell"
      title={text}
      className={cn(
        "box-border flex h-full shrink-0 items-center border-l border-border px-3 text-[0.8rem]",
        rowNumber && "justify-center bg-muted/35 px-1 text-[0.68rem] font-medium text-muted-foreground tabular-nums",
        rowNumber && "px-1",
        align === "right" && "justify-end text-right",
        align === "center" && "justify-center text-center",
        numeric && "tabular-nums",
        strong && "font-medium",
        tone === "grand" && "border-l-0 bg-primary text-primary-foreground",
        tone === "sub" && "bg-muted text-foreground",
        tone === "grand-value" && "bg-primary/10 text-foreground",
        tone === "sub-value" && "bg-muted/40 text-foreground",
        !tone && (zebra ? "bg-background text-foreground" : "bg-card text-foreground"),
        !tone && "group-hover:bg-muted",
      )}
      style={{ width, minWidth: width, maxWidth: width, flex: `0 0 ${width}px` }}
    >
      <span className={rowNumber ? "whitespace-nowrap text-center leading-none tabular-nums" : "truncate"}>{text}</span>
    </div>
  );
});
