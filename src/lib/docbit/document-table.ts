/** Shared serialization for the editable pipe-delimited document table format.
 * A backslash escapes the next pipe or backslash, allowing literal delimiters
 * in cell content without changing the stored document schema.
 */
export function parseDocumentTableText(source: string): string[][] {
  if (typeof source !== "string" || !source.trim()) return [];
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const rows = lines.map((line) => {
    const cells: string[] = [];
    let cell = "";
    for (let index = 0; index < line.length; index++) {
      const character = line[index];
      if (character === "\\" && index + 1 < line.length && (line[index + 1] === "|" || line[index + 1] === "\\")) {
        cell += line[++index];
      } else if (character === "|") {
        cells.push(cell.trim());
        cell = "";
      } else {
        cell += character;
      }
    }
    cells.push(cell.trim());
    return cells;
  });
  const columnCount = Math.max(0, ...rows.map((row) => row.length));
  return rows.map((row) => Array.from({ length: columnCount }, (_, index) => row[index] ?? ""));
}

export function serializeDocumentTableRows(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.map((cell) => String(cell ?? "").replace(/\\/g, "\\\\").replace(/\|/g, "\\|")).join(" | ")).join("\n");
}

/** Normalize persisted relative column widths. Missing entries default to 1;
 * invalid values are bounded so a malformed snapshot cannot collapse a column.
 */
export function normalizeDocumentTableColumnWidths(widths: readonly unknown[] | undefined, columnCount: number): number[] {
  const count = Math.max(1, Math.min(100, Math.floor(Number.isFinite(columnCount) ? columnCount : 1)));
  return Array.from({ length: count }, (_, index) => {
    const value = widths?.[index];
    return typeof value === "number" && Number.isFinite(value) ? Math.max(0.25, Math.min(4, value)) : 1;
  });
}

/** Convert relative weights into percentage widths that sum to 100. */
export function getDocumentTableColumnPercentages(widths: readonly unknown[] | undefined, columnCount: number): number[] {
  const normalized = normalizeDocumentTableColumnWidths(widths, columnCount);
  const total = normalized.reduce((sum, value) => sum + value, 0);
  return normalized.map((value) => (value / total) * 100);
}


/**
 * Resolve readable minimum widths for horizontally paginated PDF tables.
 * The baseline preserves the existing 26 mm width for a weight of 1, while
 * preventing narrow weighted columns from collapsing below 20 mm. Wider
 * weights still expand proportionally and are split into page bands by AutoTable.
 */
export function getDocumentTablePdfColumnWidths(
  widths: readonly unknown[] | undefined,
  columnCount: number,
  minimumWidth = 20,
  maximumWidth = 160,
): number[] {
  const normalized = normalizeDocumentTableColumnWidths(widths, columnCount);
  const safeMinimum = Number.isFinite(minimumWidth) ? Math.max(12, Math.min(40, minimumWidth)) : 20;
  const safeMaximum = Number.isFinite(maximumWidth) ? Math.max(safeMinimum, Math.min(300, maximumWidth)) : 160;
  // A single oversized column must never be wider than the printable page.
  // AutoTable can split a table horizontally, but it cannot make one
  // indivisible column fit without wrapping its cell content.
  return normalized.map((weight) => Math.min(safeMaximum, Math.max(safeMinimum, 18 + 8 * weight)));
}
