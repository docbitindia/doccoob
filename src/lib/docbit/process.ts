import { formatCell, parseLooseNumber } from "./format.ts";
import { aggregateValues } from "./analytics.ts";
import { groupPathKey, groupValue } from "./group-keys.ts";
import { applyPreparation, defaultPreparation, normalizePreparation, type PreparationResult } from "./cleaning.ts";
import { applyCompiledReplacements, compileReplacementRules, isCalculatedRule, validateRule } from "./replacements.ts";
import { activeConditions, evaluateCondition } from "./filters.ts";
import { compareRows, resolveSortRules } from "./sorting.ts";
import { readViewCellFactory } from "./view-cells.ts";
import { evalPreparedFormula, prepareFormula, type CompiledFormula } from "./formula.ts";
import type {
  Agg,
  Cell,
  Column,
  DataRow,
  Dataset,
  FilterCondition,
  FilterState,
  GroupConfig,
  GroupSummary,
  Metric,
  PreparationConfig,
  ProcessResult,
  ReplaceRule,
  SortRule,
  TotalsConfig,
  ViewItem,
} from "./types.ts";

export type ProcessConfig = {
  filters: FilterState;
  sorts: SortRule[];
  replacements: ReplaceRule[];
  groups: GroupConfig;
  totals?: TotalsConfig;
  search: string;
  includeStructural: boolean;
  /** Preparation (cleaning) configuration; normalized on use. */
  preparation?: PreparationConfig;
};

const FORMULA_STAGE_RULES = (rule: ReplaceRule, columns: Column[]) => isCalculatedRule(rule, columns);

export function processDataset(dataset: Dataset, config: ProcessConfig): ProcessResult {
  const preparation = normalizePreparation(config.preparation ?? defaultPreparation());
  const source: DataRow[] = [];
  if (config.includeStructural) {
    for (let i = 0; i < dataset.rows.length; i += 1) {
      const row = dataset.rows[i]!;
      if (row.sourceKind !== "separator") source.push(row);
    }
  } else {
    for (let i = 0; i < dataset.rows.length; i += 1) {
      const row = dataset.rows[i]!;
      if (!row.structural) source.push(row);
    }
  }

  // Stage 1 — preparation (cleaning): text, dates, phones, missing values, duplicates.
  const preparationResult: PreparationResult = applyPreparation(source, dataset.columns, preparation);
  const cleanedSource = preparationResult.rows;

  // Stage 2 — find & replace on source columns (rules for calculated columns run later).
  const preRules = config.replacements.filter((rule) => !FORMULA_STAGE_RULES(rule, dataset.columns));
  const postRules = config.replacements.filter((rule) => FORMULA_STAGE_RULES(rule, dataset.columns));
  const compiledPreRules = compileReplacementRules(preRules, dataset.columns);

  let replacementHits = 0;
  let working: DataRow[] = cleanedSource;
  if (compiledPreRules.length) {
    const nextWorking: DataRow[] = new Array(working.length);
    for (let r = 0; r < working.length; r += 1) {
      const outcome = applyCompiledReplacements(working[r]!, compiledPreRules);
      replacementHits += outcome.hits;
      nextWorking[r] = outcome.row;
    }
    working = nextWorking;
  }

  // Stage 3 — calculated columns (compiled once, evaluated in a single pass per row).
  const formulaErrors: Record<string, string> = {};
  const calcColumns = dataset.columns.filter((column) => column.calculated);
  if (calcColumns.length) {
    const plans: { columnId: string; compiled: CompiledFormula | null }[] = [];
    for (let i = 0; i < calcColumns.length; i += 1) {
      const column = calcColumns[i]!;
      const formula = column.calculated?.formula ?? "";
      const prepared = prepareFormula(formula, dataset.columns, column.id);
      if (prepared.error || !prepared.compiled) {
        formulaErrors[column.id] = prepared.error ?? "This formula could not be read.";
        plans.push({ columnId: column.id, compiled: null });
      } else {
        plans.push({ columnId: column.id, compiled: prepared.compiled });
      }
    }
    const nextWorking: DataRow[] = new Array(working.length);
    for (let r = 0; r < working.length; r += 1) {
      const row = working[r]!;
      const cells = { ...row.cells };
      for (let p = 0; p < plans.length; p += 1) {
        const plan = plans[p]!;
        if (!plan.compiled) {
          cells[plan.columnId] = null;
          continue;
        }
        try {
          cells[plan.columnId] = evalPreparedFormula(plan.compiled, cells);
        } catch (error) {
          formulaErrors[plan.columnId] = error instanceof Error ? error.message : "This formula failed.";
          cells[plan.columnId] = null;
        }
      }
      nextWorking[r] = { ...row, cells };
    }
    working = nextWorking;
  }

  // Stage 4 — find & replace for calculated columns (explicitly after formulas).
  const compiledPostRules = compileReplacementRules(postRules, dataset.columns);
  if (compiledPostRules.length) {
    const nextWorking: DataRow[] = new Array(working.length);
    for (let r = 0; r < working.length; r += 1) {
      const outcome = applyCompiledReplacements(working[r]!, compiledPostRules);
      replacementHits += outcome.hits;
      nextWorking[r] = outcome.row;
    }
    working = nextWorking;
  }

  const columns = effectiveColumns(dataset.columns, working);
  const columnsById = new Map<string, Column>(columns.map((column) => [column.id, column] as const));
  const readViewCell = readViewCellFactory(working);
  const resolveFilterCells = (row: DataRow): Record<string, Cell> => {
    if (!row.viewAnchorId) return row.cells;
    const out: Record<string, Cell> = {};
    for (let c = 0; c < columns.length; c += 1) {
      const id = columns[c]!.id;
      out[id] = readViewCell(row, id);
    }
    return out;
  };

  // Stage 5 — filter + search with explicit missing-value semantics.
  const conditions = activeConditions(config.filters, columns);
  const logic = config.filters.logic;
  const detection = preparation.missing.detection;
  const conditionCols = conditions.map((condition) => columnsById.get(condition.columnId));

  let rows: DataRow[];
  if (conditions.length === 0) {
    rows = working;
  } else {
    rows = [];
    const condLen = conditions.length;
    for (let r = 0; r < working.length; r += 1) {
      const row = working[r]!;
      const cells = resolveFilterCells(row);
      let matched = logic === "and";
      for (let c = 0; c < condLen; c += 1) {
        const outcome = evaluateCondition(cells, conditions[c]!, conditionCols[c], detection).matched;
        if (logic === "and") {
          if (!outcome) {
            matched = false;
            break;
          }
        } else if (outcome) {
          matched = true;
          break;
        }
      }
      if (matched) rows.push(row);
    }
  }

  const query = config.search.trim().toLowerCase();
  if (query) {
    const colCount = columns.length;
    const isPlainText = columns.map(
      (column) => column.type === "text" && !column.format.textTrim && column.format.textCase === "none" && column.emptyDisplay === "",
    );
    const matchedRows: DataRow[] = [];
    for (let r = 0; r < rows.length; r += 1) {
      const row = rows[r]!;
      let hit = false;
      for (let c = 0; c < colCount; c += 1) {
        const column = columns[c]!;
        const raw = readViewCell(row, column.id);
        if (raw === null) continue;
        const rawLower = (typeof raw === "string" ? raw : String(raw)).toLowerCase();
        if (rawLower.includes(query)) {
          hit = true;
          break;
        }
        if (!isPlainText[c] && formatCell(raw, column).toLowerCase().includes(query)) {
          hit = true;
          break;
        }
      }
      if (hit) matchedRows.push(row);
    }
    rows = matchedRows;
  }

  // Stage 6 — apply explicit sorts, then collect rows into groups in encounter order.
  const groupIds = [...new Set(config.groups.columnIds.filter((id) => id && columnsById.has(id)))];
  const sortRules = resolveSortRules(config.sorts, columns);
  if (sortRules.length) {
    rows = [...rows].sort((a, b) => compareRows(a, b, sortRules, readViewCell));
  }
  const included = columns.filter((column) => column.included);
  const totals = config.totals ?? { showSubtotals: false, showGrandTotal: false, includeRecordCount: false, aggs: [], subtotalLabel: "Subtotal", grandLabel: "Grand total" };
  const { view: builtView, summaries, grand, groupKeys } = buildView(rows, columnsById, config.groups, totals, groupIds, readViewCell);
  const view = preserveSourceSeparators(builtView, dataset.rows, rows, groupIds, config.sorts);
  return {
    columns,
    included,
    rows,
    view,
    sourceRecords: source.length,
    formulaErrors,
    replacementHits,
    preparationStats: preparationResult.stats,
    matchCount: rows.length,
    excludedCount: Math.max(source.length - rows.length, 0),
    summaries,
    grand,
    groupKeys,
  };
}

/** Source blank lines are layout nodes. Keep them in the view while keeping
 * them out of record counts, cleaning, calculations and duplicate checks. */
function preserveSourceSeparators(view: ViewItem[], source: DataRow[], includedRows: DataRow[], groupIds: string[], sorts: SortRule[]): ViewItem[] {
  if (groupIds.length || sorts.length || !source.some((row) => row.sourceKind === "separator")) return view;
  const included = new Set<string>();
  for (let i = 0; i < includedRows.length; i += 1) included.add(includedRows[i]!.id);
  const separatorAfter = new Map<string, ViewItem[]>();
  for (let index = 0; index < source.length; index += 1) {
    const separator = source[index];
    if (separator?.sourceKind !== "separator") continue;
    let before: DataRow | undefined;
    let after: DataRow | undefined;
    for (let i = index - 1; i >= 0; i -= 1) {
      if (!source[i]?.structural) { before = source[i]; break; }
    }
    for (let i = index + 1; i < source.length; i += 1) {
      if (!source[i]?.structural) { after = source[i]; break; }
    }
    if (!before || !after || !included.has(before.id) || !included.has(after.id)) continue;
    const list = separatorAfter.get(before.id) ?? [];
    list.push({ kind: "separator", key: `${separator.id}:source-separator`, depth: 0 });
    separatorAfter.set(before.id, list);
  }
  if (!separatorAfter.size) return view;
  const next: ViewItem[] = [];
  for (let i = 0; i < view.length; i += 1) {
    const item = view[i]!;
    next.push(item);
    if (item.kind !== "row") continue;
    const seps = separatorAfter.get(item.key);
    if (seps) {
      for (let s = 0; s < seps.length; s += 1) next.push(seps[s]!);
    }
  }
  return next;
}

function effectiveColumns(columns: Column[], rows: DataRow[]): Column[] {
  return columns.map((column) => {
    if (!column.calculated || column.typeLocked) return column;
    const kindCounts = new Map<string, number>();
    let total = 0;
    const colId = column.id;
    for (let r = 0; r < rows.length; r += 1) {
      const value = rows[r]!.cells[colId] ?? null;
      if (value === null || value === "") continue;
      total += 1;
      const kind = typeof value === "number" ? "number" : typeof value === "boolean" ? "boolean" : "text";
      kindCounts.set(kind, (kindCounts.get(kind) ?? 0) + 1);
    }
    if (total === 0) return column;
    const ranked = [...kindCounts.entries()].sort((a, b) => b[1] - a[1]);
    const [top, n] = ranked[0]!;
    if (ranked.length === 1 || n / total >= 0.9) {
      const type = top === "number" ? "number" : top === "boolean" ? "boolean" : "text";
      if (type === column.type) return column;
      return { ...column, type: type as Column["type"] };
    }
    return column.type === "mixed" ? column : { ...column, type: "mixed" as const };
  });
}

function buildView(
  rows: DataRow[],
  columnsById: Map<string, Column>,
  groups: GroupConfig,
  totals: TotalsConfig,
  groupIds: string[],
  readCell: (row: DataRow, columnId: string) => Cell,
): { view: ViewItem[]; summaries: GroupSummary[]; grand: Metric[]; groupKeys: string[] } {
  const groupKeys: string[] = [];
  const aggs = totals.aggs.filter((agg) => {
    if (!agg.columnId || agg.op === "count") return false;
    const column = columnsById.get(agg.columnId);
    return Boolean(column && isStrictNumericColumn(column, rows));
  });
  const hasMetrics = aggs.length > 0 || totals.includeRecordCount;
  const grandMetrics: Metric[] = [
    ...(totals.includeRecordCount ? [{ columnId: null, op: "count" as const, value: rows.length }] : []),
    ...aggs.map((agg) => ({ columnId: agg.columnId, op: agg.op, value: aggregate(rows, agg) })),
  ];
  const grand = totals.showGrandTotal && hasMetrics ? grandMetrics : [];
  const showGrandRow = totals.showGrandTotal;
  if (groupIds.length === 0) {
    const view: ViewItem[] = new Array(rows.length + (showGrandRow ? 1 : 0));
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i]!;
      view[i] = { kind: "row", key: row.id, row, n: i + 1 };
    }
    if (showGrandRow) {
      view[rows.length] = {
        kind: "total",
        key: "grand",
        depth: 0,
        variant: "grand",
        label: totalLabel(totals.grandLabel, "Grand total", totals.includeRecordCount ? rows.length : null),
        metrics: grand,
      };
    }
    return { view, summaries: [], grand, groupKeys };
  }

  const counter = { n: 0 };
  const summaries: GroupSummary[] = [];
  const view = walk(rows, 0, []);
  if (showGrandRow) {
    view.push({
      kind: "total",
      key: "grand",
      depth: 0,
      variant: "grand",
      label: totalLabel(totals.grandLabel, "Grand total", totals.includeRecordCount ? rows.length : null),
      metrics: grand,
    });
  }
  return { view, summaries, grand, groupKeys };

  function walk(bucket: DataRow[], depth: number, path: string[]): ViewItem[] {
    const columnId = groupIds[depth]!;
    const column = columnsById.get(columnId);
    const order: string[] = [];
    const buckets = new Map<string, { rows: DataRow[]; label: string }>();
    const dateMode = groups.dateModes?.[columnId] ?? "day";
    for (let r = 0; r < bucket.length; r += 1) {
      const row = bucket[r]!;
      const value = readCell(row, columnId);
      const { identity, label } = groupValue(value, column, dateMode);
      let entry = buckets.get(identity);
      if (!entry) {
        entry = { rows: [], label };
        buckets.set(identity, entry);
        order.push(identity);
      }
      entry.rows.push(row);
    }
    const items: ViewItem[] = [];
    for (let position = 0; position < order.length; position += 1) {
      const identity = order[position]!;
      const { rows: children, label } = buckets.get(identity)!;
      const nextPath = [...path, identity];
      const key = groupPathKey(nextPath);
      groupKeys.push(key);
      items.push({
        kind: "group",
        key,
        depth,
        label: column ? `${column.name}: ${label}` : label,
        count: children.length,
      });
      if (depth < groupIds.length - 1) {
        const nested = walk(children, depth + 1, nextPath);
        for (let n = 0; n < nested.length; n += 1) items.push(nested[n]!);
      } else {
        for (let c = 0; c < children.length; c += 1) {
          counter.n += 1;
          const row = children[c]!;
          items.push({ kind: "row", key: row.id, row, n: counter.n });
        }
      }
      const metrics: Metric[] = [
        ...(totals.includeRecordCount ? [{ columnId: null, op: "count" as const, value: children.length }] : []),
        ...aggs.map((agg) => ({ columnId: agg.columnId, op: agg.op, value: aggregate(children, agg) })),
      ];
      summaries.push({
        label,
        depth,
        count: children.length,
        metrics: metrics.map((metric) => ({
          ...metric,
          columnName: metric.columnId ? columnsById.get(metric.columnId)?.name ?? "Records" : "Records",
        })),
      });
      if (totals.showSubtotals && groupIds.length > 0 && hasMetrics) {
        items.push({
          kind: "total",
          key: `${key}:sub`,
          depth,
          variant: "sub",
          label: totalLabel(totals.subtotalLabel, "Subtotal", totals.includeRecordCount ? children.length : null, label),
          metrics,
        });
      }
      // A structural spacer separates sibling groups at every level. The last
      // sibling gets none: the enclosing group's own end (or the table's end,
      // or the grand total) already provides the break.
      if (position < order.length - 1) items.push({ kind: "separator", key: `${key}:sep`, depth });
    }
    return items;
  }
}

/**
 * Hides the contents of collapsed groups without touching the data. A
 * collapsed group keeps its heading, its own subtotal and its trailing
 * separator; everything nested inside is skipped. Pure and cheap, so
 * expanding or collapsing never re-runs filtering, sorting or grouping.
 */
export function collapseView(view: ViewItem[], collapsedKeys: Iterable<string>): ViewItem[] {
  const collapsed = collapsedKeys instanceof Set ? collapsedKeys : new Set(collapsedKeys);
  if (collapsed.size === 0) return view;
  const out: ViewItem[] = [];
  let skipDepth: number | null = null;
  for (let i = 0; i < view.length; i += 1) {
    const item = view[i]!;
    if (skipDepth !== null) {
      if (item.kind === "group" && item.depth <= skipDepth) skipDepth = null;
      else if (item.kind === "total" && (item.variant === "grand" || item.depth <= skipDepth)) skipDepth = null;
      else if (item.kind === "separator" && item.depth <= skipDepth) skipDepth = null;
      else continue;
    }
    out.push(item);
    if (item.kind === "group" && collapsed.has(item.key)) skipDepth = item.depth;
  }
  return out;
}

function totalLabel(base: string, fallback: string, count: number | null, groupLabel?: string): string {
  const parts = [base.trim() || fallback, groupLabel, count === null ? "" : `${count.toLocaleString("en-US")} records`].filter(Boolean);
  return parts.join(" · ");
}

function isStrictNumericColumn(column: Column, rows: DataRow[]): boolean {
  if (column.type !== "number") return false;
  let hasNumericValue = false;
  const colId = column.id;
  for (let r = 0; r < rows.length; r += 1) {
    const value = rows[r]!.cells[colId] ?? null;
    if (value === null || value === "") continue;
    if (typeof value !== "number" || !Number.isFinite(value)) return false;
    hasNumericValue = true;
  }
  return hasNumericValue;
}

function aggregate(rows: DataRow[], agg: Agg): number | null {
  if (agg.op === "count") return rows.length;
  const colId = agg.columnId;
  if (!colId) return null;
  const len = rows.length;
  if (len === 0) return null;

  if (agg.op === "count_values") {
    let count = 0;
    for (let i = 0; i < len; i += 1) {
      const value = rows[i]!.cells[colId];
      if (value !== null && value !== undefined && value !== "") count += 1;
    }
    return count;
  }

  if (agg.op === "sum" || agg.op === "avg" || agg.op === "min" || agg.op === "max") {
    let sum = 0;
    let mean = 0;
    let valid = 0;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < len; i += 1) {
      const raw = rows[i]!.cells[colId];
      let n: number | null = null;
      if (typeof raw === "number") {
        n = Number.isFinite(raw) ? raw : null;
      } else if (typeof raw === "string" && raw.trim() !== "") {
        const parsed = parseLooseNumber(raw);
        if (parsed !== null && Number.isFinite(parsed)) n = parsed;
      }
      if (n === null) continue;
      if (agg.op === "sum") sum += n;
      else if (agg.op === "avg") mean = mean * (valid / (valid + 1)) + n / (valid + 1);
      else if (agg.op === "min") { if (n < min) min = n; }
      else if (n > max) max = n;
      valid += 1;
    }
    if (valid === 0) return null;
    if (agg.op === "sum") return Number.isFinite(sum) ? sum : null;
    if (agg.op === "avg") return Number.isFinite(mean) ? mean : null;
    return agg.op === "min" ? min : max;
  }

  const values: Cell[] = new Array(len);
  for (let i = 0; i < len; i += 1) values[i] = rows[i]!.cells[colId] ?? null;
  const operation = agg.op === "distinct_count" ? "distinct_count"
    : agg.op === "median" ? "median"
    : agg.op === "range" ? "range"
    : "population_stddev";
  return aggregateValues(values, operation).value;
}

export function collectIssues(dataset: Dataset, config: ProcessConfig, result: ProcessResult): { level: "error" | "warning"; message: string }[] {
  const issues: { level: "error" | "warning"; message: string }[] = [];
  if (dataset.meta.size > 20_000_000) {
    issues.push({ level: "warning", message: "This file is large. The browser may slow down while it is open." });
  }
  for (const note of dataset.meta.notes) issues.push({ level: "warning", message: note });
  if (result.included.length === 0) {
    issues.push({ level: "error", message: "Choose at least one column before making a report." });
  }
  for (const column of dataset.columns) {
    if (!column.calculated) continue;
    const message = result.formulaErrors[column.id];
    if (message) issues.push({ level: "error", message: `${column.name}: ${message}` });
  }
  const columnsById = new Map(dataset.columns.map((column) => [column.id, column] as const));
  for (const condition of config.filters.conditions) {
    if (!condition.columnId) continue;
    if (!columnsById.has(condition.columnId)) {
      issues.push({ level: "error", message: "A filter points at a column that is no longer in the file." });
      continue;
    }
    if ((condition.op === "between" || condition.op === "date_between") && condition.value && condition.value2) {
      if (condition.op === "between") {
        const a = parseLooseNumber(condition.value);
        const b = parseLooseNumber(condition.value2);
        if (a !== null && b !== null && a > b) {
          issues.push({ level: "warning", message: "A between filter had its bounds reversed. DocBit reads it as the smaller to the larger value." });
        }
      }
    }
  }
  for (const rule of config.replacements) {
    const validation = validateRule(rule, dataset.columns);
    if (!validation.ok && validation.error) issues.push({ level: "error", message: `Find & replace: ${validation.error}` });
  }
  if (config.sorts.some((rule) => rule.columnId && !columnsById.has(rule.columnId))) {
    issues.push({ level: "warning", message: "A sort rule points at a missing column and was skipped." });
  }
  if (result.sourceRecords > 0 && result.rows.length === 0) {
    issues.push({ level: "warning", message: "No records match the current filter and search." });
  }
  return issues;
}

export function formatMetric(metric: Metric, columns: Column[]): string {
  if (metric.op === "count") return metric.value === null ? "" : String(metric.value);
  const column = columns.find((item) => item.id === metric.columnId);
  if (!column || metric.value === null) return "";
  return formatCell(metric.value, column);
}

// Re-exports keep the established import surface stable for tests and UI.
export { opsFor } from "./filters.ts";
export type { FilterCondition, FilterOp, FilterState, ReplaceRule, SortRule } from "./types.ts";

// Internal helper re-used by previews elsewhere (kept tiny to avoid drift).
export function conditionActive(condition: FilterCondition, columns: Column[]): boolean {
  return activeConditions({ logic: "and", conditions: [condition] }, columns).length > 0;
}
