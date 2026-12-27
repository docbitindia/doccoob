import { cellTypeError, classifyCell, coerceToType, isUrl, parseDate, parseLooseNumber, typeLabel } from "./format.ts";
import type { Cell, Column, ColumnType, DataRow } from "./types.ts";

/* ---------------------------------------------------------------------------
 * Column data-type manager: detection with confidence, identifier protection,
 * conversion preview and a per-cell error report. Conversions never destroy
 * values that cannot be represented in the target type — those cells are left
 * untouched and reported, and the user confirms before anything is applied.
 * ------------------------------------------------------------------------- */

export type TypeDetection = {
  type: ColumnType;
  confidence: number;
  /** Values that do not fit the detected type. */
  invalidCount: number;
  sampleInvalid: Cell[];
  /** Values look like identifiers (uniform leading zeros / fixed width). */
  identifier: boolean;
  empty: boolean;
  mixedKinds: ColumnType[];
};

const IDENTIFIER_PATTERN = /^0\d+$/;

/**
 * Detects a column's type from its non-missing values. Confidence is the
 * share of values that classify as the winning kind; identifiers (values with
 * meaningful leading zeros) are reported so numeric conversion can protect
 * them.
 */
export function detectColumnType(rows: readonly DataRow[], column: Column, dateOrder: "dmy" | "mdy" = "dmy"): TypeDetection {
  const counts = new Map<ColumnType, number>();
  const samplesByKind = new Map<ColumnType, Cell[]>();
  let filled = 0;
  let identifierValues = 0;
  const colId = column.id;
  for (let r = 0; r < rows.length; r += 1) {
    const value = rows[r]!.cells[colId] ?? null;
    if (value === null || value === "" || (typeof value === "string" && value.trim() === "")) continue;
    filled += 1;
    const kind = classifyCell(value, dateOrder);
    if (!kind) continue;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
    let kindSamples = samplesByKind.get(kind);
    if (!kindSamples) {
      kindSamples = [value];
      samplesByKind.set(kind, kindSamples);
    } else if (kindSamples.length < 5) {
      kindSamples.push(value);
    }
    if (typeof value === "string" && IDENTIFIER_PATTERN.test(value.trim())) identifierValues += 1;
  }
  if (filled === 0) {
    return { type: "empty", confidence: 1, invalidCount: 0, sampleInvalid: [], identifier: false, empty: true, mixedKinds: [] };
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const [top, topCount] = ranked[0]!;
  const confidence = topCount / filled;
  const identifier = identifierValues >= Math.max(2, filled * 0.8) && (top === "number" || top === "text");
  let invalidCount = 0;
  const sampleInvalid: Cell[] = [];
  if (ranked.length > 1) {
    for (let i = 1; i < ranked.length; i += 1) {
      const [kind, kindCount] = ranked[i]!;
      invalidCount += kindCount;
      const samples = samplesByKind.get(kind);
      if (samples) {
        for (let s = 0; s < samples.length && sampleInvalid.length < 5; s += 1) {
          sampleInvalid.push(samples[s]!);
        }
      }
    }
  }
  return {
    type: ranked.length > 1 && confidence < 0.9 ? "mixed" : top,
    confidence,
    invalidCount,
    sampleInvalid,
    identifier,
    empty: false,
    mixedKinds: ranked.length > 1 ? ranked.map(([kind]) => kind) : [],
  };
}

export type ConversionOptions = {
  dateOrder: "dmy" | "mdy";
  /** How percent text ("15%") is interpreted: 15 (suffix display) or 0.15 (ratio). */
  percentMode: "suffix" | "ratio";
};

export const DEFAULT_CONVERSION_OPTIONS: ConversionOptions = { dateOrder: "dmy", percentMode: "suffix" };

export type ConversionCellError = { rowId: string; value: string; reason: string };

export type ConversionResult = {
  /** per-row converted values (only changed cells are present) */
  edits: Map<string, Cell>;
  errors: ConversionCellError[];
  changedCount: number;
  unchangedCount: number;
};

/** Safe conversion of one value; failures return null so the original is preserved. */
export function convertCell(value: Cell, target: ColumnType, options: ConversionOptions): { value: Cell; error: string | null } {
  if (value === null || value === "" || (typeof value === "string" && value.trim() === "")) return { value: null, error: null };
  if (target === "text") return { value: typeof value === "string" ? value : String(value), error: null };
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (IDENTIFIER_PATTERN.test(trimmed)) {
      return { value, error: "Value has a leading zero and would lose it as a number; left unchanged." };
    }
  }
  if (target === "number") {
    if (typeof value === "number") return { value: Number.isFinite(value) ? value : null, error: null };
    const text = String(value).trim();
    const n = parseLooseNumber(text);
    if (n === null) return { value, error: "Not a valid number." };
    if (options.percentMode === "ratio" && text.includes("%")) return { value: n / 100, error: null };
    return { value: n, error: null };
  }
  if (target === "date") {
    if (typeof value !== "string") return { value: String(value), error: "Not a date value; left unchanged." };
    const iso = parseDate(value.trim(), options.dateOrder);
    if (!iso) return { value, error: "Not a recognizable date." };
    return { value: iso, error: null };
  }
  if (target === "boolean") {
    const raw = typeof value === "boolean" ? value : String(value).trim();
    const parsed = typeof raw === "boolean" ? raw : /^[01]$/.test(String(raw)) ? String(raw) === "1" : undefined;
    if (parsed === undefined) {
      const text = String(value).trim().toLowerCase();
      if (text === "true" || text === "yes" || text === "y") return { value: true, error: null };
      if (text === "false" || text === "no" || text === "n") return { value: false, error: null };
      return { value, error: "Use Yes/No or True/False." };
    }
    return { value: parsed, error: null };
  }
  if (target === "url") {
    const text = String(value).trim();
    return isUrl(text) ? { value: text, error: null } : { value, error: "Not a valid web address." };
  }
  if (target === "mixed") return { value, error: null };
  return { value, error: null };
}

/** Full conversion preview for one column; nothing is applied. */
export function previewConversion(rows: readonly DataRow[], column: Column, target: ColumnType, options: ConversionOptions = DEFAULT_CONVERSION_OPTIONS): ConversionResult {
  const edits = new Map<string, Cell>();
  const errors: ConversionCellError[] = [];
  let changedCount = 0;
  let unchangedCount = 0;
  for (const row of rows) {
    const original = row.cells[column.id] ?? null;
    if (target === column.type) {
      unchangedCount += 1;
      continue;
    }
    const outcome = convertCell(original, target, options);
    if (outcome.error) {
      errors.push({ rowId: row.id, value: String(original), reason: outcome.error });
      unchangedCount += 1;
      continue;
    }
    if (!valuesEqual(original, outcome.value)) {
      edits.set(row.id, outcome.value);
      changedCount += 1;
    } else {
      unchangedCount += 1;
    }
  }
  return { edits, errors, changedCount, unchangedCount };
}

function valuesEqual(a: Cell, b: Cell): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (typeof a === "number" && typeof b === "number") return Object.is(a, b);
  if (typeof a === "string" && typeof b === "string") {
    // A string value converted to its identical text form is not a change.
    return a === b;
  }
  return false;
}

/** Human description for a type change, including identifier protection. */
export function conversionWarning(column: Column, target: ColumnType, detection: TypeDetection): string | null {
  if (detection.identifier && (target === "number")) {
    return "Most values in this column look like identifiers with leading zeros. Converting to Number would remove them — Identifier-style values are safer as Text.";
  }
  if (column.type === "number" && target === "text") return null;
  if (target === "number" && detection.invalidCount > 0) {
    return `${detection.invalidCount} value(s) will stay unchanged because they are not valid numbers.`;
  }
  if (target === "date" && detection.invalidCount > 0) {
    return `${detection.invalidCount} value(s) will stay unchanged because they are not recognizable dates.`;
  }
  return null;
}

export const CONVERTIBLE_TYPES: ColumnType[] = ["text", "number", "date", "boolean", "url"];

export function targetTypeLabel(type: ColumnType): string {
  return typeLabel(type);
}

/** Validation message for a single cell against a type (re-exported for the type panel). */
export function describeCellTypeError(cell: Cell, type: ColumnType, dateOrder: "dmy" | "mdy" = "dmy"): string | null {
  return cellTypeError(cell, type, dateOrder);
}

/** Coercion used when a type conversion is applied (must match previewConversion). */
export function applyConversionEdits(rows: readonly DataRow[], columnId: string, edits: ReadonlyMap<string, Cell>): DataRow[] {
  return rows.map((row) => {
    if (!edits.has(row.id)) return row;
    const cells = { ...row.cells, [columnId]: edits.get(row.id) ?? null };
    return { ...row, cells };
  });
}

export function coerceCell(cell: Cell, type: ColumnType, dateOrder: "dmy" | "mdy" = "dmy"): Cell {
  return coerceToType(cell, type, dateOrder);
}
