import { addLevel, moveLevel, normalizeLevels, removeLevel, setLevel } from "@/lib/docbit/group-levels.ts";
import { create } from "zustand";
import { coerceToType, inferColumnType, typeLabel, type DateOrder } from "@/lib/docbit/format.ts";
import {
  INITIAL_WORKSPACE_NAVIGATION,
  legacyToolForNavigation,
  routeForLegacyTool,
  type OrganizeCategory,
  type OverviewView,
  type PdfReportView,
  type PrimarySection,
} from "@/lib/docbit/workspace.ts";

import { buildSample, buildShowcaseSamplePreset, presetFor } from "@/lib/docbit/samples.ts";
import { createBlankDataset as makeBlankDataset } from "@/lib/docbit/blank-dataset.ts";
import { getReportTemplate, suggestTemplateMappings, type ReportTemplateId } from "@/lib/docbit/templates.ts";
import { getReportDefinition, suggestDefinitionMappings } from "@/lib/docbit/report-definitions.ts";
import { DOCBIT_SOCIAL_LINKS } from "@/lib/docbit/launch-brand.ts";
import { defaultPreparation, normalizePreparation, strategySupported, textOperationColumns, dateOperationColumns, phoneOperationColumns } from "@/lib/docbit/cleaning.ts";
import { previewConversion, applyConversionEdits, DEFAULT_CONVERSION_OPTIONS } from "@/lib/docbit/column-types.ts";
import { parseEditedCell, cellsEqual } from "@/lib/docbit/editing.ts";
import { lintFormula } from "@/lib/docbit/formula.ts";
import { moveDatasetCell as moveCellInDataset, pasteDatasetCellValue, relativeRowInsertionIndex } from "@/lib/docbit/dataset-editing.ts";
import { moveVisibleColumns } from "@/lib/docbit/column-order.ts";
import { clearRows as clearDatasetRows, deleteCellShiftUp } from "@/lib/docbit/row-actions.ts";
import {
  defaultGroups,
  defaultTotals,
  defaultReport,
  emptyFilters,
  REPORT_PRESETS,
  uid,
  type AggOp,
  type Cell,
  type Column,
  type ColumnFormat,
  type ColumnType,
  type Dataset,
  type DataRow,
  type FilterCondition,
  type FilterPreset,
  type FilterState,
  type GroupConfig,
  type MissingStrategy,
  type ReportSummaryCard,
  type TotalsConfig,
  type ReplaceRule,
  type ReportConfig,
  type PdfOutputMode,
  type ReportPreset,
  type SampleId,
  type SortRule,
  type ToolId,
} from "@/lib/docbit/types.ts";

export type Phase = "desk" | "studio";
export type Busy = "read" | "pdf" | "export" | null;

type CellEdit = { rowId: string; columnId: string; before: Cell; after: Cell };

/**
 * Configuration slices that participate in the operation history. Dataset
 * commands snapshot these wholesale; preparation/arrangement commands record
 * only the keys they touch, which keeps undo, redo and single-operation
 * revert consistent without copying the whole configuration every time.
 */
export type ConfigKey = "filters" | "sorts" | "replacements" | "groups" | "totals" | "preparation" | "filterPresets" | "report" | "search" | "includeStructural";
type SessionConfig = Pick<Session, ConfigKey>;
type ConfigPatch = Partial<SessionConfig>;

export type OperationStats = {
  affectedRecords?: number;
  affectedColumns?: string[];
  detail?: string;
};

export type EditCommand = {
  label: string;
  /** Wall-clock time the operation was applied (used by the history log). */
  at: number;
  /**
   * Stable identity of the operation used to coalesce rapid repeated edits
   * (typing, sliders) into one history step. The label always shows the final
   * old → new description; the key never leaks into the UI.
   */
  key?: string;
  edits?: CellEdit[];
  beforeRows?: DataRow[];
  afterRows?: DataRow[];
  beforeColumns?: Column[];
  afterColumns?: Column[];
  /** Full configuration snapshot for structural (dataset) commands. */
  beforeSideState?: ConfigPatch;
  afterSideState?: ConfigPatch;
  /** New values per touched key for configuration-only commands. */
  patch?: ConfigPatch;
  stats?: OperationStats;
};

export type Session = {
  phase: Phase;
  primarySection: PrimarySection;
  overviewView: OverviewView;
  organizeCategory: OrganizeCategory;
  pdfReportView: PdfReportView;
  pdfOutputMode: PdfOutputMode;
  selectedTemplate: ReportTemplateId;
  templateMappings: Record<string, string>;
  selectedDefinitionId: string;
  definitionMappings: Record<string, string>;
  dateOrder: DateOrder;
  dataset: Dataset | null;
  filters: FilterState;
  sorts: SortRule[];
  replacements: ReplaceRule[];
  groups: GroupConfig;
  totals: TotalsConfig;
  report: ReportConfig;
  includeStructural: boolean;
  tool: ToolId;
  search: string;
  preparation: import("@/lib/docbit/types.ts").PreparationConfig;
  /** Saved named filter configurations. */
  filterPresets: FilterPreset[];
  /** Dismissed quality-issue ids (type + column + fingerprint). */
  dismissedIssues: string[];
  originalRows: DataRow[] | null;
  originalColumns: Column[] | null;
  editHistory: EditCommand[];
  historyIndex: number;
  /** Stable workspace identity. The source filename is only used for route presentation. */
  workspaceId: string;
};

export type PersistedWorkspace = Pick<Session,
  | "primarySection" | "overviewView" | "organizeCategory" | "pdfReportView"
  | "pdfOutputMode" | "selectedTemplate" | "templateMappings" | "selectedDefinitionId"
  | "definitionMappings" | "dateOrder" | "dataset" | "filters" | "sorts" | "replacements"
  | "groups" | "totals" | "report" | "includeStructural" | "tool" | "search" | "preparation"
  | "filterPresets" | "dismissedIssues" | "originalRows" | "workspaceId"
> & { originalColumns?: Column[] | null };

type State = Session & {
  busy: Busy;
  importError: string | null;
  sheetOpen: boolean;
  /** Column pre-selected for column-scoped cleaning (opened from a column's ⋯ menu). */
  columnCleanTargetId: string | null;
  /** Activity-history dock/sheet visibility (independent of the tool sheet). */
  calculationSourceColumnId: string | null;
  columnManagerOpen: boolean;
  setColumnManagerOpen: (open: boolean) => void;
  controlsBarOpen: boolean;
  setControlsBarOpen: (open: boolean) => void;
  setColumnCleanTarget: (columnId: string | null) => void;
  setCalculationSourceColumn: (columnId: string | null) => void;
  startOver: () => void;
  closeToDesk: () => void;
  openStudio: () => void;
  createBlankDataset: () => void;
  importFile: (file: File) => Promise<void>;
  selectWorksheet: (sheetName: string) => Promise<void>;
  sourceFile: File | null;
  openSample: (id: SampleId, withPreset: boolean) => void;
  loadSampleData: () => void;
  applyPreset: () => void;
  setTool: (tool: ToolId) => void;
  setPrimarySection: (section: PrimarySection) => void;
  setOverviewView: (view: OverviewView) => void;
  setOrganizeCategory: (category: OrganizeCategory) => void;
  setPdfReportView: (view: PdfReportView) => void;
  setPdfOutputMode: (mode: PdfOutputMode) => void;
  setTemplate: (template: ReportTemplateId) => void;
  setDefinition: (definitionId: string) => void;
  setDefinitionMapping: (fieldId: string, columnId: string) => void;
  setDateOrder: (order: DateOrder) => void;
  setTemplateMapping: (fieldId: string, columnId: string) => void;
  setSheet: (open: boolean) => void;
  setSearch: (search: string) => void;
  setIncludeStructural: (value: boolean) => void;
  updateColumn: (id: string, patch: Omit<Partial<Column>, "format"> & { format?: Partial<ColumnFormat> }) => void;
  setColumnsIncluded: (ids: string[], included: boolean) => void;
  moveColumn: (id: string, dir: -1 | 1) => void;
  moveColumns: (ids: string[], dir: -1 | 1) => void;
  addDatasetRow: (index?: number) => void;
  insertDatasetRowRelative: (rowId: string, position: "above" | "below") => string | null;
  removeDatasetRow: (rowId: string) => void;
  clearDatasetRows: (rowIds: string[]) => number;
  deleteDatasetCell: (rowId: string, columnId: string) => string | null;
  applyBulkRows: (rows: DataRow[], beforeRowId: string | null, removeIds?: string[]) => string[];
  addDatasetColumn: (index?: number) => void;
  duplicateDatasetColumn: (columnId: string) => void;
  removeDatasetColumn: (columnId: string) => void;
  removeDatasetColumns: (columnIds: string[]) => string | null;
  moveDatasetCell: (source: { rowId: string; columnId: string }, target: { rowId: string; columnId: string }, mode: "shift" | "replace") => string | null;
  pasteDatasetCell: (value: Cell, target: { rowId: string; columnId: string }, mode: "shift" | "replace") => string | null;
  setColumnAlignment: (columnId: string, align: "left" | "center" | "right") => void;
  /** Converts a column to a target type after the user reviewed the preview. */
  convertColumnType: (columnId: string, target: ColumnType) => { applied: boolean; changed: number; errors: number } | null;
  addCalc: (name: string, formula: string) => void;
  updateCalc: (id: string, formula: string) => void;
  removeCalc: (id: string) => void;
  /* ---- preparation (Clean) actions; each becomes an undoable operation ---- */
  /** Builds the scope stats shared by all preparation history entries. */
  scopeStats: (columnIds: string[], eligibleCount: number) => OperationStats;
  setTextPreparation: (patch: Partial<import("@/lib/docbit/types.ts").PreparationConfig["text"]>) => void;
  setDatePreparation: (patch: Partial<import("@/lib/docbit/types.ts").PreparationConfig["dates"]>) => void;
  setPhonePreparation: (patch: Partial<import("@/lib/docbit/types.ts").PreparationConfig["phones"]>) => void;
  setMissingDetection: (patch: Partial<import("@/lib/docbit/types.ts").MissingDetection>) => void;
  /** Returns an error message when the custom value fails validation. */
  setMissingFillStrategy: (columnId: string, strategy: MissingStrategy, raw?: string) => string | null;
  clearMissingFill: (columnId: string) => void;
  setDuplicates: (patch: Partial<import("@/lib/docbit/types.ts").PreparationConfig["duplicates"]>) => void;
  /* ---- find & replace ---- */
  addReplacement: (columnId?: string) => void;
  updateReplacement: (id: string, patch: Partial<ReplaceRule>) => void;
  removeReplacement: (id: string) => void;
  moveReplacement: (id: string, dir: -1 | 1) => void;
  setReplacementEnabled: (id: string, enabled: boolean) => void;
  /* ---- filters ---- */
  setFilterLogic: (logic: "and" | "or") => void;
  addCondition: () => void;
  updateCondition: (id: string, patch: Partial<FilterCondition>) => void;
  removeCondition: (id: string) => void;
  clearFilters: () => void;
  saveFilterPreset: (name: string) => void;
  applyFilterPreset: (id: string) => void;
  removeFilterPreset: (id: string) => void;
  /* ---- sorting ---- */
  toggleHeaderSort: (columnId: string) => void;
  addSort: () => void;
  updateSort: (id: string, patch: Partial<SortRule>) => void;
  removeSort: (id: string) => void;
  moveSort: (id: string, dir: -1 | 1) => void;
  clearSorts: () => void;
  /* ---- grouping ---- */
  setGroupColumn: (index: number, columnId: string) => void;
  addGroupLevel: () => void;
  removeGroupLevel: (index: number) => void;
  moveGroupLevel: (index: number, direction: -1 | 1) => void;
  /** Workspace-only collapse state (keys come from ViewItem group keys). Never filters or deletes data. */
  collapsedGroupKeys: string[];
  toggleGroupCollapsed: (key: string) => void;
  setCollapsedGroups: (keys: string[]) => void;
  /** Show hidden columns in the Group, Sort and Filter selectors. */
  arrangeShowHidden: boolean;
  setArrangeShowHidden: (show: boolean) => void;
  updateTotals: (patch: Partial<TotalsConfig>) => void;
  setTotalAgg: (columnId: string, op: AggOp | "none") => void;
  updateGroups: (patch: Partial<GroupConfig>) => void;
  updateReport: (patch: Partial<ReportConfig>) => void;
  applyReportPreset: (preset: ReportPreset) => void;
  showAllColumns: () => void;
  resetSteps: () => void;
  setBusy: (busy: Busy) => void;
  updateSourceCell: (rowId: string, columnId: string, raw: string) => string | null;
  resetSourceCell: (rowId: string, columnId: string) => void;
  /** Restores the imported rows (current column definitions are kept). */
  restoreOriginalImport: () => void;
  /** Reverts one still-compatible operation from the history list. */
  revertOperation: (commandIndex: number) => boolean;
  dismissIssue: (issueId: string) => void;
  restoreDismissedIssue: (issueId: string) => void;
  undoEdit: () => void;
  redoEdit: () => void;
  restoreWorkspace: (workspace: PersistedWorkspace) => void;
};

const initial: Session = {
  ...INITIAL_WORKSPACE_NAVIGATION,
  phase: "desk",
  selectedTemplate: "data",
  pdfOutputMode: "professional",
  templateMappings: {},
  selectedDefinitionId: "",
  definitionMappings: {},
  dateOrder: "dmy",
  dataset: null,
  filters: emptyFilters(),
  sorts: [],
  replacements: [],
  groups: defaultGroups(),
  totals: defaultTotals(),
  report: defaultReport(),
  includeStructural: false,
  tool: "columns",
  search: "",
  preparation: defaultPreparation(),
  filterPresets: [],
  dismissedIssues: [],
  originalRows: null,
  originalColumns: null,
  editHistory: [],
  historyIndex: 0,
  workspaceId: "",
};

const MAX_HISTORY = 60;
const LARGE_SNAPSHOT_ROW_THRESHOLD = 25_000;
const MAX_LARGE_SNAPSHOT_HISTORY = 5;

function trimHistory(history: EditCommand[], rowCount: number): EditCommand[] {
  let out = history.length > MAX_HISTORY ? history.slice(-MAX_HISTORY) : history;
  if (rowCount > LARGE_SNAPSHOT_ROW_THRESHOLD) {
    let snapshots = 0;
    for (let i = out.length - 1; i >= 0; i--) {
      if (out[i]!.beforeRows || out[i]!.afterRows) {
        snapshots += 1;
        if (snapshots > MAX_LARGE_SNAPSHOT_HISTORY) {
          out = out.slice(i + 1);
          break;
        }
      }
    }
  }
  return out;
}

function uniqueName(name: string, columns: Column[], selfId: string): string {
  const cleaned = name.replace(/\]/g, "").replace(/\s+/g, " ").trim();
  const base = cleaned || "Column";
  const taken = new Set(columns.filter((column) => column.id !== selfId).map((column) => column.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let n = 2;
  while (taken.has(`${base} (${n})`.toLowerCase())) n += 1;
  return `${base} (${n})`;
}

function applyCellEdits(rows: DataRow[], edits: CellEdit[], side: "before" | "after"): DataRow[] {
  const byRow = new Map<string, Record<string, Cell>>();
  const rowsById = new Map<string, DataRow>(rows.map((row) => [row.id, row] as const));
  for (const edit of edits) {
    const cells = byRow.get(edit.rowId) ?? { ...(rowsById.get(edit.rowId)?.cells ?? {}) };
    cells[edit.columnId] = edit[side];
    byRow.set(edit.rowId, cells);
  }
  return rows.map((row) => byRow.has(row.id) ? { ...row, cells: byRow.get(row.id)! } : row);
}

function sideStateFrom(state: Session, keys: readonly ConfigKey[]): ConfigPatch {
  const out: ConfigPatch = {};
  const writable = out as Record<ConfigKey, Session[ConfigKey]>;
  for (const key of keys) writable[key] = state[key];
  return out;
}

function pushCommand(state: State, command: EditCommand): Pick<State, "editHistory" | "historyIndex"> {
  let history = state.editHistory.slice(0, state.historyIndex);
  const previous = history[history.length - 1];
  // Coalesce rapid repeats of the SAME operation (typing in one field, dragging
  // a slider) into a single history step. The key identifies the operation;
  // the label always reflects the latest old → new description.
  if (command.key && previous?.key === command.key) {
    history[history.length - 1] = {
      ...previous,
      label: command.label,
      patch: command.patch ?? previous.patch,
      beforeSideState: previous.beforeSideState ?? command.beforeSideState,
      afterSideState: command.afterSideState ?? previous.afterSideState,
      afterColumns: command.afterColumns ?? previous.afterColumns,
      stats: command.stats ?? previous.stats,
    };
    return { editHistory: history, historyIndex: history.length };
  }
  // Legacy coalescing for same-label configuration edits (no key provided).
  if (!command.key && !previous?.key && command.patch && previous?.patch && previous.label === command.label) {
    history[history.length - 1] = {
      ...previous,
      patch: command.patch,
      afterSideState: command.afterSideState,
      stats: command.stats ?? previous.stats,
    };
    return { editHistory: history, historyIndex: history.length };
  }
  history.push(command);
  history = trimHistory(history, state.dataset?.rows.length ?? 0);
  return { editHistory: history, historyIndex: history.length };
}

/** Configuration-only operation: captures exactly the keys it touches. */
function commitConfig(state: State, label: string, patch: ConfigPatch, stats?: OperationStats, key?: string): Partial<State> {
  const keys = Object.keys(patch) as ConfigKey[];
  const command: EditCommand = {
    label,
    at: Date.now(),
    ...(key ? { key } : {}),
    patch,
    beforeSideState: sideStateFrom(state, keys),
    afterSideState: patch,
    stats,
  };
  return { ...pushCommand(state, command), ...patch } as Partial<State>;
}

/** Dataset (structural) operation: snapshots rows/columns plus the full configuration. */
function appendStructureCommand(
  state: State,
  next: Dataset,
  label: string,
  stats?: OperationStats,
  afterConfig?: ConfigPatch,
): Pick<State, "dataset" | "editHistory" | "historyIndex"> {
  let history = state.editHistory.slice(0, state.historyIndex);
  const keys: ConfigKey[] = ["filters", "sorts", "replacements", "groups", "totals", "preparation", "filterPresets", "search", "includeStructural"];
  const sideState = sideStateFrom(state, keys);
  history.push({
    label,
    at: Date.now(),
    beforeRows: state.dataset?.rows,
    afterRows: next.rows,
    beforeColumns: state.dataset?.columns,
    afterColumns: next.columns,
    beforeSideState: sideState,
    afterSideState: afterConfig ? { ...sideState, ...afterConfig } : sideState,
    stats,
  });
  history = trimHistory(history, Math.max(next.rows.length, state.dataset?.rows.length ?? 0));
  return { dataset: next, editHistory: history, historyIndex: history.length };
}

function blankRow(dataset: Dataset): DataRow {
  return { id: uid("row"), cells: Object.fromEntries(dataset.columns.map((column) => [column.id, null])), structural: false };
}

function withoutColumn(state: State, id: string): Pick<State, "filters" | "sorts" | "replacements" | "groups" | "totals"> {
  return {
    filters: { ...state.filters, conditions: state.filters.conditions.filter((condition) => condition.columnId !== id) },
    sorts: state.sorts.filter((rule) => rule.columnId !== id),
    replacements: state.replacements.filter((rule) => rule.columnId !== id),
    groups: {
      ...state.groups,
      columnIds: normalizeLevels(state.groups.columnIds.map((columnId) => (columnId === id ? "" : columnId))),
    },
    totals: { ...state.totals, aggs: state.totals.aggs.filter((agg) => agg.columnId !== id) },
  };
}

function recoverOriginalColumns(state: Pick<State, "originalColumns" | "originalRows" | "editHistory" | "dataset">): Column[] | null {
  if (state.originalColumns?.length) return state.originalColumns;
  const snapshots = state.editHistory.flatMap((command) => [command.beforeColumns, command.afterColumns]).filter((columns): columns is Column[] => Boolean(columns));
  if (!snapshots.length) return state.dataset?.columns ?? null;

  // Older saved sessions kept row snapshots but not an import-column snapshot.
  // Row cell keys identify source columns even when those columns were deleted.
  const sourceIds = new Set((state.originalRows ?? []).flatMap((row) => Object.keys(row.cells)));
  const seen = new Set<string>();
  const recovered: Column[] = [];
  for (const columns of snapshots) {
    for (const column of columns) {
      if (seen.has(column.id)) continue;
      seen.add(column.id);
      if (sourceIds.size ? sourceIds.has(column.id) : !column.calculated) recovered.push(column);
    }
  }
  return recovered.length ? recovered : state.dataset?.columns ?? null;
}

export const useStudio = create<State>((set, get) => ({
  ...initial,
  busy: null,
  sourceFile: null,
  importError: null,
  sheetOpen: false,
  columnCleanTargetId: null,
  calculationSourceColumnId: null,
  columnManagerOpen: false,
  setColumnManagerOpen: (open) => set({ columnManagerOpen: open }),
  controlsBarOpen: true,
  setControlsBarOpen: (open) => set({ controlsBarOpen: open }),
  setColumnCleanTarget: (columnCleanTargetId) => set({ columnCleanTargetId }),
  setCalculationSourceColumn: (columnId) => set({ calculationSourceColumnId: columnId }),
  startOver: () => set({ ...initial, busy: null, sourceFile: null, importError: null, sheetOpen: false, columnCleanTargetId: null, calculationSourceColumnId: null, columnManagerOpen: false }),
  closeToDesk: () => set({ phase: "desk", sheetOpen: false, columnManagerOpen: false }),
  openStudio: () => set({ phase: "studio" }),
  createBlankDataset: () => {
    const dataset = makeBlankDataset(get().dateOrder);
    set({
      dataset,
      workspaceId: uid("ws"),
      selectedTemplate: "data",
      pdfOutputMode: "professional",
      templateMappings: {},
      selectedDefinitionId: "",
      definitionMappings: {},
      originalRows: dataset.rows,
      originalColumns: dataset.columns,
      editHistory: [],
      historyIndex: 0,
      preparation: defaultPreparation(),
      filterPresets: [],
      dismissedIssues: [],
      sourceFile: null,
      phase: "studio",
      busy: null,
      importError: null,
      filters: emptyFilters(),
      sorts: [],
      replacements: [],
      groups: defaultGroups(),
      totals: defaultTotals(),
      report: defaultReport(dataset.meta.fileName),
      includeStructural: false,
      search: "",
      ...INITIAL_WORKSPACE_NAVIGATION,
      tool: "columns",
      sheetOpen: false,
    });
  },
  setTemplate: (selectedTemplate) => set({ selectedTemplate, templateMappings: {} }),
  setDefinition: (selectedDefinitionId) => {
    const definition = getReportDefinition(selectedDefinitionId);
    const columns = get().dataset?.columns ?? [];
    set({ selectedDefinitionId, definitionMappings: definition ? suggestDefinitionMappings(definition, columns) : {} });
  },
  setDefinitionMapping: (fieldId, columnId) => set((state) => ({ definitionMappings: { ...state.definitionMappings, [fieldId]: columnId } })),
  setDateOrder: (dateOrder) => set({ dateOrder }),
  setTemplateMapping: (fieldId, columnId) => set((state) => ({ templateMappings: { ...state.templateMappings, [fieldId]: columnId } })),
  importFile: async (file) => {
    set({ busy: "read", importError: null });
    try {
      const { parseFileInWorker } = await import("@/lib/docbit/parse-client.ts");
      const incoming = await parseFileInWorker(file, undefined, get().dateOrder);
      const templateMappings = suggestTemplateMappings(getReportTemplate("data"), incoming.columns);
      set({
        dataset: incoming,
        workspaceId: uid("ws"),
        selectedTemplate: "data",
        pdfOutputMode: "professional",
        templateMappings,
        selectedDefinitionId: "",
        definitionMappings: {},
        originalRows: incoming.rows,
        originalColumns: incoming.columns,
        editHistory: [],
        historyIndex: 0,
        preparation: defaultPreparation(),
        filterPresets: [],
        dismissedIssues: [],
        sourceFile: file,
        phase: "studio",
        busy: null,
        filters: emptyFilters(),
        sorts: [],
        replacements: [],
        groups: defaultGroups(),
        totals: defaultTotals(),
        report: { ...defaultReport(file.name), ...(incoming.meta.documentTitle ? { title: incoming.meta.documentTitle.slice(0, 120) } : {}) },
        includeStructural: false,
        search: "",
        ...INITIAL_WORKSPACE_NAVIGATION,
        tool: "columns",
        importError: null,
        sheetOpen: false,
      });
    } catch (error) {
      set({
        busy: null,
        importError: error instanceof Error ? error.message : "Could not read that file.",
      });
    }
  },
  selectWorksheet: async (sheetName) => {
    const { sourceFile, dataset } = get();
    if (!sourceFile || !dataset || !dataset.meta.sheetNames?.includes(sheetName) || dataset.meta.sheetName === sheetName) return;
    set({ busy: "read", importError: null });
    try {
      const { parseFileInWorker } = await import("@/lib/docbit/parse-client.ts");
      const incoming = await parseFileInWorker(sourceFile, sheetName, get().dateOrder);
      const templateMappings = suggestTemplateMappings(getReportTemplate(get().selectedTemplate), incoming.columns);
      set({
        dataset: incoming,
        workspaceId: uid("ws"),
        templateMappings,
        selectedDefinitionId: "",
        definitionMappings: {},
        originalRows: incoming.rows,
        originalColumns: incoming.columns,
        editHistory: [],
        historyIndex: 0,
        preparation: defaultPreparation(),
        filterPresets: [],
        dismissedIssues: [],
        busy: null,
        filters: emptyFilters(),
        sorts: [],
        replacements: [],
        groups: defaultGroups(),
        totals: defaultTotals(),
        report: { ...defaultReport(sourceFile.name), ...(incoming.meta.documentTitle ? { title: incoming.meta.documentTitle.slice(0, 120) } : {}) },
        includeStructural: false,
        search: "",
        ...INITIAL_WORKSPACE_NAVIGATION,
        tool: "columns",
        importError: null,
        sheetOpen: false,
      });
    } catch (error) {
      set({ busy: null, importError: error instanceof Error ? error.message : "Could not read that worksheet." });
    }
  },
  openSample: (id, withPreset) => {
    set({ sourceFile: null });
    const dataset = buildSample(id);
    const templateMappings = suggestTemplateMappings(getReportTemplate(get().selectedTemplate), dataset.columns);
    const preset = withPreset ? presetFor(id, dataset) : null;
    const reset = {
      dataset,
      workspaceId: uid("ws"),
      templateMappings,
      selectedDefinitionId: "",
      definitionMappings: {},
      originalRows: dataset.rows,
      originalColumns: dataset.columns,
      editHistory: [],
      historyIndex: 0,
      preparation: defaultPreparation(),
      filterPresets: [],
      dismissedIssues: [],
      phase: "studio" as const,
      filters: emptyFilters(),
      sorts: [],
      replacements: [],
      groups: defaultGroups(),
      totals: defaultTotals(),
      includeStructural: false,
      search: "",
      ...INITIAL_WORKSPACE_NAVIGATION,
      tool: "columns" as ToolId,
      importError: null,
      sheetOpen: false,
    };
    if (!preset) {
      set({ ...reset, report: defaultReport(dataset.meta.fileName) });
      return;
    }
    set({ ...reset, ...preset });
  },
  loadSampleData: () => {
    const preset = buildShowcaseSamplePreset();
    const templateMappings = suggestTemplateMappings(getReportTemplate(get().selectedTemplate), preset.dataset.columns);
    set({
      sourceFile: null,
      dataset: preset.dataset,
      workspaceId: uid("ws"),
      selectedTemplate: "data",
      pdfOutputMode: "professional",
      templateMappings,
      selectedDefinitionId: "",
      definitionMappings: {},
      originalRows: preset.originalRows,
      originalColumns: preset.originalColumns,
      editHistory: [],
      historyIndex: 0,
      preparation: preset.preparation,
      filterPresets: preset.filterPresets,
      dismissedIssues: [],
      collapsedGroupKeys: [],
      phase: "studio",
      busy: null,
      importError: null,
      filters: preset.filters,
      sorts: preset.sorts,
      replacements: preset.replacements,
      groups: preset.groups,
      totals: preset.totals,
      report: preset.report,
      includeStructural: false,
      search: "",
      ...INITIAL_WORKSPACE_NAVIGATION,
      overviewView: "data",
      tool: "columns",
      sheetOpen: false,
      columnManagerOpen: false,
    });
  },
  applyPreset: () => {
    const dataset = get().dataset;
    if (!dataset?.meta.sampleId) return;
    const preset = presetFor(dataset.meta.sampleId, dataset);
    if (!preset) return;
    set({ ...preset, ...INITIAL_WORKSPACE_NAVIGATION, tool: "columns", search: "", columnManagerOpen: false });
  },
  setTool: (tool) => set((state) => {
    const route = routeForLegacyTool(tool);
    return {
      tool,
      primarySection: route.primarySection,
      ...(route.primarySection === "overview" ? { overviewView: route.overviewView } : {}),
      ...(route.primarySection === "organize" ? { organizeCategory: route.organizeCategory } : {}),
      ...(route.primarySection === "pdf-report" ? { pdfReportView: route.pdfReportView } : {}),
      sheetOpen: state.sheetOpen,
      // Clicking a different tab closes the Manage columns overlay.
      columnManagerOpen: state.columnManagerOpen && tool === state.tool,
    };
  }),
  setPrimarySection: (primarySection) => {
    const state = get();
    const navigation = { ...state, primarySection };
    const tool = legacyToolForNavigation(navigation);
    set({
      primarySection,
      tool,
      sheetOpen: false,
      ...(tool !== state.tool ? { columnManagerOpen: false } : {}),
    });
  },
  setOverviewView: (overviewView) => {
    const state = get();
    const navigation = { ...state, primarySection: "overview" as const, overviewView };
    const tool = legacyToolForNavigation(navigation);
    set({ primarySection: "overview", overviewView, tool, sheetOpen: false, ...(tool !== state.tool ? { columnManagerOpen: false } : {}) });
  },
  setOrganizeCategory: (organizeCategory) => {
    const state = get();
    const navigation = { ...state, primarySection: "organize" as const, organizeCategory };
    const tool = legacyToolForNavigation(navigation);
    set({ primarySection: "organize", organizeCategory, tool, sheetOpen: false, ...(tool !== state.tool ? { columnManagerOpen: false } : {}) });
  },
  setPdfReportView: (pdfReportView) => {
    const state = get();
    const navigation = { ...state, primarySection: "pdf-report" as const, pdfReportView };
    const tool = legacyToolForNavigation(navigation);
    set({ primarySection: "pdf-report", pdfReportView, tool, sheetOpen: false, ...(tool !== state.tool ? { columnManagerOpen: false } : {}) });
  },
  setPdfOutputMode: (pdfOutputMode) => set((state) => {
    if (pdfOutputMode === "professional" && state.selectedTemplate === "data") {
      const selectedTemplate = "executive" as ReportTemplateId;
      const columns = state.dataset?.columns ?? [];
      return { pdfOutputMode, selectedTemplate, templateMappings: suggestTemplateMappings(getReportTemplate(selectedTemplate), columns) };
    }
    return { pdfOutputMode };
  }),
  setSheet: (sheetOpen) => set({ sheetOpen }),
  setSearch: (search) => set({ search }),
  setIncludeStructural: (includeStructural) => set({ includeStructural }),
  updateColumn: (id, patch) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset) return;
    const before = dataset.columns.find((column) => column.id === id);
    const columns = dataset.columns.map((column) => {
      if (column.id !== id) return column;
      const next: Column = {
        ...column,
        ...patch,
        format: patch.format ? { ...column.format, ...patch.format } : column.format,
      };
      if (patch.name !== undefined) next.name = uniqueName(patch.name, dataset.columns, id);
      if (patch.width !== undefined) next.width = Math.max(96, Math.min(420, patch.width));
      if (patch.type !== undefined) next.typeLocked = true;
      return JSON.stringify(next) === JSON.stringify(column) ? column : next;
    });
    if (columns.every((column, index) => column === dataset.columns[index])) return;
    const nextDataset = { ...dataset, columns };
    const after = columns.find((column) => column.id === id)!;
    // Describe exactly what changed so history never guesses. Rapid repeats of
    // the same field (typing a name, dragging the width slider) coalesce into
    // one undo step via the key.
    let field = "metadata";
    let label = `Updated column ${after.name}`;
    if (patch.name !== undefined && before && before.name !== after.name) { field = "name"; label = `Renamed column: ${before.name} → ${after.name}`; }
    else if (patch.type !== undefined && before && before.type !== after.type) { field = "type"; label = `Changed type: ${after.name}, ${typeLabel(before.type)} → ${typeLabel(after.type)}`; }
    else if (patch.included !== undefined && before && before.included !== after.included) { field = "included"; label = after.included ? `Restored column ${after.name}` : `Hid column ${after.name}`; }
    else if (patch.width !== undefined && before && before.width !== after.width) { field = "width"; label = `Resized column ${after.name}`; }
    else if (patch.align !== undefined && before && before.align !== after.align) { field = "align"; label = `Aligned ${after.name} ${after.align}`; }
    else if (patch.format !== undefined && before && JSON.stringify(before.format) !== JSON.stringify(after.format)) { field = "format"; label = `Updated format of ${after.name}`; }
    else if (patch.typeLocked !== undefined) { field = "type-lock"; label = `Updated type lock for ${after.name}`; }
    const key = `column:${id}:${field}`;
    let history = state.editHistory.slice(0, state.historyIndex);
    const previous = history[history.length - 1];
    // A continuing edit (typing, dragging) reports the ORIGINAL value as "old",
    // taken from the coalesced operation's first snapshot.
    const continuing = previous?.key === key && previous.beforeColumns;
    const beforeColumn = continuing ? previous.beforeColumns?.find((column) => column.id === id) : before;
    if (field === "name" && continuing && beforeColumn && beforeColumn.name !== after.name) {
      label = `Renamed column: ${beforeColumn.name} → ${after.name}`;
    }
    if (previous?.key === key && previous.afterColumns) {
      history[history.length - 1] = { ...previous, label, at: previous.at, afterColumns: columns };
    } else {
      history.push({ label, at: Date.now(), key, beforeColumns: dataset.columns, afterColumns: columns });
    }
    if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
    set({ dataset: nextDataset, editHistory: history, historyIndex: history.length });
  },
  setColumnsIncluded: (ids, included) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset || !ids.length) return;
    const selected = new Set(ids);
    const columns = dataset.columns.map((column) => selected.has(column.id) && column.included !== included ? { ...column, included } : column);
    if (columns.every((column, index) => column === dataset.columns[index])) return;
    const nextDataset = { ...dataset, columns };
    const names = dataset.columns.filter((column) => selected.has(column.id)).map((column) => column.name);
    const commandState = appendStructureCommand(state, nextDataset, included ? `Restore ${names.length} column(s)` : `Hide ${names.length} column(s)`, { affectedColumns: names });
    set(commandState);
  },
  moveColumn: (id, dir) => {
    const column = get().dataset?.columns.find((item) => item.id === id);
    if (!column) return;
    get().moveColumns([id], dir);
  },
  moveColumns: (ids, dir) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset || ids.length === 0) return;
    const columns = moveVisibleColumns(dataset.columns, ids, dir);
    if (columns === dataset.columns) return;
    const movedNames = dataset.columns.filter((column) => ids.includes(column.id) && column.included).map((column) => column.name);
    set(appendStructureCommand(state, { ...dataset, columns }, `Move ${movedNames.length === 1 ? `column ${movedNames[0]}` : `${movedNames.length} columns`}`, { affectedColumns: movedNames }));
  },
  addDatasetRow: (index) => {
    const state = get();
    if (!state.dataset) return;
    const rows = state.dataset.rows.slice();
    const insertionIndex = Math.max(0, Math.min(rows.length, index ?? rows.length));
    rows.splice(insertionIndex, 0, blankRow(state.dataset));
    const next = { ...state.dataset, rows };
    set(appendStructureCommand(state, next, "Insert row", { affectedRecords: 1 }));
  },
  insertDatasetRowRelative: (rowId, position) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset) return null;
    const insertionIndex = relativeRowInsertionIndex(dataset.rows, rowId, position);
    if (insertionIndex === null) return null;
    const row = { ...blankRow(dataset), viewAnchorId: rowId };
    const rows = dataset.rows.slice();
    rows.splice(insertionIndex, 0, row);
    set(appendStructureCommand(state, { ...dataset, rows }, `Insert row ${position} selected row`, { affectedRecords: 1 }));
    return row.id;
  },
  removeDatasetRow: (rowId) => {
    const state = get();
    if (!state.dataset || !state.dataset.rows.some((row) => row.id === rowId)) return;
    const next = {
      ...state.dataset,
      rows: state.dataset.rows
        .filter((row) => row.id !== rowId)
        .map((row) => row.viewAnchorId === rowId ? { ...row, viewAnchorId: undefined } : row),
    };
    set(appendStructureCommand(state, next, "Remove row", { affectedRecords: 1 }));
  },
  clearDatasetRows: (rowIds) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset || rowIds.length === 0) return 0;
    const result = clearDatasetRows(dataset.rows, dataset.columns, rowIds);
    if (result.clearedCount === 0) return 0;
    set(appendStructureCommand(state, { ...dataset, rows: result.rows }, `Clear ${result.clearedCount} selected row${result.clearedCount === 1 ? "" : "s"}`, { affectedRecords: result.clearedCount }));
    return result.clearedCount;
  },
  deleteDatasetCell: (rowId, columnId) => {
    const state = get();
    const dataset = state.dataset;
    const column = dataset?.columns.find((item) => item.id === columnId);
    if (!dataset || !column) return "This cell is no longer available.";
    if (column.calculated) return "Calculated columns are read-only.";
    const rows = deleteCellShiftUp(dataset.rows, rowId, columnId);
    if (!rows) return "This cell is no longer available.";
    set(appendStructureCommand(state, { ...dataset, rows }, `Delete cell in ${column.name} and shift up`, { affectedColumns: [column.name] }));
    return null;
  },
  applyBulkRows: (incomingRows, beforeRowId, removeIds = []) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset || !incomingRows.length && !removeIds.length) return [];
    const removeSet = new Set(removeIds);
    const remaining = dataset.rows.filter((row) => !removeSet.has(row.id));
    const targetIndex = beforeRowId ? remaining.findIndex((row) => row.id === beforeRowId) : -1;
    const insertionIndex = targetIndex >= 0 ? targetIndex : remaining.length;
    const inserted = incomingRows.map((row) => ({ ...row, id: removeSet.has(row.id) ? row.id : uid("r"), cells: { ...row.cells }, viewAnchorId: undefined }));
    remaining.splice(insertionIndex, 0, ...inserted);
    const next = { ...dataset, rows: remaining.map((row) => row.viewAnchorId && removeSet.has(row.viewAnchorId) ? { ...row, viewAnchorId: undefined } : row) };
    set(appendStructureCommand(state, next, removeIds.length && inserted.length ? "Move selected rows" : removeIds.length ? "Remove selected rows" : "Paste rows", { affectedRecords: inserted.length || removeIds.length }));
    return inserted.map((row) => row.id);
  },
  addDatasetColumn: (index) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset) return;
    const id = uid("c");
    const name = uniqueName(`Column ${dataset.columns.length + 1}`, dataset.columns, "");
    const format = dataset.columns[0]?.format ?? {
      decimals: 2, thousands: true, decimal: "dot", currency: "", percent: "none", negative: "minus",
      datePattern: "dmy", dateCustom: "DD/MM/YYYY", textCase: "none", textTrim: false, boolStyle: "text",
      boolTrue: "Yes", boolFalse: "No", urlStyle: "full",
    };
    const column: Column = { id, sourceName: name, name, type: "empty", typeLocked: false, included: true, align: "left", width: 160, emptyDisplay: "", format: { ...format } };
    const columns = dataset.columns.slice();
    const insertionIndex = Math.max(0, Math.min(columns.length, index ?? columns.length));
    columns.splice(insertionIndex, 0, column);
    const next = { ...dataset, columns, rows: dataset.rows.map((row) => ({ ...row, cells: { ...row.cells, [id]: null } })) };
    set(appendStructureCommand(state, next, `Insert column ${name}`, { affectedColumns: [name] }));
  },
  duplicateDatasetColumn: (columnId) => {
    const state = get();
    const dataset = state.dataset;
    const source = dataset?.columns.find((column) => column.id === columnId);
    if (!dataset || !source) return;
    const id = uid("c");
    const name = uniqueName(`${source.name} copy`, dataset.columns, "");
    const column: Column = { ...source, id, sourceName: name, name, calculated: source.calculated ? { ...source.calculated } : undefined };
    const index = dataset.columns.findIndex((item) => item.id === columnId);
    const columns = dataset.columns.slice();
    columns.splice(index + 1, 0, column);
    const rows = dataset.rows.map((row) => ({ ...row, cells: { ...row.cells, [id]: row.cells[columnId] ?? null } }));
    set(appendStructureCommand(state, { ...dataset, columns, rows }, `Duplicate column ${source.name}`, { affectedColumns: [name] }));
  },
  removeDatasetColumn: (columnId) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset || dataset.columns.length <= 1 || !dataset.columns.some((column) => column.id === columnId)) return;
    const removedName = dataset.columns.find((column) => column.id === columnId)?.name ?? columnId;
    const next = { ...dataset, columns: dataset.columns.filter((column) => column.id !== columnId), rows: dataset.rows.map((row) => {
      const cells = { ...row.cells }; delete cells[columnId]; return { ...row, cells };
    }) };
    const missingFills = { ...state.preparation.missing.fills };
    delete missingFills[columnId];
    const templateMappings = Object.fromEntries(Object.entries(state.templateMappings).filter(([, mapped]) => mapped !== columnId));
    const definitionMappings = Object.fromEntries(Object.entries(state.definitionMappings).filter(([, mapped]) => mapped !== columnId));
    const dependentState = {
      ...withoutColumn(state, columnId),
      preparation: { ...state.preparation, missing: { ...state.preparation.missing, fills: missingFills }, duplicates: { ...state.preparation.duplicates, columnIds: state.preparation.duplicates.columnIds.filter((id) => id !== columnId) } },
      templateMappings,
      definitionMappings,
    };
    const commandState = appendStructureCommand(state, next, `Remove column ${removedName}`, { affectedColumns: [removedName] });
    const history = commandState.editHistory.slice();
    const last = history[history.length - 1];
    if (last) {
      last.afterSideState = {
        filters: dependentState.filters,
        sorts: dependentState.sorts,
        replacements: dependentState.replacements,
        groups: dependentState.groups,
        totals: dependentState.totals,
        preparation: dependentState.preparation,
        filterPresets: state.filterPresets,
      };
    }
    set({ ...commandState, ...dependentState, editHistory: history });
  },
  removeDatasetColumns: (columnIds) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset) return "There is no active dataset.";
    const removeIds = new Set(columnIds);
    const removed = dataset.columns.filter((column) => removeIds.has(column.id));
    if (!removed.length) return null;
    if (dataset.columns.length - removed.length < 1) return "At least one column must remain in the dataset.";
    const remainingColumns = dataset.columns.filter((column) => !removeIds.has(column.id));
    const dependentFormulas = remainingColumns.filter((column) => {
      if (!column.calculated) return false;
      const wasValid = lintFormula(column.calculated.formula, dataset.columns, column.id) === null;
      const remainsValid = lintFormula(column.calculated.formula, remainingColumns, column.id) === null;
      return wasValid && !remainsValid;
    });
    if (dependentFormulas.length) {
      return `Cannot delete these columns because calculated column${dependentFormulas.length === 1 ? "" : "s"} ${dependentFormulas.map((column) => `“${column.name}”`).join(", ")} depend on them. Update or remove those formulas first.`;
    }
    const nextDataset = {
      ...dataset,
      columns: dataset.columns.filter((column) => !removeIds.has(column.id)),
      rows: dataset.rows.map((row) => {
        const cells = { ...row.cells };
        for (const id of removeIds) delete cells[id];
        return { ...row, cells };
      }),
    };
    let dependentState = {
      filters: state.filters,
      sorts: state.sorts,
      replacements: state.replacements,
      groups: state.groups,
      totals: state.totals,
    };
    for (const id of removeIds) dependentState = { ...dependentState, ...withoutColumn({ ...state, ...dependentState }, id) };
    const missingFills = { ...state.preparation.missing.fills };
    for (const id of removeIds) delete missingFills[id];
    const templateMappings = Object.fromEntries(Object.entries(state.templateMappings).filter(([, mapped]) => !removeIds.has(mapped)));
    const definitionMappings = Object.fromEntries(Object.entries(state.definitionMappings).filter(([, mapped]) => !removeIds.has(mapped)));
    const cleanedState = {
      ...dependentState,
      preparation: { ...state.preparation, missing: { ...state.preparation.missing, fills: missingFills }, duplicates: { ...state.preparation.duplicates, columnIds: state.preparation.duplicates.columnIds.filter((id) => !removeIds.has(id)) } },
      templateMappings,
      definitionMappings,
    };
    const commandState = appendStructureCommand(state, nextDataset, `Remove ${removed.length} columns`, { affectedColumns: removed.map((column) => column.name) });
    const history = commandState.editHistory.slice();
    const last = history[history.length - 1];
    if (last) {
      last.afterSideState = {
        filters: cleanedState.filters,
        sorts: cleanedState.sorts,
        replacements: cleanedState.replacements,
        groups: cleanedState.groups,
        totals: cleanedState.totals,
        preparation: cleanedState.preparation,
        filterPresets: state.filterPresets,
      };
    }
    set({ ...commandState, ...cleanedState, editHistory: history });
    return null;
  },
  moveDatasetCell: (source, target, mode) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset) return "There is no active dataset.";
    const result = moveCellInDataset(dataset, source, target, mode, state.dateOrder, () => uid("row"));
    if (result.error || !result.dataset) return result.error ?? "Could not move the selected cell.";
    set(appendStructureCommand(state, result.dataset, mode === "shift" ? "Move cell and shift down" : "Move cell and replace"));
    return null;
  },
  pasteDatasetCell: (value, target, mode) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset) return "There is no active dataset.";
    const result = pasteDatasetCellValue(dataset, value, target, mode, state.dateOrder, () => uid("row"));
    if (result.error || !result.dataset) return result.error ?? "Could not paste the selected cell.";
    set(appendStructureCommand(state, result.dataset, mode === "shift" ? "Paste cell and shift down" : "Paste cell and replace"));
    return null;
  },
  setColumnAlignment: (columnId, align) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset) return;
    const current = dataset.columns.find((column) => column.id === columnId);
    if (!current || current.align === align) return;
    const next = { ...dataset, columns: dataset.columns.map((column) => column.id === columnId ? { ...column, align } : column) };
    set(appendStructureCommand(state, next, `Align ${current.name} ${align}`));
  },
  convertColumnType: (columnId, target) => {
    const state = get();
    const dataset = state.dataset;
    const column = dataset?.columns.find((item) => item.id === columnId);
    if (!dataset || !column || column.calculated) return null;
    if (column.type === target) return { applied: false, changed: 0, errors: 0 };
    const conversion = previewConversion(dataset.rows, column, target, { dateOrder: state.dateOrder, percentMode: DEFAULT_CONVERSION_OPTIONS.percentMode });
    const edits: CellEdit[] = [];
    for (const [rowId, value] of conversion.edits) {
      edits.push({ rowId, columnId, before: dataset.rows.find((row) => row.id === rowId)?.cells[columnId] ?? null, after: value });
    }
    const columns = dataset.columns.map((item) => item.id === columnId ? { ...item, type: target, typeLocked: true } : item);
    const rows = applyConversionEdits(dataset.rows, columnId, conversion.edits);
    const next = { ...dataset, columns, rows };
    const label = `Changed type: ${column.name}, ${typeLabel(column.type)} → ${typeLabel(target)}`;
    let history = state.editHistory.slice(0, state.historyIndex);
    history.push({
      label,
      at: Date.now(),
      edits,
      beforeColumns: dataset.columns,
      afterColumns: columns,
      stats: {
        affectedRecords: conversion.changedCount,
        affectedColumns: [column.name],
        detail: conversion.errors.length ? `${conversion.errors.length} value(s) left unchanged: ${conversion.errors.slice(0, 3).map((error) => `“${error.value}”`).join(", ")}` : undefined,
      },
    });
    if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
    set({ dataset: next, editHistory: history, historyIndex: history.length });
    return { applied: true, changed: conversion.changedCount, errors: conversion.errors.length };
  },
  addCalc: (name, formula) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset) return;
    const column: Column = {
      id: uid("calc"),
      sourceName: name.trim() || "Calculated",
      name: uniqueName(name.trim() || "Calculated", dataset.columns, ""),
      type: "number",
      typeLocked: false,
      included: true,
      align: "left",
      width: 140,
      emptyDisplay: "",
      format: {
        decimals: 2,
        thousands: true,
        decimal: "dot",
        currency: "",
        percent: "none",
        negative: "minus",
        datePattern: "dmy",
        dateCustom: "DD/MM/YYYY",
        textCase: "none",
        textTrim: false,
        boolStyle: "text",
        boolTrue: "Yes",
        boolFalse: "No",
        urlStyle: "full",
      },
      calculated: { formula },
    };
    set(appendStructureCommand(state, { ...dataset, columns: [...dataset.columns, column] }, `Add calculated column ${column.name}`, { affectedColumns: [column.name] }));
  },
  updateCalc: (id, formula) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset) return;
    const name = dataset.columns.find((column) => column.id === id)?.name ?? id;
    const columns = dataset.columns.map((column) =>
      column.id === id && column.calculated ? { ...column, calculated: { formula } } : column,
    );
    if (columns.every((column, index) => column === dataset.columns[index])) return;
    // Coalesce consecutive keystrokes to one formula-edit operation.
    const label = `Update formula ${name}`;
    let history = state.editHistory.slice(0, state.historyIndex);
    const previous = history[history.length - 1];
    if (previous?.label === label && previous.afterColumns) {
      history[history.length - 1] = { ...previous, afterColumns: columns };
    } else {
      history.push({ label, at: Date.now(), beforeColumns: dataset.columns, afterColumns: columns });
    }
    if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
    set({ dataset: { ...dataset, columns }, editHistory: history, historyIndex: history.length });
  },
  removeCalc: (id) => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset) return;
    const name = dataset.columns.find((column) => column.id === id)?.name ?? id;
    const next = { ...dataset, columns: dataset.columns.filter((column) => column.id !== id) };
    const dependent = withoutColumn(state, id);
    const commandState = appendStructureCommand(state, next, `Remove calculated column ${name}`, { affectedColumns: [name] });
    const history = commandState.editHistory.slice();
    const last = history[history.length - 1];
    if (last) last.afterSideState = { ...last.afterSideState, ...dependent, preparation: state.preparation };
    set({ ...commandState, ...dependent, editHistory: history });
  },
  /* ------------------------------ preparation ------------------------------ */
  scopeStats: (columnIds, eligibleCount) => {
    const dataset = get().dataset;
    if (columnIds.length === 1) {
      const name = dataset?.columns.find((column) => column.id === columnIds[0])?.name ?? columnIds[0]!;
      return { affectedColumns: [name], detail: `Scope: ${name}` };
    }
    if (columnIds.length > 1) return { detail: `Scope: ${columnIds.length} selected columns` };
    return { detail: `Scope: all eligible columns (${eligibleCount})` };
  },
  setTextPreparation: (patch) => {
    const state = get();
    const text = { ...state.preparation.text, ...patch };
    const eligible = textOperationColumns(state.dataset?.columns ?? [], { ...state.preparation, text }).length;
    const scope = get().scopeStats(text.columnIds, eligible);
    const scopedName = text.columnIds.length === 1 ? scope.affectedColumns?.[0] : undefined;
    set(commitConfig(state, scopedName ? `Text cleaning · ${scopedName}` : "Text cleaning", { preparation: { ...state.preparation, text } }, scope));
  },
  setDatePreparation: (patch) => {
    const state = get();
    const dates = { ...state.preparation.dates, ...patch };
    const eligible = dateOperationColumns(state.dataset?.columns ?? [], { ...state.preparation, dates }).length;
    const scope = get().scopeStats(dates.columnIds, eligible);
    const scopedName = dates.columnIds.length === 1 ? scope.affectedColumns?.[0] : undefined;
    set(commitConfig(state, scopedName ? `Date standardization · ${scopedName}` : "Date standardization", { preparation: { ...state.preparation, dates } }, scope));
  },
  setPhonePreparation: (patch) => {
    const state = get();
    const phones = { ...state.preparation.phones, ...patch };
    const eligible = phoneOperationColumns(state.dataset?.columns ?? [], { ...state.preparation, phones }).length;
    const scope = get().scopeStats(phones.columnIds, eligible);
    const scopedName = phones.columnIds.length === 1 ? scope.affectedColumns?.[0] : undefined;
    set(commitConfig(state, scopedName ? `Phone standardization · ${scopedName}` : "Phone standardization", { preparation: { ...state.preparation, phones } }, scope));
  },
  setMissingDetection: (patch) => {
    const state = get();
    const detection = { ...state.preparation.missing.detection, ...patch };
    set(commitConfig(state, "Missing-value markers", { preparation: { ...state.preparation, missing: { ...state.preparation.missing, detection } } }));
  },
  setMissingFillStrategy: (columnId, strategy, raw) => {
    const state = get();
    const dataset = state.dataset;
    const column = dataset?.columns.find((item) => item.id === columnId);
    if (!column || column.calculated) return "This column cannot be filled by the cleaning tool.";
    if (strategy !== "custom" && strategy !== "leave") {
      const support = strategySupported(strategy, column);
      if (!support.ok) return support.reason ?? "This strategy does not apply to this column.";
    }
    const fills = { ...state.preparation.missing.fills };
    const columnLabel = `Missing values · ${column.name}`;
    if (strategy === "leave") {
      delete fills[columnId];
      set(commitConfig(state, columnLabel, { preparation: { ...state.preparation, missing: { ...state.preparation.missing, fills } } }));
      return null;
    }
    if (strategy === "custom") {
      if (raw !== undefined && raw.trim() === "") return "Enter the replacement value to use, or pick another strategy.";
      if (raw !== undefined) {
        const parsed = parseEditedCell(raw, column);
        if (!parsed.ok || parsed.value === null) return parsed.ok ? "Enter a non-empty replacement value." : parsed.error;
        fills[columnId] = { strategy, value: parsed.value };
      } else {
        // Selecting "Custom value" first: the value is committed when entered.
        fills[columnId] = { strategy };
      }
    } else {
      fills[columnId] = { strategy };
    }
    set(commitConfig(state, columnLabel, { preparation: { ...state.preparation, missing: { ...state.preparation.missing, fills } } }));
    return null;
  },
  clearMissingFill: (columnId) => {
    const state = get();
    const fills = { ...state.preparation.missing.fills };
    if (!fills[columnId]) return;
    delete fills[columnId];
    const column = state.dataset?.columns.find((item) => item.id === columnId);
    set(commitConfig(state, `Missing values · ${column?.name ?? columnId}`, { preparation: { ...state.preparation, missing: { ...state.preparation.missing, fills } } }));
  },
  setDuplicates: (patch) => {
    const state = get();
    const duplicates = { ...state.preparation.duplicates, ...patch };
    set(commitConfig(state, "Duplicate removal", { preparation: { ...state.preparation, duplicates } }));
  },
  /* ------------------------------ find & replace ------------------------------ */
  addReplacement: (columnId) => {
    const state = get();
    const rule: ReplaceRule = { id: uid("p"), find: "", replace: "", columnId: columnId ?? "*", caseSensitive: false, wholeCell: false, matchMode: "contains", enabled: true };
    set(commitConfig(state, "Add replacement rule", { replacements: [...state.replacements, rule] }));
  },
  updateReplacement: (id, patch) => {
    const state = get();
    const index = state.replacements.findIndex((rule) => rule.id === id);
    if (index < 0) return;
    const rule = state.replacements[index]!;
    const columns = state.dataset?.columns ?? [];
    const columnName = rule.columnId === "*" ? "all columns" : columns.find((column) => column.id === rule.columnId)?.name ?? rule.columnId;
    const label = `Updated replacement rule ${index + 1} (${columnName})`;
    set(commitConfig(state, label, { replacements: state.replacements.map((item) => (item.id === id ? { ...item, ...patch } : item)) }));
  },
  removeReplacement: (id) => {
    const state = get();
    const index = state.replacements.findIndex((rule) => rule.id === id);
    set(commitConfig(state, `Remove replacement rule ${index + 1}`, { replacements: state.replacements.filter((rule) => rule.id !== id) }));
  },
  moveReplacement: (id, dir) => {
    const state = get();
    const index = state.replacements.findIndex((rule) => rule.id === id);
    const next = index + dir;
    if (index < 0 || next < 0 || next >= state.replacements.length) return;
    const rules = state.replacements.slice();
    const [item] = rules.splice(index, 1);
    if (!item) return;
    rules.splice(next, 0, item);
    set(commitConfig(state, "Reorder replacement rules", { replacements: rules }));
  },
  setReplacementEnabled: (id, enabled) => {
    const state = get();
    const index = state.replacements.findIndex((rule) => rule.id === id);
    if (index < 0) return;
    set(commitConfig(state, `Edit replacement rule ${index + 1}`, { replacements: state.replacements.map((rule) => (rule.id === id ? { ...rule, enabled } : rule)) }));
  },
  /* --------------------------------- filters --------------------------------- */
  setFilterLogic: (logic) => {
    const state = get();
    set(commitConfig(state, logic === "and" ? "Filter logic: match all" : "Filter logic: match any", { filters: { ...state.filters, logic } }));
  },
  addCondition: () => {
    const state = get();
    const dataset = state.dataset;
    if (!dataset) return;
    const column = dataset.columns.find((item) => item.included) ?? dataset.columns[0];
    if (!column) return;
    const condition: FilterCondition = { id: uid("f"), columnId: column.id, op: column.type === "date" ? "date_eq" : column.type === "boolean" ? "bool_true" : "eq", value: "", value2: "", includeMissing: false };
    set(commitConfig(state, `Added filter · ${column.name}`, { filters: { ...state.filters, conditions: [...state.filters.conditions, condition] } }));
  },
  updateCondition: (id, patch) => {
    const state = get();
    const condition = state.filters.conditions.find((item) => item.id === id);
    const columnName = condition ? state.dataset?.columns.find((column) => column.id === condition.columnId)?.name ?? "" : "";
    const label = columnName ? `Updated filter · ${columnName}` : "Updated filter condition";
    set(commitConfig(state, label, { filters: { ...state.filters, conditions: state.filters.conditions.map((condition) => (condition.id === id ? { ...condition, ...patch } : condition)) } }));
  },
  removeCondition: (id) => {
    const state = get();
    const condition = state.filters.conditions.find((item) => item.id === id);
    const columnName = condition ? state.dataset?.columns.find((column) => column.id === condition.columnId)?.name ?? "" : "";
    set(commitConfig(state, columnName ? `Removed filter · ${columnName}` : "Removed filter condition", { filters: { ...state.filters, conditions: state.filters.conditions.filter((condition) => condition.id !== id) } }));
  },
  clearFilters: () => {
    const state = get();
    if (!state.filters.conditions.length && state.search === "") return;
    set(commitConfig(state, "Clear filters", { filters: emptyFilters() }));
    set({ search: "" });
  },
  saveFilterPreset: (name) => {
    const state = get();
    const preset: FilterPreset = { id: uid("preset"), name: name.trim() || "Preset", filters: state.filters };
    set(commitConfig(state, `Save filter preset “${preset.name}”`, { filterPresets: [...state.filterPresets, preset] }));
  },
  applyFilterPreset: (id) => {
    const state = get();
    const preset = state.filterPresets.find((item) => item.id === id);
    if (!preset) return;
    set(commitConfig(state, `Apply filter preset “${preset.name}”`, { filters: preset.filters }));
  },
  removeFilterPreset: (id) => {
    const state = get();
    const preset = state.filterPresets.find((item) => item.id === id);
    set(commitConfig(state, `Delete filter preset “${preset?.name ?? ""}”`, { filterPresets: state.filterPresets.filter((item) => item.id !== id) }));
  },
  /* --------------------------------- sorting --------------------------------- */
  toggleHeaderSort: (columnId) => {
    const state = get();
    const sorts = state.sorts;
    if (sorts.length === 1 && sorts[0]?.columnId === columnId) {
      if (sorts[0].direction === "asc") set(commitConfig(state, "Sort", { sorts: [{ ...sorts[0], direction: "desc" }] }));
      else set(commitConfig(state, "Sort", { sorts: [] }));
      return;
    }
    set(commitConfig(state, "Sort", { sorts: [{ id: uid("s"), columnId, direction: "asc" }] }));
  },
  addSort: () => {
    const state = get();
    const column = state.dataset?.columns.find((item) => item.included);
    if (!column) return;
    set(commitConfig(state, `Added sort · ${column.name}`, { sorts: [...state.sorts, { id: uid("s"), columnId: column.id, direction: "asc" }] }));
  },
  updateSort: (id, patch) => {
    const state = get();
    const rule = state.sorts.find((item) => item.id === id);
    const columnName = rule ? state.dataset?.columns.find((column) => column.id === rule.columnId)?.name ?? "" : "";
    set(commitConfig(state, columnName ? `Updated sort · ${columnName}` : "Updated sort rule", { sorts: state.sorts.map((item) => (item.id === id ? { ...item, ...patch } : item)) }));
  },
  removeSort: (id) => {
    const state = get();
    const rule = state.sorts.find((item) => item.id === id);
    const columnName = rule ? state.dataset?.columns.find((column) => column.id === rule.columnId)?.name ?? "" : "";
    set(commitConfig(state, columnName ? `Removed sort · ${columnName}` : "Removed sort rule", { sorts: state.sorts.filter((item) => item.id !== id) }));
  },
  moveSort: (id, dir) => {
    const state = get();
    const sorts = state.sorts.slice();
    const index = sorts.findIndex((rule) => rule.id === id);
    const next = index + dir;
    if (index < 0 || next < 0 || next >= sorts.length) return;
    const [item] = sorts.splice(index, 1);
    if (!item) return;
    sorts.splice(next, 0, item);
    set(commitConfig(state, "Reorder sort rules", { sorts }));
  },
  clearSorts: () => {
    const state = get();
    if (!state.sorts.length) return;
    set(commitConfig(state, "Clear sorting", { sorts: [] }));
  },
  /* -------------------------------- grouping --------------------------------- */
  setGroupColumn: (index, columnId) => {
    const state = get();
    const columnName = state.dataset?.columns.find((column) => column.id === columnId)?.name;
    const label = columnName ? (index === 0 ? `Grouped by ${columnName}` : `Group level ${index + 1}: ${columnName}`) : `Cleared group level ${index + 1}`;
    set({ ...commitConfig(state, label, { groups: { ...state.groups, columnIds: setLevel(state.groups.columnIds, index, columnId) } }), collapsedGroupKeys: [] });
  },
  addGroupLevel: () => {
    const state = get();
    set({ ...commitConfig(state, "Grouping", { groups: { ...state.groups, columnIds: addLevel(state.groups.columnIds) } }), collapsedGroupKeys: [] });
  },
  removeGroupLevel: (index) => {
    const state = get();
    set({ ...commitConfig(state, "Grouping", { groups: { ...state.groups, columnIds: removeLevel(state.groups.columnIds, index) } }), collapsedGroupKeys: [] });
  },
  moveGroupLevel: (index, direction) => {
    const state = get();
    set({ ...commitConfig(state, "Grouping", { groups: { ...state.groups, columnIds: moveLevel(state.groups.columnIds, index, direction) } }), collapsedGroupKeys: [] });
  },
  collapsedGroupKeys: [],
  toggleGroupCollapsed: (key) => {
    const current = get().collapsedGroupKeys;
    set({ collapsedGroupKeys: current.includes(key) ? current.filter((item) => item !== key) : [...current, key] });
  },
  setCollapsedGroups: (keys) => set({ collapsedGroupKeys: [...new Set(keys)] }),
  arrangeShowHidden: false,
  setArrangeShowHidden: (arrangeShowHidden) => set({ arrangeShowHidden }),
  updateTotals: (patch) => {
    const state = get();
    const totals = state.totals;
    // History reports the exact setting that changed, with old → new values
    // taken from the operation's first snapshot while typing coalesces.
    const previous = state.editHistory[state.historyIndex - 1];
    const continuingTotals = (key: string) => previous?.key === key ? previous.beforeSideState?.totals ?? totals : totals;
    let label = "Updated summary totals";
    let key: string | undefined;
    if (patch.subtotalLabel !== undefined) { const before = continuingTotals("totals:subtotalLabel"); label = `Changed subtotal label: ${before.subtotalLabel || "Subtotal"} → ${patch.subtotalLabel}`; key = "totals:subtotalLabel"; }
    else if (patch.grandLabel !== undefined) { const before = continuingTotals("totals:grandLabel"); label = `Changed grand-total label: ${before.grandLabel || "Grand total"} → ${patch.grandLabel}`; key = "totals:grandLabel"; }
    else if (patch.showSubtotals !== undefined) { label = patch.showSubtotals ? "Enabled subtotals" : "Disabled subtotals"; }
    else if (patch.showGrandTotal !== undefined) { label = patch.showGrandTotal ? "Enabled grand total" : "Disabled grand total"; }
    else if (patch.includeRecordCount !== undefined) { label = patch.includeRecordCount ? "Included record count in totals" : "Excluded record count from totals"; }
    set(commitConfig(state, label, { totals: { ...totals, ...patch } }, undefined, key));
  },
  setTotalAgg: (columnId, op) => {
    const state = get();
    const aggs = state.totals.aggs.filter((agg) => agg.columnId !== columnId);
    if (op !== "none") aggs.push({ id: uid("total"), columnId, op });
    set(commitConfig(state, "Summary totals", { totals: { ...state.totals, aggs } }));
  },
  updateGroups: (patch) => {
    const state = get();
    set({ ...commitConfig(state, "Grouping", { groups: { ...state.groups, ...patch } }), ...(patch.dateModes ? { collapsedGroupKeys: [] } : {}) });
  },
  updateReport: (patch) => {
    const state = get();
    const current = state.report;
    const report = { ...current, ...patch, title: (patch.title ?? current.title).slice(0, 120), subtitle: (patch.subtitle ?? current.subtitle).slice(0, 600) };
    // Filename changes are undoable workspace operations; the rest of the PDF
    // settings are presentation-only and stay out of the operation history.
    if (patch.filename !== undefined) {
      const next = patch.filename.trim();
      if (next && next !== current.filename) {
        const previous = state.editHistory[state.historyIndex - 1];
        // While typing, "old" is the value before the whole edit began. The
        // command is captured against the PRE-edit state so undo restores it.
        const beforeFilename = previous?.key === "report:filename" ? previous.beforeSideState?.report?.filename ?? current.filename : current.filename;
        const commandState = commitConfig(state, `Renamed file: ${beforeFilename} → ${next}`, { report }, undefined, "report:filename");
        set({ ...commandState });
        return;
      }
    }
    set({ report });
  },
  applyReportPreset: (preset) => set({ report: { ...get().report, ...REPORT_PRESETS[preset], preset } }),
  showAllColumns: () => {
    const dataset = get().dataset;
    if (!dataset) return;
    set({ dataset: { ...dataset, columns: dataset.columns.map((column) => ({ ...column, included: true })) } });
  },
  resetSteps: () => {
    const state = get();
    const dataset = state.dataset;
    set({
      filters: emptyFilters(),
      sorts: [],
      replacements: [],
      groups: defaultGroups(),
      totals: defaultTotals(),
      preparation: defaultPreparation(),
      search: "",
      includeStructural: false,
      dataset: dataset ? { ...dataset, columns: dataset.columns.filter((column) => !column.calculated) } : null,
      editHistory: [],
      historyIndex: 0,
    });
  },
  setBusy: (busy) => set({ busy }),
  updateSourceCell: (rowId, columnId, raw) => {
    const state = get();
    const dataset = state.dataset;
    const column = dataset?.columns.find((item) => item.id === columnId);
    const row = dataset?.rows.find((item) => item.id === rowId);
    if (!dataset || !column || !row) return "This cell is no longer available.";
    if (column.calculated) return "Calculated columns are read-only.";
    let parsed = parseEditedCell(raw, column);
    if (!parsed.ok) return parsed.error;
    let nextColumn = column;
    if (column.type === "empty" && parsed.value !== null) {
      const inferred = inferColumnType([parsed.value], state.dateOrder);
      if (inferred !== "empty") {
        nextColumn = { ...column, type: inferred, align: inferred === "boolean" ? "center" : "left" };
        const converted = coerceToType(parsed.value, inferred, state.dateOrder);
        parsed = { ok: true, value: converted };
      }
    }
    const before = row.cells[columnId] ?? null;
    if (cellsEqual(before, parsed.value) && nextColumn === column) return null;
    const edit: CellEdit = { rowId, columnId, before, after: parsed.value };
    // The visible row number is a user-facing locator captured at edit time;
    // the undo engine always targets the stable internal row id.
    const rowNumber = dataset.rows.findIndex((item) => item.id === rowId) + 1;
    let history = state.editHistory.slice(0, state.historyIndex);
    const previous = history[history.length - 1];
    const key = `cell:${rowId}:${columnId}`;
    const label = `Updated ${column.name} · Row ${rowNumber.toLocaleString("en-US")}`;
    // Consecutive edits to the same cell coalesce into one operation (typing).
    if (previous?.edits?.length === 1 && previous.key === key) {
      history[history.length - 1] = { ...previous, label, edits: [{ ...previous.edits[0]!, after: parsed.value }] };
    } else {
      history.push({ label, at: Date.now(), key, edits: [edit], ...(nextColumn !== column ? { beforeColumns: dataset.columns, afterColumns: dataset.columns.map((item) => item.id === columnId ? nextColumn : item) } : {}) });
    }
    if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
    set({
      dataset: { ...dataset, columns: dataset.columns.map((item) => item.id === columnId ? nextColumn : item), rows: dataset.rows.map((item) => item.id === rowId ? { ...item, viewAnchorId: undefined, cells: { ...item.cells, [columnId]: parsed.value } } : item) },
      editHistory: history,
      historyIndex: history.length,
    });
    return null;
  },
  resetSourceCell: (rowId, columnId) => {
    const state = get();
    const dataset = state.dataset;
    const original = state.originalRows?.find((row) => row.id === rowId);
    const current = dataset?.rows.find((row) => row.id === rowId);
    const column = dataset?.columns.find((item) => item.id === columnId);
    if (!dataset || !original || !current || !column || column.calculated) return;
    const before = current.cells[columnId] ?? null;
    const after = original.cells[columnId] ?? null;
    if (cellsEqual(before, after)) return;
    const edit: CellEdit = { rowId, columnId, before, after };
    let history = state.editHistory.slice(0, state.historyIndex);
    history.push({ label: `Reset ${column.name} to imported value`, at: Date.now(), edits: [edit] });
    if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
    set({
      dataset: { ...dataset, rows: dataset.rows.map((row) => row.id === rowId ? { ...row, viewAnchorId: undefined, cells: { ...row.cells, [columnId]: after } } : row) },
      editHistory: history,
      historyIndex: history.length,
    });
  },
  restoreOriginalImport: () => {
    const state = get();
    const dataset = state.dataset;
    const originalRows = state.originalRows;
    const originalColumns = recoverOriginalColumns(state);
    if (!dataset || !originalRows || !originalColumns) return;

    // Restore both parts of the imported structure. Previously only source rows
    // were restored, so deleted/renamed columns could never return.
    const next = { ...dataset, rows: originalRows, columns: originalColumns };
    const resetConfig: ConfigPatch = {
      filters: emptyFilters(),
      sorts: [],
      replacements: [],
      groups: defaultGroups(),
      totals: defaultTotals(),
      preparation: defaultPreparation(),
      filterPresets: [],
      search: "",
      includeStructural: false,
    };
    set({
      ...appendStructureCommand(state, next, "Restore original import", {
        affectedRecords: originalRows.length,
        affectedColumns: originalColumns.map((column) => column.name),
        detail: "Imported rows and columns restored; preparation and arrangement cleared.",
      }, resetConfig),
      ...resetConfig,
      originalColumns,
      dismissedIssues: [],
      collapsedGroupKeys: [],
    });
  },
  revertOperation: (commandIndex) => {
    const state = get();
    const command = state.editHistory[commandIndex];
    if (!command || commandIndex >= state.historyIndex) return false;
    // A dataset command can only be reverted by undoing everything after it.
    if (command.beforeRows || command.afterRows || command.beforeColumns || command.afterColumns || command.edits) return false;
    const touched = Object.keys(command.beforeSideState ?? {}) as ConfigKey[];
    if (!touched.length) return false;
    // Incompatible when a later still-applied operation touched the same keys.
    for (let later = commandIndex + 1; later < state.historyIndex; later += 1) {
      const laterKeys = Object.keys(state.editHistory[later]?.beforeSideState ?? {});
      if (laterKeys.some((key) => touched.includes(key as ConfigKey))) return false;
    }
    const restore: ConfigPatch = {};
    const writableRestore = restore as Record<ConfigKey, Session[ConfigKey]>;
    for (const key of touched) writableRestore[key] = command.beforeSideState?.[key] as Session[ConfigKey];
    // Rewrite later snapshots so undo/redo stay consistent after the splice.
    const history = state.editHistory.slice();
    history.splice(commandIndex, 1);
    for (let later = commandIndex; later < history.length; later += 1) {
      const item = history[later]!;
      if (!item.beforeSideState && !item.afterSideState) continue;
      const beforeSideState = { ...item.beforeSideState };
      const afterSideState = { ...item.afterSideState };
      for (const key of touched) {
        delete beforeSideState[key];
        delete afterSideState[key];
      }
      history[later] = { ...item, beforeSideState, afterSideState };
    }
    set({ ...restore, editHistory: history, historyIndex: state.historyIndex - 1 });
    return true;
  },
  dismissIssue: (issueId) => {
    const dismissedIssues = get().dismissedIssues;
    if (dismissedIssues.includes(issueId)) return;
    set({ dismissedIssues: [...dismissedIssues, issueId] });
  },
  restoreDismissedIssue: (issueId) => {
    set({ dismissedIssues: get().dismissedIssues.filter((id) => id !== issueId) });
  },
  undoEdit: () => {
    const state = get();
    if (!state.dataset || state.historyIndex <= 0) return;
    const command = state.editHistory[state.historyIndex - 1];
    if (!command) return;
    if (command.patch) {
      // Configuration operation: restore only the keys it touched.
      set({ ...(command.beforeSideState ?? {}), historyIndex: state.historyIndex - 1 });
      return;
    }
    set({
      dataset: {
        ...state.dataset,
        ...(command.beforeRows ? { rows: command.beforeRows } : { rows: applyCellEdits(state.dataset.rows, command.edits ?? [], "before") }),
        ...(command.beforeColumns ? { columns: command.beforeColumns } : {}),
      },
      ...(command.beforeSideState ?? {}),
      historyIndex: state.historyIndex - 1,
    });
  },
  redoEdit: () => {
    const state = get();
    if (!state.dataset || state.historyIndex >= state.editHistory.length) return;
    const command = state.editHistory[state.historyIndex];
    if (!command) return;
    if (command.patch) {
      set({ ...(command.afterSideState ?? {}), historyIndex: state.historyIndex + 1 });
      return;
    }
    set({
      dataset: {
        ...state.dataset,
        ...(command.afterRows ? { rows: command.afterRows } : { rows: applyCellEdits(state.dataset.rows, command.edits ?? [], "after") }),
        ...(command.afterColumns ? { columns: command.afterColumns } : {}),
      },
      ...(command.afterSideState ?? {}),
      historyIndex: state.historyIndex + 1,
    });
  },
  restoreWorkspace: (workspace) => {
    const legacyGroups = workspace.groups as GroupConfig & {
      aggs?: import("@/lib/docbit/types.ts").Agg[];
      subtotals?: boolean;
      grand?: boolean;
      grandLabel?: string;
    };
    const migratedTotals: TotalsConfig = {
      ...defaultTotals(),
      ...(workspace.totals ?? {}),
      ...(!workspace.totals ? {
        aggs: (legacyGroups.aggs ?? []).filter((agg) => agg.op !== "count"),
        showSubtotals: legacyGroups.subtotals ?? false,
        showGrandTotal: legacyGroups.grand ?? false,
        includeRecordCount: (legacyGroups.aggs ?? []).some((agg) => agg.op === "count"),
        grandLabel: legacyGroups.grandLabel ?? "Grand total",
      } : {}),
    };
    // Workspaces saved before 1.26 carry the old flat `cleaning` configuration.
    const legacyCleaning = (workspace as PersistedWorkspace & { cleaning?: unknown }).cleaning;
    const preparation = workspace.preparation
      ? normalizePreparation(workspace.preparation)
      : normalizePreparation(legacyCleaning ?? defaultPreparation());
    set({
      ...workspace,
      workspaceId: workspace.workspaceId || uid("ws"),
      originalColumns: workspace.originalColumns ?? workspace.dataset?.columns ?? null,
      preparation,
      filterPresets: Array.isArray(workspace.filterPresets) ? workspace.filterPresets.filter((preset) => preset && typeof preset.id === "string" && preset.filters && Array.isArray(preset.filters.conditions)) : [],
      dismissedIssues: Array.isArray(workspace.dismissedIssues) ? workspace.dismissedIssues.filter((id) => typeof id === "string") : [],
      groups: { columnIds: normalizeLevels(legacyGroups.columnIds ?? [""]), dateModes: Object.fromEntries(Object.entries(legacyGroups.dateModes ?? {}).filter(([, mode]) => mode === "day" || mode === "timestamp")) },
      collapsedGroupKeys: [],
      totals: migratedTotals,
      columnManagerOpen: false,
      report: {
        ...defaultReport(workspace.dataset?.meta.fileName ?? "Report"),
        ...workspace.report,
        title: (workspace.report.title ?? defaultReport(workspace.dataset?.meta.fileName ?? "Report").title).slice(0, 120),
        subtitle: (workspace.report.subtitle ?? "").slice(0, 600),
        organizationName: workspace.report.organizationName?.trim() ? workspace.report.organizationName : "DocBit",
        brandingDescription: workspace.report.brandingDescription ?? "Generate PDFs from Excel, CSV & JSON",
        showReportingPeriod: workspace.report.showReportingPeriod ?? true,
        showRecordCount: workspace.report.showRecordCount ?? true,
        showReference: workspace.report.showReference ?? true,
        summaryCards: (() => {
          // Legacy workspaces kept custom and calculated cards in two sets; both
          // merge into the single six-card bar, custom cards first.
          const legacyAutomatic = (workspace.report as { automaticSummaryCards?: unknown }).automaticSummaryCards;
          const custom = Array.isArray(workspace.report.summaryCards) ? workspace.report.summaryCards : [];
          const automatic = Array.isArray(legacyAutomatic) ? legacyAutomatic as ReportSummaryCard[] : [];
          return [...custom, ...automatic]
            // These IDs were previously inserted automatically as defaults. They are not
            // user-added cards, so remove them during migration to the user-managed bar.
            .filter((card) => !["reporting-period", "enquiry", "created-by"].includes(card.id))
            .slice(0, 6);
        })(),
        createdBy: workspace.report.createdBy ?? "Inayat",
        createdByLabel: workspace.report.createdByLabel ?? "Created by",
        referenceLabel: !workspace.report.referenceLabel || workspace.report.referenceLabel === "Reference" ? "Enquiry" : workspace.report.referenceLabel,
        documentReference: workspace.report.documentReference?.trim() ? workspace.report.documentReference : ((!workspace.report.referenceLabel || workspace.report.referenceLabel === "Reference") ? "+91 0123456789" : workspace.report.documentReference),
        socialLinks: (() => {
          const hasSavedLinks = Array.isArray(workspace.report.socialLinks);
          const links = hasSavedLinks ? workspace.report.socialLinks! : DOCBIT_SOCIAL_LINKS.map((link) => ({ ...link }));
          const legacyWebsite = workspace.report.headerText?.trim();
          if (legacyWebsite && !workspace.report.socialLinks?.some((link) => link.platform === "website")) {
            const url = /^https?:\/\//i.test(legacyWebsite) ? legacyWebsite : `https://${legacyWebsite}`;
            if (links.some((link) => link.platform === "website")) {
              return links.map((link) => link.platform === "website" ? { ...link, url } : link);
            }
            return [...links, { id: "website-migrated", platform: "website" as const, url }];
          }
          return links;
        })(),
        headerText: "",
      },
      phase: "studio",
      editHistory: [],
      historyIndex: 0,
      sourceFile: null,
      busy: null,
      importError: null,
      sheetOpen: false,
    });
  },
}));
