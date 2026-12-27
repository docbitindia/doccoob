import type { ReportConfig } from "../types.ts";

export type PdfLayout = {
  pageWidth: number;
  pageHeight: number;
  marginX: number;
  top: number;
  bottom: number;
  contentWidth: number;
};

export type PdfPageMargin = "narrow" | "standard" | "wide";

/**
 * The single source of truth for page padding (points). Preview, automatic
 * orientation, page-width calculation, the renderer, header and footer all
 * derive their insets from this function. Narrow/standard/wide resolve to
 * 19/27/38 pt on a normal A4 or Letter page.
 */
export function resolvePdfMargin(pageMargin: PdfPageMargin | undefined, pageWidth = 595.28): number {
  const factor = pageMargin === "narrow" ? 0.72 : pageMargin === "wide" ? 1.42 : 1;
  const base = pageWidth < 500 ? 30 : 38;
  return Math.max(14, Math.round(base * 0.7 * factor));
}

export function createPdfLayout(pageWidth: number, pageHeight: number, report: ReportConfig, top: number): PdfLayout {
  // One uniform padding on all four sides; the footer rule sits on the bottom
  // padding boundary so content is inset identically left, right, top, bottom.
  const padding = resolvePdfMargin(report.pageMargin, pageWidth);
  return { pageWidth, pageHeight, marginX: padding, top, bottom: padding, contentWidth: pageWidth - padding * 2 };
}

export function proportionalColumnWidths(weights: number[], available: number): number[] {
  if (!weights.length) return [];
  const safeWeights = weights.map((weight) => (Number.isFinite(weight) && weight > 0 ? weight : 1));
  const total = safeWeights.reduce((sum, weight) => sum + weight, 0);
  return safeWeights.map((weight) => (weight / total) * available);
}


export type MeasuredColumn<T> = { items: T[]; estimatedHeight: number };

/** Assigns items to the currently shortest column while preserving item order within each column.
 * This reduces severe height imbalance compared with round-robin assignment when blocks vary in size.
 */
export function balanceItemsIntoColumns<T>(items: T[], columnCount: number, estimateHeight: (item: T) => number, gap = 0): MeasuredColumn<T>[] {
  const count = Math.max(1, Math.min(4, Math.floor(Number.isFinite(columnCount) ? columnCount : 1)));
  const columns: MeasuredColumn<T>[] = Array.from({ length: count }, () => ({ items: [], estimatedHeight: 0 }));
  for (const item of items) {
    let target = 0;
    for (let index = 1; index < columns.length; index++) {
      if (columns[index]!.estimatedHeight < columns[target]!.estimatedHeight) target = index;
    }
    const column = columns[target]!;
    const height = Math.max(1, Number.isFinite(estimateHeight(item)) ? estimateHeight(item) : 1);
    column.items.push(item);
    column.estimatedHeight += height + (column.items.length > 1 ? Math.max(0, gap) : 0);
  }
  return columns;
}

/** Computes the minimum background height needed to enclose the tallest column. */
export function measuredContainerHeight(columnHeights: number[], padding: number, minHeight = 0): number {
  const safeHeights = columnHeights.map((height) => Number.isFinite(height) ? Math.max(0, height) : 0);
  const contentHeight = safeHeights.length ? Math.max(...safeHeights) : 0;
  return Math.max(0, Number.isFinite(minHeight) ? minHeight : 0, contentHeight + Math.max(0, padding) * 2);
}

/** Multi-column groups may only use parallel columns when their measured height fits one page.
 * Taller groups must use sequential reading order to avoid independent columns overlapping after page breaks.
 */
export function canRenderColumnsOnSinglePage(contentHeight: number, pageContentHeight: number): boolean {
  return Number.isFinite(contentHeight) && Number.isFinite(pageContentHeight)
    && contentHeight > 0 && pageContentHeight > 0 && contentHeight <= pageContentHeight;
}

export type MeasuredFlowItem<T> = { value: T; height: number };
export type PlacedFlowItem<T> = { value: T; y: number; height: number; overflow: boolean };
export type ColumnPageSegment<T> = { items: PlacedFlowItem<T>[]; usedHeight: number };

/**
 * Plans independent continuation for each column. Items remain indivisible; an item
 * taller than the page is placed alone and flagged so the renderer can apply a
 * type-specific split strategy instead of silently clipping it.
 */
export function coordinateColumnPageBreaks<T>(
  columns: MeasuredFlowItem<T>[][],
  pageContentHeight: number,
  gap = 0,
): ColumnPageSegment<T>[][] {
  const safePageHeight = Number.isFinite(pageContentHeight) ? Math.max(1, pageContentHeight) : 1;
  const safeGap = Number.isFinite(gap) ? Math.max(0, gap) : 0;
  const planned = columns.map((column) => {
    const pages: ColumnPageSegment<T>[] = [{ items: [], usedHeight: 0 }];
    let used = 0;
    for (const item of column) {
      const height = Number.isFinite(item.height) ? Math.max(1, item.height) : 1;
      const overflow = height > safePageHeight;
      const y = used === 0 ? 0 : used + safeGap;
      if (used > 0 && y + height > safePageHeight) {
        pages.push({ items: [], usedHeight: 0 });
        used = 0;
      }
      const current = pages[pages.length - 1]!;
      const placedY = used === 0 ? 0 : used + safeGap;
      current.items.push({ value: item.value, y: placedY, height, overflow });
      used = placedY + height;
      current.usedHeight = Math.max(current.usedHeight, Math.min(used, safePageHeight));
      if (overflow) {
        pages.push({ items: [], usedHeight: 0 });
        used = 0;
      }
    }
    return pages;
  });
  const pageCount = Math.max(1, ...planned.map((pages) => pages.length));
  return Array.from({ length: pageCount }, (_, pageIndex) =>
    planned.map((pages) => pages[pageIndex] ?? { items: [], usedHeight: 0 }),
  );
}

/** Returns the printable rectangle for a page segment of a continued container. */
export function containerPageSegment(usedHeight: number, pageContentHeight: number, paddingTop = 0, paddingBottom = 0) {
  const pageHeight = Number.isFinite(pageContentHeight) ? Math.max(0, pageContentHeight) : 0;
  const content = Number.isFinite(usedHeight) ? Math.max(0, usedHeight) : 0;
  const top = Number.isFinite(paddingTop) ? Math.max(0, paddingTop) : 0;
  const bottom = Number.isFinite(paddingBottom) ? Math.max(0, paddingBottom) : 0;
  return { y: 0, height: Math.min(pageHeight, content + top + bottom), continues: content + top + bottom > pageHeight };
}

export type PdfOrientation = "portrait" | "landscape";
export type PdfColumnSample = { name: string; values?: string[] };

/**
 * Estimates the horizontal space a table needs using column labels and representative
 * values. This is intentionally conservative: readable wrapping is preferable to
 * shrinking every column to fit a portrait page.
 */
export function estimatePdfTableWidth(columns: PdfColumnSample[], fontSize = 9): number {
  const glyphWidth = Math.max(3.4, fontSize * 0.49);
  return columns.reduce((total, column) => {
    const samples = (column.values ?? []).filter((value) => value.trim().length > 0);
    const sampledLength = samples.length
      ? [...samples].sort((a, b) => a.length - b.length)[Math.floor((samples.length - 1) * 0.85)]?.length ?? 0
      : 0;
    const longest = Math.max(column.name.length, Math.min(38, sampledLength));
    const desired = Math.max(48, Math.min(190, longest * glyphWidth + 22));
    return total + desired;
  }, 0);
}

/** Selects landscape only when the sampled table is unlikely to remain readable in portrait. */
export function resolvePdfOrientation(
  requested: "auto" | PdfOrientation,
  columns: PdfColumnSample[],
  paper: "a4" | "letter" = "a4",
  fontSize = 9,
  margin = 38,
): PdfOrientation {
  if (requested !== "auto") return requested;
  const portraitWidth = paper === "letter" ? 612 : 595.28;
  const landscapeWidth = paper === "letter" ? 792 : 841.89;
  const required = estimatePdfTableWidth(columns, fontSize);
  const portraitCapacity = portraitWidth - margin * 2;
  const landscapeCapacity = landscapeWidth - margin * 2;
  return required > portraitCapacity * 0.94 && landscapeCapacity > portraitCapacity
    ? "landscape"
    : "portrait";
}

/**
 * Builds readable horizontal column bands for extremely wide datasets. The first
 * data column is repeated as the row identifier on every band; callers retain
 * original row order and render each band as a separate page group.
 */
export function planColumnBands<T>(columns: T[], availableWidth: number, minimumColumnWidth = 58): T[][] {
  if (columns.length <= 1 || availableWidth <= 0) return [columns];
  const capacity = Math.max(2, Math.floor(availableWidth / minimumColumnWidth));
  if (columns.length <= capacity) return [columns];
  const identifier = columns[0]!;
  const dataColumns = columns.slice(1);
  const perBand = Math.max(1, capacity - 1);
  const bands: T[][] = [];
  for (let index = 0; index < dataColumns.length; index += perBand) {
    bands.push([identifier, ...dataColumns.slice(index, index + perBand)]);
  }
  return bands;
}


/** Compute a single custom-width page for the complete table instead of creating horizontal column bands.
 * Width is capped to keep output practical for common PDF viewers; columns then scale within that page.
 */
export function resolvePdfPageWidth(columns: PdfColumnSample[], paper: "a4" | "letter", orientation: PdfOrientation, fontSize = 9, margin = 38): number {
  const standard = paper === "letter" ? (orientation === "landscape" ? 792 : 612) : (orientation === "landscape" ? 841.89 : 595.28);
  if (orientation === "portrait") return standard;
  const required = estimatePdfTableWidth(columns, fontSize) + margin * 2;
  return Math.max(standard, Math.min(10000, Math.ceil(required)));
}

/** Pages wider than this are impractical to view or print; callers should warn. */
export const WIDE_PAGE_WARNING_PT = 1700;

/** Reports the custom page width a single-page layout would produce, so the UI can warn before generating. */
export function assessPdfPageWidth(columns: PdfColumnSample[], paper: "a4" | "letter", orientation: "auto" | PdfOrientation, fontSize: number, pageMargin: PdfPageMargin | undefined) {
  const margin = resolvePdfMargin(pageMargin);
  const resolved = resolvePdfOrientation(orientation, columns, paper, fontSize, margin);
  const pageWidth = orientation === "portrait" ? (paper === "letter" ? 612 : 595.28) : resolvePdfPageWidth(columns, paper, resolved, fontSize, margin);
  return { orientation: resolved, pageWidth, exceptionallyWide: pageWidth > WIDE_PAGE_WARNING_PT };
}
