import {
  classifyCell,
  coerceToType,
  dateToCell,
  defaultFormat,
  inferColumnType,
  looksLikeIdentifier,
  numberHints,
  parseDate,
  parseLooseNumber,
} from "./format.ts";
import type { Cell, Column, ColumnType, DataRow, Dataset, FileFormat, FileMeta, SampleId } from "./types.ts";
import type { DateOrder } from "./format.ts";

export function columnLetter(index: number): string {
  let n = index + 1;
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function normalizeRaw(value: unknown): Cell {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return dateToCell(value);
  }
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  }
  // Preserve meaningful leading/trailing whitespace in imported text. Blank-only
  // cells still normalize to null; trimming is an explicit cleaning operation.
  const s = String(value).replace(/^\uFEFF/, "");
  return s.trim() === "" ? null : s;
}

function headerText(cell: Cell): string {
  if (cell === null) return "";
  return String(cell).replace(/\s+/g, " ").trim().slice(0, 80);
}

function hasFilledCell(row: readonly unknown[] | undefined): boolean {
  if (!row) return false;
  for (let i = 0; i < row.length; i += 1) {
    const cell = row[i];
    if (cell !== null && cell !== undefined && String(cell).trim() !== "") return true;
  }
  return false;
}

/** Rejects ragged delimited matrices after the detected header row. */
export function validateMatrixRowWidths(rows: string[][]): void {
  if (rows.length < 2) return;
  const headerIndex = detectHeaderIndex(rows);
  const expectedWidth = rows[headerIndex]?.length ?? 0;
  for (let i = headerIndex; i < rows.length; i += 1) {
    const row = rows[i];
    if (!hasFilledCell(row)) continue;
    const actual = row?.length ?? 0;
    if (actual !== expectedWidth) {
      throw new Error(`Row ${i + 1} contains ${actual} fields; expected ${expectedWidth}. Check the separators, quoted values, or correct the source file before importing.`);
    }
  }
}

export function detectHeaderIndex(rows: Cell[][]): number {
  const limit = Math.min(rows.length, 25);
  let best = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < limit; i += 1) {
    const row = rows[i] ?? [];
    const filled = row.filter((cell) => cell !== null && String(cell).trim() !== "");
    if (filled.length === 0) continue;
    let text = 0;
    let numeric = 0;
    for (const cell of filled) {
      const kind = classifyCell(cell);
      if (kind === "number" || kind === "date" || kind === "boolean") numeric += 1;
      else text += 1;
    }
    let score = text * 2 - numeric * 2;
    if (filled.length === 1) score -= 4;
    const next = rows[i + 1];
    if (next) {
      const nextFilled = next.filter((cell) => cell !== null && String(cell).trim() !== "").length;
      if (nextFilled >= 2) score += 3;
    }
    score -= i * 0.2;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

function defaultAlign(_type: ColumnType): Column["align"] {
  // New/imported data columns start left-aligned for consistent scanning.
  return "left";
}

function defaultWidth(type: ColumnType, name: string, values: Cell[]): number {
  if (type === "number") return 120;
  if (type === "date") return 140;
  if (type === "boolean") return 110;
  if (type === "url") return 220;
  const limit = Math.min(values.length, 24);
  let maxLen = name.length;
  for (let i = 0; i < limit; i += 1) {
    const value = values[i];
    if (value !== null && value !== undefined) {
      const len = String(value).length;
      if (len > maxLen) maxLen = len;
    }
  }
  return Math.max(128, Math.min(240, maxLen * 8 + 36));
}

export function buildDatasetFromMatrix(
  matrix: unknown[][],
  options: {
    fileName: string;
    format: FileFormat;
    size: number;
    sheetName?: string;
    sheetNames?: string[];
    delimiter?: string;
    sampleId?: SampleId | "";
    headerIndex?: number;
    documentTitle?: string;
    dateOrder?: DateOrder;
  },
): Dataset {
  const notes: string[] = [];
  let lastNonEmpty = matrix.length - 1;
  while (lastNonEmpty >= 0) {
    const rawRow = matrix[lastNonEmpty];
    let hasValue = false;
    if (Array.isArray(rawRow)) {
      for (let c = 0; c < rawRow.length; c += 1) {
        if (normalizeRaw(rawRow[c]) !== null) {
          hasValue = true;
          break;
        }
      }
    }
    if (hasValue) break;
    lastNonEmpty -= 1;
  }
  if (lastNonEmpty < 0) throw new Error("This file has no rows to read.");

  const rowCountTotal = lastNonEmpty + 1;
  const normalized: Cell[][] = new Array(rowCountTotal);
  for (let r = 0; r < rowCountTotal; r += 1) {
    const rawRow = matrix[r];
    if (!Array.isArray(rawRow)) {
      normalized[r] = [];
      continue;
    }
    const len = rawRow.length;
    const out: Cell[] = new Array(len);
    for (let c = 0; c < len; c += 1) out[c] = normalizeRaw(rawRow[c]);
    normalized[r] = out;
  }

  const headerIndex =
    options.headerIndex !== undefined ? Math.min(options.headerIndex, normalized.length - 1) : detectHeaderIndex(normalized);
  let detectedTitle: Cell | undefined;
  for (let r = 0; r < headerIndex; r += 1) {
    const row = normalized[r]!;
    let single: Cell | undefined;
    let count = 0;
    for (let c = 0; c < row.length; c += 1) {
      const cell = row[c];
      if (cell !== null && String(cell).trim() !== "") {
        count += 1;
        if (count === 1) single = cell;
        else break;
      }
    }
    if (count === 1) {
      detectedTitle = single;
      break;
    }
  }
  const documentTitle = options.documentTitle?.trim() || detectedTitle;
  const header = normalized[headerIndex] ?? [];
  // Avoid spreading a large row collection into Math.max: argument limits vary by JS engine.
  let width = Math.max(header.length, 1);
  for (let i = headerIndex + 1; i < normalized.length; i += 1) {
    if (normalized[i]!.length > width) width = normalized[i]!.length;
  }
  const rawHeaders: string[] = new Array(width);
  for (let i = 0; i < width; i += 1) rawHeaders[i] = headerText(header[i] ?? null);

  const seen = new Map<string, number>();
  let generated = 0;
  let renamed = false;
  const names: string[] = new Array(width);
  for (let i = 0; i < width; i += 1) {
    const raw = rawHeaders[i]!;
    const base = raw || `Column ${columnLetter(i)}`;
    if (!raw) generated += 1;
    const key = base.toLowerCase();
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    if (n > 1) renamed = true;
    names[i] = n === 1 ? base : `${base} (${n})`;
  }
  if (generated) notes.push(generated === 1 ? "Generated a name for an empty header." : `Generated names for ${generated} empty headers.`);
  if (renamed) notes.push("Duplicate column names were renamed so each one stays distinct.");
  if (headerIndex > 0) notes.push(`Header found on row ${headerIndex + 1}. Rows above it were treated as document information and left out.`);
  if (documentTitle) notes.push(`Document title detected: “${String(documentTitle).slice(0, 120)}”.`);
  if (options.delimiter === ";") notes.push("Read this file with a semicolon separator.");
  if (options.delimiter === "\t" && options.format === "csv") notes.push("Read this file as tab-separated text.");

  const dataRows: { row: Cell[]; sourceRow: number; separator: boolean }[] = [];
  const recordRowIndices: number[] = [];
  let pendingSeparator: { sourceRow: number } | null = null;
  for (let index = headerIndex + 1; index < normalized.length; index += 1) {
    const row = normalized[index] ?? [];
    if (!hasFilledCell(row)) {
      if (dataRows.length && !pendingSeparator) pendingSeparator = { sourceRow: index + 1 };
      continue;
    }
    if (pendingSeparator && dataRows.length) dataRows.push({ row: [], sourceRow: pendingSeparator.sourceRow, separator: true });
    pendingSeparator = null;
    recordRowIndices.push(dataRows.length);
    dataRows.push({ row, sourceRow: index + 1, separator: false });
  }

  const dateOrder = options.dateOrder ?? "dmy";
  const recordCount = recordRowIndices.length;
  // Reuse a single temporary column buffer instead of allocating `width` giant arrays.
  const colBuffer: Cell[] = new Array(recordCount);
  const identifierColumns = new Set<number>();
  const columns: Column[] = new Array(width);

  for (let index = 0; index < width; index += 1) {
    for (let r = 0; r < recordCount; r += 1) {
      colBuffer[r] = dataRows[recordRowIndices[r]!]!.row[index] ?? null;
    }
    const inferred = inferColumnType(colBuffer, dateOrder);
    // Identifier protection: uniform leading-zero values (00125, 00126, …)
    // stay Text so numeric coercion never destroys the zeros.
    const type = inferred === "number" && looksLikeIdentifier(colBuffer) ? "text" : inferred;
    if (type !== inferred) identifierColumns.add(index);
    const hints = type === "number" || type === "mixed" ? numberHints(colBuffer) : { currency: "", percent: false, decimals: 0 };
    const format = defaultFormat();
    if (type === "number") {
      format.decimals = hints.decimals;
      format.currency = hints.currency;
      format.percent = hints.percent ? "suffix" : "none";
      format.thousands = true;
    }
    const name = names[index]!;
    columns[index] = {
      id: `c${index}`,
      sourceName: rawHeaders[index] || name,
      name,
      type,
      typeLocked: true,
      included: true,
      align: defaultAlign(type),
      width: defaultWidth(type, name, colBuffer),
      emptyDisplay: "",
      format,
    };
  }

  const columnIds = columns.map((col) => col.id);
  const columnTypes = columns.map((col) => col.type);
  const rows: DataRow[] = new Array(dataRows.length);
  for (let index = 0; index < dataRows.length; index += 1) {
    const entry = dataRows[index]!;
    const sourceCells = entry.row;
    const cells: Record<string, Cell> = {};
    for (let c = 0; c < width; c += 1) {
      cells[columnIds[c]!] = coerceToType(sourceCells[c] ?? null, columnTypes[c]!, dateOrder);
    }
    rows[index] = entry.separator
      ? { id: `r${index}`, cells, structural: true, sourceRow: entry.sourceRow, sourceKind: "separator" }
      : { id: `r${index}`, cells, structural: false, sourceRow: entry.sourceRow };
  }

  markStructural(rows, columns);
  let structuralCount = 0;
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i]!.structural) structuralCount += 1;
  }
  if (structuralCount) {
    notes.push(
      `${structuralCount} structural row${structuralCount === 1 ? " was" : "s were"} found. These rows stay separate from data records and are excluded from calculations.`,
    );
  }

  const duplicateInSample = countDuplicates(rows, columns);
  if (duplicateInSample) {
    notes.push(
      `${duplicateInSample} duplicate record${duplicateInSample === 1 ? "" : "s"} in the inspected sample.`,
    );
  }

  if (identifierColumns.size) {
    const shown = [...identifierColumns].slice(0, 3).map((index) => names[index] ?? "").filter(Boolean).join(", ");
    notes.push(
      identifierColumns.size === 1
        ? `“${shown}” keeps its leading zeros as text (identifier-style values).`
        : `${identifierColumns.size} columns keep their leading zeros as text (identifier-style values).`,
    );
  }

  const mixed = columns.filter((column) => column.type === "mixed");
  if (mixed.length) {
    const shown = mixed.slice(0, 3).map((column) => column.name).join(", ");
    notes.push(
      mixed.length > 3 ? `${shown}, and ${mixed.length - 3} more columns mix more than one kind of value.` : `${shown} mix more than one kind of value.`,
    );
  }

  const meta: FileMeta = {
    fileName: options.fileName,
    format: options.format,
    size: options.size,
    importedAt: new Date().toISOString(),
    headerRow: headerIndex + 1,
    ...(documentTitle ? { documentTitle: String(documentTitle) } : {}),
    sheetName: options.sheetName ?? "",
    ...(options.sheetNames ? { sheetNames: options.sheetNames } : {}),
    delimiter: options.delimiter ?? "",
    duplicateInSample,
    structuralCount,
    sampleId: options.sampleId ?? "",
    notes,
  };
  return { columns, rows, meta };
}

function markStructural(rows: DataRow[], columns: Column[]) {
  if (columns.length < 2 || rows.length < 4) return;
  const first = columns[0]?.id;
  if (!first) return;
  const candidates: number[] = [];
  const colCount = columns.length;
  for (let r = 0; r < rows.length; r += 1) {
    const cells = rows[r]!.cells;
    const firstValue = cells[first];
    if (firstValue === null || firstValue === "") continue;
    let otherFilled = false;
    for (let c = 1; c < colCount; c += 1) {
      const value = cells[columns[c]!.id];
      if (value !== null && value !== "") {
        otherFilled = true;
        break;
      }
    }
    if (otherFilled) continue;
    if (typeof firstValue === "number" || typeof firstValue === "boolean") continue;
    if (typeof firstValue === "string" && (parseLooseNumber(firstValue) !== null || parseDate(firstValue))) continue;
    candidates.push(r);
  }
  if (candidates.length === 0 || candidates.length / rows.length > 0.2) return;
  for (let i = 0; i < candidates.length; i += 1) {
    const row = rows[candidates[i]!]!;
    row.structural = true;
    row.sourceKind = "group-heading";
  }
}

function countDuplicates(rows: DataRow[], columns: Column[]): number {
  const seen = new Set<string>();
  let dup = 0;
  let checked = 0;
  const colCount = columns.length;
  const keyValues: Cell[] = new Array(colCount);
  for (let r = 0; r < rows.length && checked < 800; r += 1) {
    const row = rows[r]!;
    if (row.structural) continue;
    checked += 1;
    const cells = row.cells;
    for (let c = 0; c < colCount; c += 1) keyValues[c] = cells[columns[c]!.id] ?? null;
    const key = JSON.stringify(keyValues);
    if (seen.has(key)) dup += 1;
    else seen.add(key);
  }
  return dup;
}

export function datasetFromRecords(
  records: Record<string, Cell>[],
  options: {
    fileName: string;
    format?: FileFormat;
    sampleId?: SampleId | "";
    size?: number;
  },
): Dataset {
  const keys: string[] = [];
  for (const record of records) {
    for (const key of Object.keys(record)) if (!keys.includes(key)) keys.push(key);
  }
  if (keys.length === 0) throw new Error("This file has no columns.");
  const matrix: unknown[][] = [keys, ...records.map((record) => keys.map((key) => record[key] ?? null))];
  const json = JSON.stringify(records);
  return buildDatasetFromMatrix(matrix, {
    fileName: options.fileName,
    format: options.format ?? "sample",
    size: options.size ?? json.length,
    sampleId: options.sampleId ?? "",
    headerIndex: 0,
  });
}

export function adoptColumns(previous: Dataset, incoming: Dataset): Dataset {
  const occurrence = (columns: Column[]) => {
    const counts = new Map<string, number>();
    return columns.map((column) => {
      const n = (counts.get(column.sourceName) ?? 0) + 1;
      counts.set(column.sourceName, n);
      return `${column.sourceName}#${n}`;
    });
  };
  const prevKeys = occurrence(previous.columns);
  const nextKeys = occurrence(incoming.columns);
  const prevByKey = new Map(prevKeys.map((key, index) => [key, previous.columns[index]]));
  const used = new Set<string>();
  const columns = incoming.columns.map((column, index) => {
    const old = prevByKey.get(nextKeys[index] ?? "");
    if (!old || old.calculated) return column;
    used.add(old.id);
    return {
      ...column,
      id: old.id,
      name: old.name,
      included: old.included,
      align: old.align,
      width: old.width,
      emptyDisplay: old.emptyDisplay,
      format: old.format,
      type: old.type,
      typeLocked: true,
    };
  });
  for (const old of previous.columns) {
    if (old.calculated && !used.has(old.id)) columns.push({ ...old });
  }
  return { ...incoming, columns };
}
