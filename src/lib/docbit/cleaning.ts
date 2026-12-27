import { parseDate, parseLooseNumber } from "./format.ts";
import { isMissingCell } from "./missing.ts";
import type {
  Cell,
  Column,
  DataRow,
  DuplicateKeep,
  MissingFillRule,
  MissingStrategy,
  PreparationConfig,
  PreparationStats,
  SimilarTolerance,
} from "./types.ts";

/* ---------------------------------------------------------------------------
 * Preparation engine — the "Clean" stage of the pipeline.
 *
 * Every operation here is deterministic, config-driven and non-destructive:
 * the caller passes the source rows and receives new row objects. The change
 * log returned alongside the result is produced by the same code that applies
 * the transformation, so previews and application can never diverge.
 * ------------------------------------------------------------------------- */

export type PreparationChange = { rowId: string; columnId: string; before: Cell; after: Cell };

export type PreparationResult = {
  rows: DataRow[];
  stats: PreparationStats;
  /** First changes observed while applying (capped) — used for previews. */
  changes: PreparationChange[];
  /** Row ids proposed for removal (missing-value row removal or duplicates). */
  removedRowIds: string[];
};

const CHANGE_LOG_CAP = 400;
/** Similar matching is O(u²) over unique composite keys; above this it is refused. */
export const SIMILAR_UNIQUE_LIMIT = 1_500;

export function defaultPreparation(): PreparationConfig {
  return {
    version: 2,
    text: { trim: false, collapseSpaces: false, caseMode: "none", columnIds: [] },
    dates: { normalize: false, order: "dmy", columnIds: [] },
    phones: { enabled: false, style: "compact", columnIds: [] },
    missing: { detection: { useStandardMarkers: true, customMarkers: [] }, fills: {} },
    duplicates: { mode: "off", columnIds: [], keep: "first", tolerance: "medium" },
  };
}

type LegacyCleaningConfig = {
  trimText?: boolean;
  collapseWhitespace?: boolean;
  normalizeDates?: boolean;
  removeDuplicates?: boolean;
  missingFill?: Record<string, Cell>;
};

/** Migrates a pre-1.26 cleaning configuration (or an old persisted workspace) to the current shape. */
export function normalizePreparation(input: unknown): PreparationConfig {
  const config = defaultPreparation();
  if (!input || typeof input !== "object") return config;
  const legacy = input as PreparationConfig & LegacyCleaningConfig & { missing?: unknown; duplicates?: unknown; text?: unknown; dates?: unknown; phones?: unknown };
  // New shape wins; legacy flat fields migrate into it.
  if (legacy.text && typeof legacy.text === "object") {
    config.text = {
      trim: Boolean((legacy.text as PreparationConfig["text"]).trim),
      collapseSpaces: Boolean((legacy.text as PreparationConfig["text"]).collapseSpaces),
      caseMode: (legacy.text as PreparationConfig["text"]).caseMode ?? "none",
      columnIds: Array.isArray(legacy.text.columnIds) ? [...legacy.text.columnIds] : [],
    };
  } else {
    config.text.trim = Boolean(legacy.trimText);
    config.text.collapseSpaces = Boolean(legacy.collapseWhitespace);
  }
  if (legacy.dates && typeof legacy.dates === "object") {
    config.dates = {
      normalize: Boolean((legacy.dates as PreparationConfig["dates"]).normalize),
      order: (legacy.dates as PreparationConfig["dates"]).order === "mdy" ? "mdy" : "dmy",
      columnIds: Array.isArray(legacy.dates.columnIds) ? [...legacy.dates.columnIds] : [],
    };
  } else {
    config.dates.normalize = Boolean(legacy.normalizeDates);
  }
  if (legacy.phones && typeof legacy.phones === "object") {
    config.phones = {
      enabled: Boolean((legacy.phones as PreparationConfig["phones"]).enabled),
      style: (legacy.phones as PreparationConfig["phones"]).style === "spaced" ? "spaced" : "compact",
      columnIds: Array.isArray(legacy.phones.columnIds) ? [...legacy.phones.columnIds] : [],
    };
  }
  if (legacy.missing && typeof legacy.missing === "object") {
    const detection = (legacy.missing as PreparationConfig["missing"]).detection;
    if (detection && typeof detection === "object") {
      config.missing.detection = {
        useStandardMarkers: detection.useStandardMarkers !== false,
        customMarkers: Array.isArray(detection.customMarkers) ? detection.customMarkers.filter((m) => typeof m === "string") : [],
      };
    }
    const fills = (legacy.missing as PreparationConfig["missing"]).fills;
    if (fills && typeof fills === "object") {
      for (const [columnId, rule] of Object.entries(fills)) {
        if (rule && typeof rule === "object" && typeof (rule as MissingFillRule).strategy === "string") {
          config.missing.fills[columnId] = { strategy: (rule as MissingFillRule).strategy, value: (rule as MissingFillRule).value };
        }
      }
    }
  } else if (legacy.missingFill && typeof legacy.missingFill === "object") {
    for (const [columnId, value] of Object.entries(legacy.missingFill)) {
      if (value !== null && value !== "") config.missing.fills[columnId] = { strategy: "custom", value };
    }
  }
  if (legacy.duplicates && typeof legacy.duplicates === "object") {
    const dup = legacy.duplicates as PreparationConfig["duplicates"];
    config.duplicates = {
      mode: dup.mode === "exact" || dup.mode === "columns" || dup.mode === "similar" ? dup.mode : "off",
      columnIds: Array.isArray(dup.columnIds) ? [...dup.columnIds] : [],
      keep: isDuplicateKeep(dup.keep) ? dup.keep : "first",
      tolerance: isTolerance(dup.tolerance) ? dup.tolerance : "medium",
    };
  } else if (legacy.removeDuplicates) {
    config.duplicates.mode = "exact";
  }
  return config;
}

function isDuplicateKeep(value: unknown): value is DuplicateKeep {
  return value === "first" || value === "last" || value === "fewest_missing" || value === "most_complete";
}

function isTolerance(value: unknown): value is SimilarTolerance {
  return value === "low" || value === "medium" || value === "high";
}

const SIMILARITY_THRESHOLDS: Record<SimilarTolerance, number> = { low: 0.92, medium: 0.85, high: 0.75 };

/** Columns a text operation may target (source columns holding text-ish values). */
export function textOperationColumns(columns: readonly Column[], config: PreparationConfig): Column[] {
  const scoped = config.text.columnIds.length
    ? columns.filter((column) => config.text.columnIds.includes(column.id))
    : columns.filter((column) => !column.calculated && (column.type === "text" || column.type === "mixed" || column.type === "url" || column.type === "boolean"));
  return scoped.filter((column) => !column.calculated);
}

export function dateOperationColumns(columns: readonly Column[], config: PreparationConfig): Column[] {
  const scoped = config.dates.columnIds.length
    ? columns.filter((column) => config.dates.columnIds.includes(column.id))
    : columns.filter((column) => !column.calculated && column.type === "date");
  return scoped.filter((column) => !column.calculated);
}

export function phoneOperationColumns(columns: readonly Column[], config: PreparationConfig): Column[] {
  const scoped = config.phones.columnIds.length
    ? columns.filter((column) => config.phones.columnIds.includes(column.id))
    : columns.filter((column) => {
      const name = column.name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ");
      return /\b(phone|telephone|tel|mobile|cellphone|cell|whatsapp|fax)\b/i.test(name) && !/\b(id|code|reference|ref)\b/i.test(name);
    });
  return scoped.filter((column) => !column.calculated && ["text", "mixed", "number"].includes(column.type));
}

/* ------------------------------ text cleaning ------------------------------ */

export function titleCase(value: string): string {
  return value.toLowerCase().replace(/(^|[\s\-–—(/&.,;:"'])\S/g, (match) => match.toUpperCase());
}

export function cleanTextValue(value: string, config: PreparationConfig["text"]): { value: string; trimmed: boolean; caseChanged: boolean } {
  let result = value;
  let trimmed = false;
  let caseChanged = false;
  if (config.trim && result !== result.trim()) {
    result = result.trim();
    trimmed = true;
  }
  if (config.collapseSpaces) {
    const collapsed = result.replace(/\s+/g, " ");
    if (collapsed !== result) {
      result = collapsed;
      trimmed = true;
    }
  }
  if (config.caseMode === "upper" && result !== result.toUpperCase()) {
    result = result.toUpperCase();
    caseChanged = true;
  } else if (config.caseMode === "lower" && result !== result.toLowerCase()) {
    result = result.toLowerCase();
    caseChanged = true;
  } else if (config.caseMode === "title") {
    const titled = titleCase(result);
    if (titled !== result) {
      result = titled;
      caseChanged = true;
    }
  }
  return { value: result, trimmed, caseChanged };
}

/* ------------------------------ date cleaning ------------------------------ */

export function normalizeDateValue(value: string, order: "dmy" | "mdy"): string | null {
  return parseDate(value, order);
}

/* ----------------------------- phone cleaning ------------------------------ */

const PHONE_ALLOWED = /^[+(\d][\d \t().\-]*$/;

function parsePhoneValue(value: string): { digits: string; extension: string; main: string } | null {
  const s = value.trim();
  const extensionMatch = s.match(/\s*(?:ext(?:ension)?\.?|x|#)\s*(\d{1,6})$/i);
  const main = (extensionMatch ? s.slice(0, extensionMatch.index) : s).trim();
  if (!PHONE_ALLOWED.test(main) || /\(\s*\)|\([^)]*\(/.test(main)) return null;
  let depth = 0;
  for (const character of main) {
    if (character === "(") depth += 1;
    if (character === ")") depth -= 1;
    if (depth < 0 || depth > 1) return null;
  }
  if (depth !== 0) return null;
  if (/^\d{1,4}[-./]\d{1,2}[-./]\d{2,4}$/.test(main)) return null;
  const digits = main.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15 || /^0+$/.test(digits)) return null;
  return { digits: main.startsWith("+") ? `+${digits}` : digits, extension: extensionMatch?.[1] ?? "", main };
}

/** Returns the raw digits (plus a leading "+") when the value is a recognizable phone number, else null. */
export function phoneDigits(value: string): string | null {
  return parsePhoneValue(value)?.digits ?? null;
}

/** Deterministic regrouping of the same digits; never adds or removes a country code. */
export function formatPhoneDigits(raw: string, style: "compact" | "spaced"): string {
  const plus = raw.startsWith("+");
  const digits = plus ? raw.slice(1) : raw;
  if (style === "compact") return plus ? `+${digits}` : digits;
  if (!plus && digits.length === 10) return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  return plus ? `+${digits}` : digits;
}

/** Preserve extensions and existing international group boundaries without guessing a country code. */
export function standardizePhoneValue(value: string, style: "compact" | "spaced"): string | null {
  const parsed = parsePhoneValue(value);
  if (!parsed) return null;
  // Parenthesized trunk prefixes can be optional when dialing internationally.
  if (parsed.digits.startsWith("+") && /\(\s*0\s*\)/.test(parsed.main)) return null;
  let formatted = formatPhoneDigits(parsed.digits, style);
  if (style === "spaced" && (parsed.digits.startsWith("+") || parsed.digits.length !== 10)) {
    const groups = parsed.main.match(/\d+/g) ?? [];
    formatted = `${parsed.digits.startsWith("+") ? "+" : ""}${groups.join(" ")}`;
  }
  return parsed.extension ? `${formatted} ext. ${parsed.extension}` : formatted;
}

/* --------------------------- missing-value filling -------------------------- */

export type MissingFillPlan = {
  fills: Map<string, Cell>;
  removeRowIds: Set<string>;
  warnings: string[];
};

/**
 * Computes replacement values for missing cells from the rows as they are at
 * plan time. Mean/median require a numeric column with at least one valid
 * number; mode breaks ties deterministically (smallest value wins, using
 * type-aware ordering); forward/backward fill follow the current record order.
 */
export function planMissingFills(rows: readonly DataRow[], columns: readonly Column[], config: PreparationConfig): MissingFillPlan {
  const detection = config.missing.detection;
  const plan: MissingFillPlan = { fills: new Map(), removeRowIds: new Set(), warnings: [] };
  for (const column of columns) {
    const rule = config.missing.fills[column.id];
    if (!rule || rule.strategy === "leave" || column.calculated) continue;
    if (rule.strategy === "remove_rows") {
      for (const row of rows) {
        if (isMissingCell(row.cells[column.id] ?? null, detection)) plan.removeRowIds.add(row.id);
      }
      continue;
    }
    if (rule.strategy === "custom") {
      const value = rule.value ?? null;
      if (value === null || value === "") {
        plan.warnings.push(`${column.name}: the custom replacement is empty, so nothing was filled.`);
        continue;
      }
      for (const row of rows) {
        const cell = row.cells[column.id] ?? null;
        if (isMissingCell(cell, detection)) plan.fills.set(fillKey(row.id, column.id), value);
      }
      continue;
    }
    const numbers = collectNumbers(rows, column.id);
    if (rule.strategy === "zero") {
      if (!isNumericColumn(column)) {
        plan.warnings.push(`${column.name}: zero fill applies only to numeric columns.`);
        continue;
      }
      for (const row of rows) {
        if (isMissingCell(row.cells[column.id] ?? null, detection)) plan.fills.set(fillKey(row.id, column.id), 0);
      }
      continue;
    }
    if (rule.strategy === "mean" || rule.strategy === "median") {
      if (!isNumericColumn(column) || numbers.length === 0) {
        plan.warnings.push(`${column.name}: ${rule.strategy} fill needs a numeric column with valid numbers; the column was left unchanged.`);
        continue;
      }
      const replacement = rule.strategy === "mean" ? mean(numbers) : median(sortedNumbers(numbers));
      for (const row of rows) {
        if (isMissingCell(row.cells[column.id] ?? null, detection)) plan.fills.set(fillKey(row.id, column.id), replacement);
      }
      continue;
    }
    if (rule.strategy === "mode") {
      const mode = modeValue(rows, column, detection);
      if (mode === null) {
        plan.warnings.push(`${column.name}: no non-missing value was available to use as the mode.`);
        continue;
      }
      for (const row of rows) {
        if (isMissingCell(row.cells[column.id] ?? null, detection)) plan.fills.set(fillKey(row.id, column.id), mode);
      }
      continue;
    }
    // Forward / backward fill follow the current record order: values carry
    // across consecutive missing cells until a real value is met.
    const ordered = rule.strategy === "forward_fill" ? rows : [...rows].reverse();
    let carried: Cell | null = null;
    for (const row of ordered) {
      const cell = row.cells[column.id] ?? null;
      if (isMissingCell(cell, detection)) {
        if (carried !== null) plan.fills.set(fillKey(row.id, column.id), carried);
      } else {
        carried = cell;
      }
    }
    if (rule.strategy === "forward_fill" && plan.warnings.length < 10) {
      // Leading missing values have nothing before them; note it once per column.
      const first = rows[0];
      if (first && isMissingCell(first.cells[column.id] ?? null, detection)) {
        plan.warnings.push(`${column.name}: leading missing values stay empty under forward fill.`);
      }
    }
    if (rule.strategy === "backward_fill" && plan.warnings.length < 10) {
      const last = rows[rows.length - 1];
      if (last && isMissingCell(last.cells[column.id] ?? null, detection)) {
        plan.warnings.push(`${column.name}: trailing missing values stay empty under backward fill.`);
      }
    }
  }
  return plan;
}

function fillKey(rowId: string, columnId: string): string {
  return `${rowId}\u0000${columnId}`;
}

function isNumericColumn(column: Column): boolean {
  return column.type === "number";
}

function collectNumbers(rows: readonly DataRow[], columnId: string): number[] {
  const numbers: number[] = [];
  for (const row of rows) {
    const value = row.cells[columnId] ?? null;
    if (typeof value === "number" && Number.isFinite(value)) numbers.push(value);
    else if (typeof value === "string" && value.trim() !== "") {
      const parsed = parseLooseNumber(value);
      if (parsed !== null) numbers.push(parsed);
    }
  }
  return numbers;
}

function sortedNumbers(numbers: number[]): number[] {
  return [...numbers].sort((a, b) => a - b);
}

function mean(numbers: number[]): number {
  // Incremental mean avoids an overflowing intermediate sum.
  return numbers.reduce((current, value, index) => current * (index / (index + 1)) + value / (index + 1), 0);
}

function median(sorted: number[]): number {
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : sorted[middle - 1]! / 2 + sorted[middle]! / 2;
}

/** Most frequent non-missing value. Ties resolve to the smallest value (numbers numeric, text locale-aware). */
export function modeValue(rows: readonly DataRow[], column: Column, detection?: PreparationConfig["missing"]["detection"]): Cell | null {
  const counts = new Map<string, { value: Cell; count: number }>();
  for (const row of rows) {
    const value = row.cells[column.id] ?? null;
    if (isMissingCell(value, detection)) continue;
    const key = typeof value === "number" ? `n:${value}` : typeof value === "boolean" ? `b:${value}` : `s:${value}`;
    const entry = counts.get(key);
    if (entry) entry.count += 1;
    else counts.set(key, { value, count: 1 });
  }
  let best: { value: Cell; count: number } | null = null;
  for (const entry of counts.values()) {
    if (!best || entry.count > best.count || (entry.count === best.count && compareCellsForTie(entry.value, best.value) < 0)) best = entry;
  }
  return best?.value ?? null;
}

function compareCellsForTie(a: Cell, b: Cell): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "number") return -1;
  if (typeof b === "number") return 1;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  if (typeof a === "boolean") return -1;
  if (typeof b === "boolean") return 1;
  return String(a).localeCompare(String(b));
}

export const MODE_TIE_RULE = "When several values tie for most frequent, DocBit uses the smallest one.";

/* ------------------------------ duplicates --------------------------------- */

/**
 * Normalized, type-aware key of a cell for duplicate matching: numbers compare
 * by value, booleans by value, text by trimmed Unicode NFC form. Identifiers
 * keep their exact text (no numeric coercion, leading zeros preserved).
 */
export function duplicateKeyCell(value: Cell): string {
  if (value === null || value === undefined) return "\u0001";
  if (typeof value === "number") return `n:${Object.is(value, -0) ? 0 : value}`;
  if (typeof value === "boolean") return `b:${value}`;
  return `s:${value.trim().normalize("NFC")}`;
}

/** Bigram dice coefficient on normalized text; 1 when identical, 0 when unrelated. */
export function textSimilarity(a: string, b: string): number {
  const normalize = (value: string) => value.toLowerCase().normalize("NFC").replace(/\s+/g, " ").replace(/[^\p{L}\p{N} ]/gu, "").trim();
  const left = normalize(a);
  const right = normalize(b);
  if (!left && !right) return 1;
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.length < 2 || right.length < 2) return left === right ? 1 : 0;
  const bigrams = (value: string) => {
    const map = new Map<string, number>();
    for (let i = 0; i < value.length - 1; i += 1) {
      const gram = value.slice(i, i + 2);
      map.set(gram, (map.get(gram) ?? 0) + 1);
    }
    return map;
  };
  const leftGrams = bigrams(left);
  const rightGrams = bigrams(right);
  let overlap = 0;
  for (const [gram, count] of leftGrams) {
    const other = rightGrams.get(gram);
    if (other) overlap += Math.min(count, other);
  }
  return (2 * overlap) / (left.length - 1 + right.length - 1);
}

export function duplicateColumns(columns: readonly Column[], config: PreparationConfig): Column[] {
  if (config.duplicates.mode === "exact") return columns.filter((column) => !column.calculated);
  const selected = config.duplicates.columnIds.filter((id) => columns.some((column) => column.id === id && !column.calculated));
  return columns.filter((column) => selected.includes(column.id));
}

type DuplicateGroup = { representative: DataRow; rows: DataRow[] };

function buildDuplicateCompositeKey(cells: Record<string, Cell>, columns: readonly Column[]): string {
  let key = "";
  for (let c = 0; c < columns.length; c += 1) {
    const part = duplicateKeyCell(cells[columns[c]!.id] ?? null);
    key += `${part.length}:${part}`;
  }
  return key;
}

/**
 * Groups duplicate rows. Exact/columns modes use hash keys (O(n)). Similar
 * mode compares unique composite keys pairwise with a bounded budget; rows
 * join the first group where every compared column is similar (text columns
 * via bigram similarity, other types exactly).
 */
export function findDuplicateGroups(rows: readonly DataRow[], columns: readonly Column[], config: PreparationConfig): { groups: DuplicateGroup[]; truncated: boolean } {
  const matchColumns = duplicateColumns(columns, config);
  if (!matchColumns.length || config.duplicates.mode === "off") return { groups: [], truncated: false };
  if (config.duplicates.mode === "similar") return findSimilarGroups(rows, matchColumns, config);
  const groups = new Map<string, DataRow[]>();
  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r]!;
    const key = buildDuplicateCompositeKey(row.cells, matchColumns);
    const bucket = groups.get(key);
    if (bucket) bucket.push(row);
    else groups.set(key, [row]);
  }
  const out: DuplicateGroup[] = [];
  for (const bucket of groups.values()) {
    if (bucket.length > 1) out.push({ representative: bucket[0]!, rows: bucket });
  }
  return { groups: out, truncated: false };
}

function findSimilarGroups(rows: readonly DataRow[], matchColumns: readonly Column[], config: PreparationConfig): { groups: DuplicateGroup[]; truncated: boolean } {
  const detection = config.missing.detection;
  const threshold = SIMILARITY_THRESHOLDS[config.duplicates.tolerance];
  const colCount = matchColumns.length;
  const keys = new Map<string, { row: DataRow; values: Cell[]; composite: string }>();
  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r]!;
    const values: Cell[] = new Array(colCount);
    let composite = "";
    for (let c = 0; c < colCount; c += 1) {
      const value = row.cells[matchColumns[c]!.id] ?? null;
      values[c] = value;
      const part = isMissingCell(value, detection) ? "\u0001" : duplicateKeyCell(value);
      composite += `${part.length}:${part}`;
    }
    if (!keys.has(composite)) keys.set(composite, { row, values, composite });
  }
  const unique = [...keys.values()];
  if (unique.length > SIMILAR_UNIQUE_LIMIT) return { groups: [], truncated: true };
  const textFlags = matchColumns.map((column) => column.type !== "number" && column.type !== "boolean" && column.type !== "date");
  const parent = new Map<number, number>();
  const find = (index: number): number => {
    let root = index;
    while (parent.get(root) !== root) root = parent.get(root)!;
    while (parent.get(index) !== index) {
      const next = parent.get(index)!;
      parent.set(index, root);
      index = next;
    }
    return root;
  };
  let compared = 0;
  const BUDGET = 2_000_000;
  for (let i = 0; i < unique.length; i += 1) {
    parent.set(i, i);
    for (let j = 0; j < i; j += 1) {
      compared += 1;
      if (compared > BUDGET) return { groups: [], truncated: true };
      let similar = true;
      for (let c = 0; c < colCount; c += 1) {
        const a = unique[i]!.values[c]!;
        const b = unique[j]!.values[c]!;
        const missing = isMissingCell(a, detection) || isMissingCell(b, detection);
        if (missing) {
          similar = isMissingCell(a, detection) && isMissingCell(b, detection);
        } else if (textFlags[c]) {
          similar = String(a).trim() === String(b).trim() || textSimilarity(String(a), String(b)) >= threshold;
        } else {
          similar = duplicateKeyCell(a) === duplicateKeyCell(b);
        }
        if (!similar) break;
      }
      if (similar) {
        const ra = find(i);
        const rb = find(j);
        if (ra !== rb) parent.set(rb, ra);
      }
    }
  }
  const clusters = new Map<number, DataRow[]>();
  const keyIndex = new Map<string, number>();
  for (let i = 0; i < unique.length; i += 1) keyIndex.set(unique[i]!.composite, i);
  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r]!;
    let composite = "";
    for (let c = 0; c < colCount; c += 1) {
      const value = row.cells[matchColumns[c]!.id] ?? null;
      const part = isMissingCell(value, detection) ? "\u0001" : duplicateKeyCell(value);
      composite += `${part.length}:${part}`;
    }
    const index = keyIndex.get(composite);
    if (index === undefined) continue;
    const root = find(index);
    const bucket = clusters.get(root);
    if (bucket) bucket.push(row);
    else clusters.set(root, [row]);
  }
  const out: DuplicateGroup[] = [];
  for (const bucket of clusters.values()) {
    if (bucket.length > 1) out.push({ representative: bucket[0]!, rows: bucket });
  }
  return { groups: out, truncated: false };
}

/**
 * Picks the rows a keep policy retains from each duplicate group. "first" and
 * "last" follow the current record order; completeness policies count
 * non-missing cells across all columns. Ties stay with the earlier record so
 * the outcome is stable and deterministic.
 */
export function selectKeptRows(group: DuplicateGroup, keep: DuplicateKeep, columns: readonly Column[], detection: PreparationConfig["missing"]["detection"]): DataRow {
  if (keep === "last") return group.rows[group.rows.length - 1]!;
  if (keep === "fewest_missing" || keep === "most_complete") {
    let best = group.rows[0]!;
    let bestScore = completenessScore(best, columns, detection, keep);
    for (const row of group.rows.slice(1)) {
      const score = completenessScore(row, columns, detection, keep);
      if (score > bestScore) {
        best = row;
        bestScore = score;
      }
    }
    return best;
  }
  return group.rows[0]!;
}

function completenessScore(row: DataRow, columns: readonly Column[], detection: PreparationConfig["missing"]["detection"], keep: DuplicateKeep): number {
  let score = 0;
  for (const column of columns) {
    const value = row.cells[column.id] ?? null;
    const missing = isMissingCell(value, detection);
    if (keep === "fewest_missing") score += missing ? 1 : 0;
    else score += missing || value === "" ? 0 : 1;
  }
  return keep === "fewest_missing" ? -score : score;
}

/* ------------------------------- orchestration ------------------------------ */

/**
 * Applies the full preparation configuration. The stats, change log and
 * removal list come from the same pass that produces the rows, so the Clean
 * panel preview and the processed dataset always agree.
 */
export function applyPreparation(rows: readonly DataRow[], columns: readonly Column[], config: PreparationConfig): PreparationResult {
  const stats: PreparationStats = {
    trimmedValues: 0, caseChanges: 0, normalizedDates: 0, standardizedPhones: 0,
    filledMissing: 0, rowsRemovedForMissing: 0, duplicatesRemoved: 0, recordsAffected: 0,
  };
  const changes: PreparationChange[] = [];
  const removedRowIds: string[] = [];
  const affected = new Set<string>();
  const detection = config.missing.detection;
  const record = (rowId: string, columnId: string, before: Cell, after: Cell) => {
    affected.add(rowId);
    if (changes.length < CHANGE_LOG_CAP) changes.push({ rowId, columnId, before, after });
  };

  const textColIds = textOperationColumns(columns, config).map((column) => column.id);
  const dateColIds = config.dates.normalize ? dateOperationColumns(columns, config).map((column) => column.id) : [];
  const phoneColIds = config.phones.enabled ? phoneOperationColumns(columns, config).map((column) => column.id) : [];

  let working: DataRow[] = rows as DataRow[];
  if (textColIds.length || dateColIds.length || phoneColIds.length) {
    const textSet = new Set(textColIds);
    const dateSet = new Set(dateColIds);
    const phoneSet = new Set(phoneColIds);
    const activeIds = [...new Set([...textColIds, ...dateColIds, ...phoneColIds])];

    working = new Array(rows.length);
    for (let r = 0; r < rows.length; r += 1) {
      const row = rows[r]!;
      let cells: Record<string, Cell> | null = null;
      for (let i = 0; i < activeIds.length; i += 1) {
        const columnId = activeIds[i]!;
        const value = row.cells[columnId];
        if (value === null || value === undefined) continue;
        if (phoneSet.has(columnId) && typeof value === "number" && Number.isSafeInteger(value) && value >= 0) {
          const formatted = standardizePhoneValue(String(value), config.phones.style);
          if (formatted) {
            if (!cells) cells = { ...row.cells };
            cells[columnId] = formatted;
            record(row.id, columnId, value, formatted);
            stats.standardizedPhones += 1;
          }
          continue;
        }
        if (typeof value !== "string") continue;
        let currentStr = value;
        if (textSet.has(columnId)) {
          const cleaned = cleanTextValue(value, config.text);
          if (cleaned.value !== value) {
            if (!cells) cells = { ...row.cells };
            const nextVal = cleaned.value === "" ? null : cleaned.value;
            cells[columnId] = nextVal;
            if (cleaned.trimmed) stats.trimmedValues += 1;
            if (cleaned.caseChanged) stats.caseChanges += 1;
            record(row.id, columnId, value, nextVal);
            if (nextVal === null) continue;
            currentStr = nextVal;
          }
        }
        if (dateSet.has(columnId) && currentStr.trim() !== "") {
          const iso = normalizeDateValue(currentStr, config.dates.order);
          if (iso && iso !== currentStr) {
            if (!cells) cells = { ...row.cells };
            record(row.id, columnId, currentStr, iso);
            cells[columnId] = iso;
            stats.normalizedDates += 1;
            currentStr = iso;
          }
        }
        if (phoneSet.has(columnId)) {
          const formatted = standardizePhoneValue(currentStr, config.phones.style);
          if (formatted && formatted !== currentStr) {
            if (!cells) cells = { ...row.cells };
            record(row.id, columnId, currentStr, formatted);
            cells[columnId] = formatted;
            stats.standardizedPhones += 1;
          }
        }
      }
      working[r] = cells ? { ...row, cells } : row;
    }
  }

  if (Object.keys(config.missing.fills).length) {
    const plan = planMissingFills(working, columns, config);
    if (plan.fills.size) {
      working = working.map((row) => {
        let changed = false;
        const cells = { ...row.cells };
        for (const column of columns) {
          const fill = plan.fills.get(fillKey(row.id, column.id));
          if (fill === undefined) continue;
          const before = row.cells[column.id] ?? null;
          cells[column.id] = fill;
          changed = true;
          stats.filledMissing += 1;
          record(row.id, column.id, before, fill);
        }
        return changed ? { ...row, cells } : row;
      });
    }
    if (plan.removeRowIds.size) {
      const removeSet = plan.removeRowIds;
      const before = working.length;
      working = working.filter((row) => !removeSet.has(row.id));
      stats.rowsRemovedForMissing = before - working.length;
      for (const rowId of removeSet) {
        affected.add(rowId);
        removedRowIds.push(rowId);
      }
    }
  }

  if (config.duplicates.mode !== "off") {
    const { groups, truncated } = findDuplicateGroups(working, columns, config);
    if (truncated) {
      // Deterministic fail-safe: skip removal instead of producing a partial result.
      stats.duplicatesRemoved = 0;
    } else {
      const keepByRow = new Map<string, boolean>();
      for (const group of groups) {
        const keptId = selectKeptRows(group, config.duplicates.keep, columns, detection).id;
        for (const row of group.rows) {
          if (row.id === keptId) keepByRow.set(row.id, true);
          else {
            keepByRow.set(row.id, false);
            removedRowIds.push(row.id);
            affected.add(row.id);
            stats.duplicatesRemoved += 1;
          }
        }
      }
      working = working.filter((row) => keepByRow.get(row.id) !== false);
    }
  }

  stats.recordsAffected = affected.size;
  return { rows: working, stats, changes, removedRowIds };
}

/* ------------------------------- strategies --------------------------------- */

export const MISSING_STRATEGY_LABELS: Record<MissingStrategy, string> = {
  custom: "Custom value",
  zero: "Zero (0)",
  mean: "Mean (average)",
  median: "Median",
  mode: "Mode (most frequent)",
  forward_fill: "Forward fill",
  backward_fill: "Backward fill",
  remove_rows: "Remove affected rows",
  leave: "Leave unchanged",
};

export function strategySupported(strategy: MissingStrategy, column: Column): { ok: boolean; reason?: string } {
  switch (strategy) {
    case "zero":
    case "mean":
    case "median":
      return column.type === "number" || column.type === "mixed"
        ? { ok: column.type === "number", reason: column.type === "mixed" ? "Mean, median and zero fills apply only to columns whose detected type is Number." : undefined }
        : { ok: false, reason: "Mean, median and zero fills apply only to numeric columns." };
    case "custom":
      return { ok: true };
    case "mode":
    case "forward_fill":
    case "backward_fill":
    case "remove_rows":
    case "leave":
      return { ok: true };
  }
}

export function strategyNeedsValue(strategy: MissingStrategy): boolean {
  return strategy === "custom";
}
