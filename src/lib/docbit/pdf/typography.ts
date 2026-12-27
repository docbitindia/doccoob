import type { jsPDF } from "jspdf";

export const PDF_FONT = "Lato";
export const PDF_MUTED: [number, number, number] = [91, 101, 110];

/**
 * Font-size driven type scale for generated PDFs.
 *
 * The user sets one font size — the table/data size — and every other text
 * size derives from it in fixed steps, so the hierarchy stays consistent no
 * matter which size is chosen (all values in PDF points):
 *
 * - `base`      — the user's size: datatable text, summary details/values,
 *                 total rows text, continued text, generated date, page number.
 * - `secondary` — summary card labels and supporting metadata
 *                 (base + 3 → 12 when the base is 9).
 * - `supporting` — smaller brand tagline and report slogan (base - 1).
 * - `title`     — organization/brand name and report title
 *                 (base + 7 → 16 when the base is 9).
 */
export type PdfTypeScale = {
  /** User-controlled data size; also used by body-level texts. */
  base: number;
  /** Summary card labels and supporting metadata. */
  secondary: number;
  /** Smaller supporting copy: branding description and report slogan. */
  supporting: number;
  /** Organization name and report title. Always the largest tier. */
  title: number;
};

/** The allowed range of the user-set table font size (kept in one place so UI and PDF agree). */
export const PDF_FONT_SIZE_RANGE = { min: 6, max: 16, default: 9 } as const;

export function clampPdfFontSize(size: number): number {
  const value = Number.isFinite(size) ? size : PDF_FONT_SIZE_RANGE.default;
  return Math.max(PDF_FONT_SIZE_RANGE.min, Math.min(PDF_FONT_SIZE_RANGE.max, value));
}

export function buildTypeScale(fontSize: number): PdfTypeScale {
  const base = clampPdfFontSize(fontSize);
  return {
    base,
    secondary: Math.min(18, Math.max(9, base + 3)),
    supporting: Math.max(5, base - 1),
    title: Math.min(26, Math.max(14, base + 7)),
  };
}

export function splitLines(doc: jsPDF, value: string, width: number, maxLines = 3): string[] {
  if (!value.trim()) return [];
  const lines = doc.splitTextToSize(value.trim(), Math.max(40, width)) as string[];
  if (lines.length <= maxLines) return lines;
  const visible = lines.slice(0, maxLines);
  const last = visible[maxLines - 1] ?? "";
  visible[maxLines - 1] = last.length > 3 ? `${last.slice(0, -3).trimEnd()}…` : "…";
  return visible;
}
