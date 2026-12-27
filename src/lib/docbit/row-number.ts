/** Row indices remain on one line; the grid sizes the index column from the largest visible index. */
export function formatRowNumber(value: number | string): string {
  return String(value);
}

/**
 * PDF index column width, driven by the largest printed row number: one digit
 * stays compact and the column grows progressively as indices gain digits
 * (bounded so wide datasets keep most of the page for real columns).
 *
 * Mirrors the on-screen grid progression (`digits * glyph + padding`) using the
 * PDF table font size instead of fixed pixels.
 */
export function pdfRowNumberColumnWidth(maxRowNumber: number, fontSize: number, cellPadding: number): number {
  const digits = Math.max(1, String(Math.max(1, Math.floor(Number.isFinite(maxRowNumber) ? maxRowNumber : 1))).length);
  const size = Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 9;
  const padding = Number.isFinite(cellPadding) && cellPadding > 0 ? cellPadding : 0;
  const digitWidth = Math.max(4, size * 0.62);
  return Math.min(48, Math.max(20, Math.ceil(digits * digitWidth + padding * 2 + 4)));
}
