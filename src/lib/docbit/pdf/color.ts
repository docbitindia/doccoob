/** Convert CSS hex colors into the fixed RGB tuple expected by jsPDF. */
export type PdfRgb = [number, number, number];

const DEFAULT_PDF_COLOR: PdfRgb = [0, 0, 0];

function safeFallback(fallback: PdfRgb): PdfRgb {
  return [0, 1, 2].map((index) => {
    const channel = fallback[index];
    return Number.isFinite(channel) ? Math.max(0, Math.min(255, Math.round(channel))) : DEFAULT_PDF_COLOR[index]!;
  }) as PdfRgb;
}

export function parsePdfColor(value: string | null | undefined, fallback: PdfRgb = DEFAULT_PDF_COLOR): PdfRgb {
  const safeDefault = safeFallback(fallback);
  if (typeof value !== "string") return safeDefault;
  const normalized = value.trim().replace(/^#/, "");
  if (/^[\da-f]{3}$/i.test(normalized)) {
    return normalized.split("").map((part) => parseInt(part + part, 16)) as PdfRgb;
  }
  if (/^[\da-f]{6}$/i.test(normalized)) {
    return [
      parseInt(normalized.slice(0, 2), 16),
      parseInt(normalized.slice(2, 4), 16),
      parseInt(normalized.slice(4, 6), 16),
    ];
  }
  return safeDefault;
}
