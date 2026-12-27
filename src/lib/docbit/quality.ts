import { duplicateColumns, findDuplicateGroups, phoneDigits, textSimilarity } from "./cleaning.ts";
import { classifyCell, parseDate, parseLooseNumber } from "./format.ts";
import { isMissingCell, missingValueCounts } from "./missing.ts";
import { detectColumnType } from "./column-types.ts";
import type {
  Column,
  DataRow,
  Dataset,
  MissingDetection,
  PreparationConfig,
  QualityIssue,
  QualityIssueType,
  QualitySampleCell,
  QualitySeverity,
} from "./types.ts";

/* ---------------------------------------------------------------------------
 * Unified data-quality engine.
 *
 * One scan classifies observations into four explicit severity classes:
 *  - error    : confirmed data errors (invalid values, spreadsheet tokens)
 *  - warning  : potential inconsistencies that usually need a decision
 *  - anomaly  : statistical anomalies that may be legitimate
 *  - info     : informational observations
 *
 * Issues never modify the dataset. Each carries a suggested correction and an
 * action that either opens the relevant tool or proposes a preparation patch
 * the user applies explicitly.
 * ------------------------------------------------------------------------- */

const SAMPLE_CELLS = 4;
/** Unique-value budget for pairwise spelling comparisons per column. */
const SPELLING_UNIQUE_BUDGET = 600;
const SPELLING_SIMILARITY = 0.86;

const SPREADSHEET_ERROR_PATTERN = /^#(?:NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|GETTING_DATA|SPILL!|CALC!|FIELD!|BLOCKED!|UNKNOWN!)/i;

export type QualityScanOptions = {
  detection: MissingDetection;
  /** Skip expensive spelling analysis above this many rows. */
  spellingRowLimit?: number;
};

export type QualityScanResult = {
  issues: QualityIssue[];
  scannedRows: number;
  truncated: boolean;
};

function sampleCells(rows: readonly DataRow[], columnId: string, predicate: (row: DataRow) => boolean): QualitySampleCell[] {
  const sample: QualitySampleCell[] = [];
  for (const row of rows) {
    if (sample.length >= SAMPLE_CELLS) break;
    if (!predicate(row)) continue;
    const raw = row.cells[columnId] ?? null;
    sample.push({ rowId: row.id, columnId, value: String(raw) });
  }
  return sample;
}

function issueId(type: QualityIssueType, columnId: string | null, bucket: string | number): string {
  return `${type}:${columnId ?? "*"}:${bucket}`;
}

/**
 * Scans the dataset (source rows, not the filtered view) for quality issues.
 * Deterministic and side-effect free; safe to run on large datasets since all
 * passes are linear except bounded spelling analysis.
 */
export function analyzeQuality(dataset: Dataset, preparation: PreparationConfig, options: QualityScanOptions): QualityScanResult {
  const rows = dataset.rows.filter((row) => !row.structural);
  const columns = dataset.columns.filter((column) => !column.calculated);
  const detection = options.detection;
  const issues: QualityIssue[] = [];

  const missing = missingValueCounts(rows, columns, detection);
  for (const column of columns) {
    const count = missing[column.id] ?? 0;
    if (count > 0) {
      issues.push({
        id: issueId("missing_values", column.id, count),
        type: "missing_values",
        severity: count / Math.max(rows.length, 1) > 0.5 ? "warning" : "info",
        columnId: column.id,
        columnName: column.name,
        rowsAffected: count,
        description: `${count.toLocaleString("en-US")} missing value(s) in “${column.name}” (${Math.round((count / Math.max(rows.length, 1)) * 100)}% of records).`,
        suggestion: "Choose a replacement strategy for this column in the Clean tool, or leave the cells unchanged.",
        sample: sampleCells(rows, column.id, (row) => isMissingCell(row.cells[column.id] ?? null, detection)),
        action: { kind: "open", tool: "clean" },
      });
    }
  }

  // Duplicates (configured mode applies; scan always reports exact duplicates).
  const scanConfig = { ...preparation, duplicates: { ...preparation.duplicates, mode: preparation.duplicates.mode === "off" ? "exact" : preparation.duplicates.mode } as PreparationConfig["duplicates"] };
  const { groups, truncated } = findDuplicateGroups(rows, columns, scanConfig);
  const duplicateRows = groups.reduce((sum, group) => sum + group.rows.length - 1, 0);
  if (duplicateRows > 0) {
    issues.push({
      id: issueId("duplicate_records", null, `${duplicateRows}:${groups.length}`),
      type: "duplicate_records",
      severity: "warning",
      columnId: null,
      rowsAffected: duplicateRows,
      description: `${duplicateRows.toLocaleString("en-US")} record(s) appear in ${groups.length.toLocaleString("en-US")} duplicate group(s) under ${preparation.duplicates.mode === "off" ? "exact matching" : `${preparation.duplicates.mode} matching`}.`,
      suggestion: "Review the duplicate groups in the Clean tool and choose which record to keep.",
      sample: groups.slice(0, 3).flatMap((group) => group.rows.slice(0, 2).map((row) => ({ rowId: row.id, columnId: columns[0]?.id ?? "", value: describeRow(row, columns) }))),
      action: { kind: "open", tool: "clean" },
    });
  }

  for (const column of columns) {
    const colId = column.id;
    const checkDate = column.type === "date";
    const checkNumber = column.type === "number";
    const invalid: DataRow[] = [];
    const tokens: DataRow[] = [];
    const whitespace: DataRow[] = [];

    for (let r = 0; r < rows.length; r += 1) {
      const row = rows[r]!;
      const value = row.cells[colId] ?? null;
      if (typeof value === "string") {
        if (value !== "" && value.trim() === "") {
          whitespace.push(row);
          continue;
        }
        const trimmed = value.trim();
        if (trimmed && SPREADSHEET_ERROR_PATTERN.test(trimmed)) {
          tokens.push(row);
          continue;
        }
        if ((checkDate || checkNumber) && !isMissingCell(value, detection)) {
          const ok = checkDate
            ? parseDate(trimmed, preparation.dates.order) !== null
            : parseLooseNumber(value) !== null;
          if (!ok) invalid.push(row);
        }
      } else if ((checkDate || checkNumber) && !isMissingCell(value, detection)) {
        const ok = checkNumber && typeof value === "number";
        if (!ok) invalid.push(row);
      }
    }

    if (invalid.length) {
      issues.push({
        id: issueId(checkDate ? "invalid_dates" : "invalid_numbers", colId, invalid.length),
        type: checkDate ? "invalid_dates" : "invalid_numbers",
        severity: "error",
        columnId: colId,
        columnName: column.name,
        rowsAffected: invalid.length,
        description: `${invalid.length.toLocaleString("en-US")} value(s) in “${column.name}” are not valid ${checkDate ? "dates" : "numbers"}.`,
        suggestion: checkDate
          ? "Fix the values or convert the column with an explicit date order (Clean → column types)."
          : "Fix the values or convert the column to Text if these are identifiers.",
        sample: invalid.slice(0, SAMPLE_CELLS).map((row) => ({ rowId: row.id, columnId: colId, value: String(row.cells[colId] ?? "") })),
        action: { kind: "open", tool: "columns" },
      });
    }

    if (tokens.length) {
      issues.push({
        id: issueId("suspicious_values", colId, `token:${tokens.length}`),
        type: "suspicious_values",
        severity: "error",
        columnId: colId,
        columnName: column.name,
        rowsAffected: tokens.length,
        description: `${tokens.length.toLocaleString("en-US")} spreadsheet error value(s) were imported into “${column.name}”.`,
        suggestion: "These came from the source file's own formulas. Fix or remove them; they will not calculate here.",
        sample: tokens.slice(0, SAMPLE_CELLS).map((row) => ({ rowId: row.id, columnId: colId, value: String(row.cells[colId] ?? "") })),
        action: { kind: "open", tool: "clean" },
      });
    }

    if (whitespace.length) {
      issues.push({
        id: issueId("whitespace_only", colId, whitespace.length),
        type: "whitespace_only",
        severity: "warning",
        columnId: colId,
        columnName: column.name,
        rowsAffected: whitespace.length,
        description: `${whitespace.length.toLocaleString("en-US")} cell(s) in “${column.name}” contain only spaces.`,
        suggestion: "Trim text in the Clean tool; these cells are easy to miss in tables and counts.",
        action: { kind: "preparation", label: "Trim leading and trailing whitespace", patch: { text: { trim: true, collapseSpaces: preparation.text.collapseSpaces, caseMode: preparation.text.caseMode, columnIds: preparation.text.columnIds } } },
      });
    }

    const detectionResult = detectColumnType(rows, column, preparation.dates.order);
    if (detectionResult.empty) {
      issues.push({
        id: issueId("empty_column", colId, "empty"),
        type: "empty_column",
        severity: "info",
        columnId: colId,
        columnName: column.name,
        rowsAffected: rows.length,
        description: `“${column.name}” has no values at all.`,
        suggestion: "Hide the column for the report, or fill it if it should carry data.",
        action: { kind: "open", tool: "columns" },
      });
      continue;
    }
    if (column.type === "mixed" || detectionResult.type === "mixed") {
      issues.push({
        id: issueId("mixed_types", colId, detectionResult.mixedKinds.join("+")),
        type: "mixed_types",
        severity: "warning",
        columnId: colId,
        columnName: column.name,
        rowsAffected: detectionResult.invalidCount || rows.length,
        description: `“${column.name}” mixes ${detectionResult.mixedKinds.join(", ") || "value kinds"}.`,
        suggestion: "Review the column type in Edit → Manage columns so sorting and totals behave predictably.",
        confidence: detectionResult.confidence,
        action: { kind: "open", tool: "columns" },
      });
    }
    if (detectionResult.identifier && column.type === "number") {
      issues.push({
        id: issueId("leading_zero_risk", colId, "identifier"),
        type: "leading_zero_risk",
        severity: "info",
        columnId: colId,
        columnName: column.name,
        rowsAffected: rows.length,
        description: `“${column.name}” contains identifier-style values; numeric formatting can hide leading zeros.`,
        suggestion: "Keep identifiers as Text so values like 00125 stay intact.",
        action: { kind: "open", tool: "columns" },
      });
    }
  }

  // Inconsistent text: same normalized value appears in several case/spacing variants.
  const spellingLimit = options.spellingRowLimit ?? 60_000;
  const canSpellCheck = rows.length <= spellingLimit;
  if (canSpellCheck) {
    for (const column of columns) {
      if (column.type !== "text" && column.type !== "mixed") continue;
      const variants = inconsistentTextVariants(rows, column, detection);
      if (variants) {
        issues.push({
          id: issueId("inconsistent_text", column.id, variants.total),
          type: "inconsistent_text",
          severity: "warning",
          columnId: column.id,
          columnName: column.name,
          rowsAffected: variants.total,
          description: `“${column.name}” stores the same value in ${variants.variantCount} different way(s), e.g. ${variants.examples.join(", ")}.`,
          suggestion: "Standardize capitalization and spacing in the Clean tool, or add explicit find & replace rules.",
          confidence: 0.8,
          sample: variants.rows,
          action: { kind: "preparation", label: `Standardize “${column.name}” capitalization`, patch: { text: { trim: true, collapseSpaces: true, caseMode: "title", columnIds: [column.id] } } },
        });
      }
    }

    // Statistical outliers via the IQR rule on numeric columns.
    for (const column of columns) {
      if (column.type !== "number") continue;
      const values: number[] = [];
      for (const row of rows) {
        const value = row.cells[column.id] ?? null;
        if (typeof value === "number" && Number.isFinite(value)) values.push(value);
        else if (typeof value === "string" && value.trim() !== "") {
          const parsed = parseLooseNumber(value);
          if (parsed !== null) values.push(parsed);
        }
      }
      if (values.length < 8) continue;
      const sorted = [...values].sort((a, b) => a - b);
      const q1 = quantile(sorted, 0.25);
      const q3 = quantile(sorted, 0.75);
      const iqr = q3 - q1;
      if (iqr <= 0) continue;
      const lowFence = q1 - 1.5 * iqr;
      const highFence = q3 + 1.5 * iqr;
      const outliers = values.filter((value) => value < lowFence || value > highFence);
      if (outliers.length && outliers.length / values.length < 0.15) {
        issues.push({
          id: issueId("outliers", column.id, outliers.length),
          type: "outliers",
          severity: "anomaly",
          columnId: column.id,
          columnName: column.name,
          rowsAffected: outliers.length,
          description: `${outliers.length.toLocaleString("en-US")} value(s) in “${column.name}” sit outside the interquartile range (fences ${formatNumber(lowFence)}–${formatNumber(highFence)}).`,
          suggestion: "Check whether these records are data-entry mistakes or genuine extremes before reporting totals.",
          confidence: 0.7,
          action: { kind: "open", tool: "overview" },
        });
      }
    }

    // Repeated identifiers in identifier-like text columns.
    for (const column of columns) {
      if (column.type !== "text") continue;
      if (!/id|code|sku|ref|number|invoice|order/i.test(column.name) && !/id$|code$|ref$/i.test(column.sourceName)) continue;
      const counts = new Map<string, number>();
      for (const row of rows) {
        const value = row.cells[column.id] ?? null;
        if (isMissingCell(value, detection) || typeof value !== "string") continue;
        counts.set(value.trim(), (counts.get(value.trim()) ?? 0) + 1);
      }
      const repeated = [...counts.entries()].filter(([, count]) => count > 1);
      if (repeated.length) {
        const affectedRows = repeated.reduce((sum, [, count]) => sum + count, 0);
        issues.push({
          id: issueId("repeated_identifiers", column.id, repeated.length),
          type: "repeated_identifiers",
          severity: "anomaly",
          columnId: column.id,
          columnName: column.name,
          rowsAffected: affectedRows,
          description: `${repeated.length.toLocaleString("en-US")} identifier value(s) in “${column.name}” appear more than once.`,
          suggestion: "Confirm whether repeats are legitimate (one row per line item) or duplicate records.",
          confidence: 0.6,
          action: { kind: "open", tool: "clean" },
        });
      }
    }
  }

  return { issues, scannedRows: rows.length, truncated: !canSpellCheck };
}

function quantile(sorted: readonly number[], q: number): number {
  const position = (sorted.length - 1) * q;
  const base = Math.floor(position);
  const rest = position - base;
  return sorted[base + 1] !== undefined ? sorted[base]! + rest * (sorted[base + 1]! - sorted[base]!) : sorted[base]!;
}

function formatNumber(value: number): string {
  return Math.abs(value) >= 1000 ? value.toLocaleString("en-US", { maximumFractionDigits: 0 }) : String(Math.round(value * 100) / 100);
}

function describeRow(row: DataRow, columns: readonly Column[]): string {
  const parts: string[] = [];
  for (const column of columns.slice(0, 3)) {
    const value = row.cells[column.id] ?? null;
    parts.push(value === null ? "—" : String(value));
  }
  return parts.join(" · ");
}

/**
 * Case/spacing variants of the same value plus spelling near-duplicates.
 * Returns the affected rows, the number of distinct surface forms and short
 * examples, or null when the column is consistent.
 */
function inconsistentTextVariants(rows: readonly DataRow[], column: Column, detection: MissingDetection): { variantCount: number; total: number; examples: string[]; rows: QualitySampleCell[] } | null {
  const normalizeKey = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ").normalize("NFC").replace(/[^\p{L}\p{N} ]/gu, "");
  const variantsByKey = new Map<string, Map<string, { count: number; rowId: string }>>();
  const uniqueKeys = new Map<string, string>();
  for (const row of rows) {
    const value = row.cells[column.id] ?? null;
    if (isMissingCell(value, detection) || typeof value !== "string") continue;
    const trimmed = value.trim();
    if (trimmed === "" || phoneDigits(trimmed) || classifyCell(trimmed) === "number" || classifyCell(trimmed) === "date") continue;
    const key = normalizeKey(trimmed);
    if (!key) continue;
    if (!uniqueKeys.has(key)) uniqueKeys.set(key, trimmed);
    let variants = variantsByKey.get(key);
    if (!variants) {
      variants = new Map();
      variantsByKey.set(key, variants);
    }
    const entry = variants.get(trimmed);
    if (entry) entry.count += 1;
    else variants.set(trimmed, { count: 1, rowId: row.id });
  }
  // Case/spacing variants alone justify an issue even when every value maps to
  // one normalized key ("open" / "Open" / "OPEN").
  const hasCaseVariants = [...variantsByKey.values()].some((variants) => variants.size > 1);
  if ((!hasCaseVariants && uniqueKeys.size < 2) || uniqueKeys.size > SPELLING_UNIQUE_BUDGET) return null;

  // Spelling near-duplicates: union-find over unique keys above the threshold.
  const keys = [...uniqueKeys.keys()];
  const parent = new Map<string, string>();
  for (const key of keys) parent.set(key, key);
  const find = (key: string): string => {
    let root = key;
    while (parent.get(root) !== root) root = parent.get(root)!;
    while (parent.get(key) !== key) {
      const next = parent.get(key)!;
      parent.set(key, root);
      key = next;
    }
    return root;
  };
  let nearDuplicates = false;
  for (let i = 0; i < keys.length; i += 1) {
    for (let j = i + 1; j < keys.length; j += 1) {
      const a = uniqueKeys.get(keys[i]!)!;
      const b = uniqueKeys.get(keys[j]!)!;
      if (a.length < 5 || b.length < 5) continue;
      if (textSimilarity(a, b) >= SPELLING_SIMILARITY) {
        const ra = find(keys[i]!);
        const rb = find(keys[j]!);
        if (ra !== rb) {
          parent.set(rb, ra);
          nearDuplicates = true;
        }
      }
    }
  }

  // Aggregate clusters: case variants (2+ surface forms) and spelling groups.
  const clusters = new Map<string, string[]>();
  const clusterRows = new Map<string, string[]>();
  for (const [key, variants] of variantsByKey) {
    const root = find(key);
    const forms = clusters.get(root) ?? [];
    forms.push(...variants.keys());
    clusters.set(root, forms);
    const rowIds = clusterRows.get(root) ?? [];
    for (const variant of variants.values()) rowIds.push(variant.rowId);
    clusterRows.set(root, rowIds);
  }
  const flagged = [...clusters.entries()].filter(([, forms]) => new Set(forms).size > 1);
  if (!flagged.length) return null;
  void nearDuplicates;
  const affectedRows = flagged.reduce((sum, [root]) => sum + (clusterRows.get(root)?.length ?? 0), 0);
  const examples: string[] = [];
  const sample: QualitySampleCell[] = [];
  for (const [root, forms] of flagged.slice(0, SAMPLE_CELLS)) {
    const distinct = [...new Set(forms)].slice(0, 3);
    examples.push(distinct.map((value) => `“${value}”`).join(" / "));
    for (const rowId of (clusterRows.get(root) ?? []).slice(0, 2)) {
      sample.push({ rowId, columnId: column.id, value: distinct[0] ?? "" });
    }
  }
  return {
    variantCount: flagged.reduce((sum, [, forms]) => sum + new Set(forms).size, 0),
    total: affectedRows,
    examples,
    rows: sample,
  };
}

export const SEVERITY_LABELS: Record<QualitySeverity, string> = {
  error: "Data error",
  warning: "Inconsistency",
  anomaly: "Statistical anomaly",
  info: "Informational",
};

export const SEVERITY_ORDER: Record<QualitySeverity, number> = { error: 0, warning: 1, anomaly: 2, info: 3 };
