import type { Cell, Column, DataRow, MissingDetection } from "./types.ts";

/**
 * Shared missing-value detection. One definition powers cleaning fills,
 * filter blank checks, statistics and the quality engine, so "missing" means
 * the same thing everywhere in the app.
 *
 * Built-in standard markers cover the common spreadsheet placeholders. Zero,
 * false and ordinary hyphens are deliberately NOT treated as missing — they
 * are legitimate values (spec rule); users can add their own markers instead.
 */
const STANDARD_MARKERS = ["NULL", "null", "Null", "N/A", "n/a", "NA", "na", "None", "none", "NONE", "#N/A", "#NULL!"];

export const STANDARD_MISSING_MARKERS = STANDARD_MARKERS;

export function defaultMissingDetection(): MissingDetection {
  return { useStandardMarkers: true, customMarkers: [] };
}

const DEFAULT_MARKER_SET = new Set<string>(STANDARD_MARKERS);
const markerCache = new WeakMap<MissingDetection, { sig: string; set: Set<string> }>();

function markerSet(detection: MissingDetection | undefined): Set<string> {
  if (!detection) return DEFAULT_MARKER_SET;
  if (detection.useStandardMarkers && detection.customMarkers.length === 0) {
    return DEFAULT_MARKER_SET;
  }
  const sig = `${detection.useStandardMarkers ? "1" : "0"}\u0000${detection.customMarkers.join("\u0001")}`;
  const cached = markerCache.get(detection);
  if (cached && cached.sig === sig) return cached.set;
  const set = new Set<string>();
  if (detection.useStandardMarkers) {
    for (let i = 0; i < STANDARD_MARKERS.length; i += 1) set.add(STANDARD_MARKERS[i]!);
  }
  for (let i = 0; i < detection.customMarkers.length; i += 1) {
    const trimmed = detection.customMarkers[i]!.trim();
    if (trimmed) set.add(trimmed);
  }
  markerCache.set(detection, { sig, set });
  return set;
}

function isMissingWithSet(cell: Cell, markers: Set<string>): boolean {
  if (cell === null || cell === undefined) return true;
  if (typeof cell !== "string") return false;
  if (cell === "") return true;
  const trimmed = cell.trim();
  if (trimmed === "") return true;
  return markers.has(trimmed);
}

/**
 * True when a raw cell is missing: an empty/whitespace-only cell, or an exact
 * (case-sensitive) match of a configured marker after trimming. Comparison is
 * case-sensitive so that a marker like "NA" cannot swallow the word "na..." in
 * real text; the standard list already contains common case variants.
 */
export function isMissingCell(cell: Cell, detection?: MissingDetection): boolean {
  if (cell === null || cell === undefined) return true;
  if (typeof cell !== "string") return false;
  if (cell === "") return true;
  const trimmed = cell.trim();
  if (trimmed === "") return true;
  return markerSet(detection).has(trimmed);
}

/** Text form of a cell for marker comparison and previews. */
export function missingReason(cell: Cell, detection?: MissingDetection): "blank" | "whitespace" | "marker" | null {
  if (cell === null || cell === undefined) return "blank";
  if (typeof cell !== "string") return null;
  if (cell === "") return "blank";
  const trimmed = cell.trim();
  if (trimmed === "") return "whitespace";
  if (markerSet(detection).has(trimmed)) return "marker";
  return null;
}

export function countMissing(values: readonly Cell[], detection?: MissingDetection): number {
  const markers = markerSet(detection);
  let count = 0;
  for (let i = 0; i < values.length; i += 1) {
    if (isMissingWithSet(values[i] ?? null, markers)) count += 1;
  }
  return count;
}

/** Per-column missing counts for the given rows (calculated columns excluded by the caller). */
export function missingValueCounts(rows: readonly DataRow[], columns: readonly Column[], detection?: MissingDetection): Record<string, number> {
  const markers = markerSet(detection);
  const counts: Record<string, number> = {};
  for (let c = 0; c < columns.length; c += 1) counts[columns[c]!.id] = 0;
  for (let r = 0; r < rows.length; r += 1) {
    const cells = rows[r]!.cells;
    for (let c = 0; c < columns.length; c += 1) {
      const id = columns[c]!.id;
      if (isMissingWithSet(cells[id] ?? null, markers)) counts[id] += 1;
    }
  }
  return counts;
}

/** Number of rows that have at least one missing value among the given columns. */
export function rowsWithMissingCount(rows: readonly DataRow[], columns: readonly Column[], detection?: MissingDetection): number {
  const markers = markerSet(detection);
  let count = 0;
  for (let r = 0; r < rows.length; r += 1) {
    const cells = rows[r]!.cells;
    for (let c = 0; c < columns.length; c += 1) {
      if (isMissingWithSet(cells[columns[c]!.id] ?? null, markers)) {
        count += 1;
        break;
      }
    }
  }
  return count;
}
