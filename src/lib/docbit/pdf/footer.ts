import type { jsPDF } from "jspdf";
import type { ReportConfig } from "../types.ts";
import { PDF_FONT, buildTypeScale } from "./typography.ts";
import { BRAND, brandAccent, drawRule, type PdfFontFamily } from "./brand.ts";

/** Date shown in the footer: the real generation time (falls back to now if absent or invalid). */
export function formatGeneratedDate(generatedAt?: string): string {
  const parsed = generatedAt ? new Date(generatedAt) : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/** Formats the current page and total page count in a compact, unambiguous form. */
export function formatPageNumber(page: number, pages: number): string {
  const current = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
  const total = Number.isFinite(pages) ? Math.max(current, Math.floor(pages)) : current;
  return `${current}/${total}`;
}

/**
 * Minimal footer: optional generation date at left and page number at right.
 * Both use the base tier of the type scale — the same size the user set for the
 * table data, summary details and continued text.
 *
 * The hairline rule sits exactly on the page's uniform bottom padding boundary
 * and the text sits inside the padding strip, so the content area stays inset
 * equally on all four sides.
 */
export function drawFooter(doc: jsPDF, report: ReportConfig, pageWidth: number, pageHeight: number, page: number, pages: number, font: PdfFontFamily = PDF_FONT, margin = pageWidth < 500 ? 21 : 27, generatedAt?: string) {
  const accent = brandAccent(report);
  void accent;
  const scale = buildTypeScale(report.fontSize);
  const x = margin;
  const right = pageWidth - margin;
  const boundary = pageHeight - margin;
  const baseline = boundary + 10;
  if (!report.showDate && !report.pageNumbers) return;
  // Footer rule: a single hairline across the page width. The brand-blue accent
  // segment is intentionally omitted here so the bottom line stays quiet (the
  // accent cue is reserved for the top identity rule only).
  drawRule(doc, x, boundary, right - x);
  if (report.showDate) {
    doc.setFont(font, "normal");
    doc.setFontSize(scale.base);
    doc.setTextColor(...BRAND.slate);
    doc.text(`Generated on: ${formatGeneratedDate(generatedAt)}`, x, baseline);
  }
  if (report.pageNumbers) {
    doc.setFont(font, "bold");
    doc.setFontSize(scale.base);
    doc.setTextColor(...BRAND.navy);
    doc.text(formatPageNumber(page, pages), right, baseline, { align: "right" });
  }
}
