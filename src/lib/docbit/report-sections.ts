import type { ReportConfig } from "./types.ts";

export type ReportSection = "header" | "kpis" | "highlights" | "details" | "dataset" | "page";

/** Sections that exist in Free output (a plain, DocBit-branded dataset table). */
export const FREE_SECTIONS: ReportSection[] = ["dataset", "page"];

/** Sections that can be switched off. Details, Dataset and Page are always part of the report. */
export const TOGGLEABLE_SECTIONS: ReportSection[] = ["header", "kpis", "highlights"];

export function isSectionOn(report: ReportConfig, id: ReportSection): boolean {
  switch (id) {
    case "header": return report.includeHeader;
    case "kpis": return report.includeKpis;
    case "highlights": return report.includeFindings || report.includeExecutiveSummary;
    default: return true;
  }
}

/** The config change that switches a section on or off. Highlights covers both findings and the summary. */
export function sectionPatch(id: ReportSection, on: boolean): Partial<ReportConfig> {
  switch (id) {
    case "header": return { includeHeader: on };
    case "kpis": return { includeKpis: on };
    case "highlights": return { includeFindings: on, includeExecutiveSummary: on };
    default: return {};
  }
}


export const PDF_CONTENT_BLOCKS = ["summary", "kpis", "findings", "dataset"] as const;
export type PdfContentBlock = typeof PDF_CONTENT_BLOCKS[number];

/** Normalize persisted and user-edited order: retain known unique blocks, then append missing defaults. */
export function normalizeContentOrder(order?: readonly string[] | null): PdfContentBlock[] {
  // Version 1.24.17 and earlier stored the combined overview block. Expand it
  // into the new independently configurable sections without losing its position.
  const expanded = (order ?? []).flatMap((item) => item === "overview" ? ["summary", "kpis", "findings"] : [item]);
  const valid = expanded.filter((item): item is PdfContentBlock => PDF_CONTENT_BLOCKS.includes(item as PdfContentBlock));
  return [...new Set(valid), ...PDF_CONTENT_BLOCKS.filter((item) => !valid.includes(item))];
}

export function moveContentBlock(order: readonly string[] | undefined, id: PdfContentBlock, direction: -1 | 1): PdfContentBlock[] {
  const next = normalizeContentOrder(order);
  const index = next.indexOf(id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}
