import { parsePdfColor, type PdfRgb } from "./color.ts";

/** Convert a report color into the fixed RGB tuple expected by jsPDF. */
export function hexToRgb(hex: string | null | undefined, fallback: PdfRgb = [28, 31, 35]): PdfRgb {
  return parsePdfColor(hex, fallback);
}
