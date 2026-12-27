import type { ProcessResult, ReportConfig } from "../types.ts";
import type { ReportModel } from "../report-model.ts";
import type { RowInput } from "jspdf-autotable";
import { formatCell } from "../format.ts";
import { formatRowNumber, pdfRowNumberColumnWidth } from "../row-number.ts";
import { formatMetric } from "../process.ts";
import { drawFooter } from "./footer.ts";
import { drawHeader, drawRunningHeader } from "./header.ts";
import { BRAND, brandAccent } from "./brand.ts";
import { hexToRgb } from "./colors.ts";
import { assertValidPdfArtifact } from "./artifact.ts";
import { registerPdfFonts } from "./fonts.ts";
import { buildTypeScale } from "./typography.ts";
import { createPdfLayout, planColumnBands, proportionalColumnWidths, resolvePdfMargin, resolvePdfOrientation, resolvePdfPageWidth, type PdfLayout } from "./layout.ts";
import { drawVisualsSection } from "./visuals.ts";

export type PdfProgressInfo = {
  percent: number;
  stage: "preparing" | "rendering" | "finalizing" | "validating" | "complete";
  detail?: string;
  processedRows?: number;
  totalRows?: number;
  pages?: number;
};

export type RenderPdfOptions = {
  signal?: AbortSignal;
  onProgress?: (progress: PdfProgressInfo) => void;
  generatedAt?: string;
  yieldBetweenChunks?: boolean;
};

export function createPdfAbortError(message = "PDF generation cancelled."): Error {
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

export function isPdfAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || error.message === "PDF generation cancelled.");
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw createPdfAbortError();
}

function yieldTick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

type PdfDoc = import("jspdf").jsPDF;
type PdfFont = "Lato" | "helvetica";
type RgbTuple = [number, number, number];

const WHITE_RGB: RgbTuple = [255, 255, 255];
const BODY_TEXT_RGB: RgbTuple = [40, 48, 58];
const BODY_BORDER_RGB: RgbTuple = [225, 231, 239];
const HEAD_BG_RGB: RgbTuple = [28, 55, 91];
const NO_BORDER_WIDTH = { top: 0, right: 0, bottom: 0, left: 0 };
const INDEX_BORDER_WIDTH = { top: 0, right: 0.35, bottom: 0, left: 0 };
const TOTAL_BORDER_WIDTH = { top: 0, right: 0.25, bottom: 0.4, left: 0.25 };
const CHUNK_THRESHOLD = 450;
const CHUNK_SIZE = 400;

/** Breathing room reserved above the footer rule so the last data row never
 *  sits hard against the bottom hairline. */
const FOOTER_GAP = 12;

type Flow = {
  doc: PdfDoc;
  report: ReportConfig;
  font: PdfFont;
  pageWidth: number;
  pageHeight: number;
  layout: PdfLayout;
  headerOn: boolean;
  repeatFullHeader: boolean;
  recordCount: number;
  y: number;
  pageTop: number;
};

/**
 * Plain continuation pages (no header block) start content at the page's
 * uniform padding, identical to the left/right/bottom insets.
 */
function plainPageTop(layout: PdfLayout): number {
  return layout.marginX;
}

function flowLimit(flow: Flow): number {
  return flow.pageHeight - flow.layout.bottom - FOOTER_GAP;
}

function continuationTop(flow: Flow): number {
  if (flow.repeatFullHeader) {
    return drawHeader(flow.doc, flow.report, flow.pageWidth, true, flow.font, flow.layout.marginX, flow.recordCount);
  }
  if (flow.headerOn) return drawRunningHeader(flow.doc, flow.report, flow.pageWidth, flow.font, flow.layout.marginX);
  return plainPageTop(flow.layout);
}

function flowNewPage(flow: Flow) {
  flow.doc.addPage();
  flow.y = continuationTop(flow);
  flow.pageTop = flow.y;
}

function flowEnsure(flow: Flow, height: number) {
  if (flow.y + height > flowLimit(flow) && flow.y > flow.pageTop) flowNewPage(flow);
}

function flowGap(flow: Flow, gap: number) {
  if (flow.y > flow.pageTop) flow.y += gap;
}

function sectionEnabled(model: ReportModel | undefined, kind: ReportModel["sections"][number]["kind"], fallback: boolean): boolean {
  return model ? model.sections.some((section) => section.kind === kind && section.enabled) : fallback;
}

function estimateColumnWeight(result: ProcessResult, column: (typeof result.included)[number]): number {
  const sampleCount = Math.min(120, result.rows.length);
  const lengths: number[] = [];
  for (let i = 0; i < sampleCount; i += 1) {
    const formatted = formatCell(result.rows[i]!.cells[column.id] ?? null, column);
    if (formatted) lengths.push(formatted.length);
  }
  lengths.sort((a, b) => a - b);
  const p85 = lengths.length ? lengths[Math.floor((lengths.length - 1) * 0.85)] ?? 0 : 0;
  return Math.max(9, Math.min(36, Math.max(column.name.length, p85)));
}

type RowMeta =
  | { kind: "group" }
  | { kind: "separator" }
  | { kind: "row"; n: number }
  | { kind: "total"; variant: "sub" | "grand"; label: string };

/** Height reserved at the top of a total block for its label band (points). */
const TOTAL_LABEL_BAND = 17;

function mixWithWhite(rgb: RgbTuple, amount: number): RgbTuple {
  return [
    Math.round(rgb[0] + (255 - rgb[0]) * amount),
    Math.round(rgb[1] + (255 - rgb[1]) * amount),
    Math.round(rgb[2] + (255 - rgb[2]) * amount),
  ];
}

function buildTableBody(
  result: ProcessResult,
  report: ReportConfig,
  model: ReportModel | undefined,
  columns: (typeof result.included),
  showIndex: boolean,
  baseFontSize: number,
  palette: {
    groupBg: RgbTuple;
    groupFg: RgbTuple;
    totalBg: RgbTuple;
    totalFg: RgbTuple;
    grandBg: RgbTuple;
    borderColor: RgbTuple;
    subFill: RgbTuple;
    grandFill: RgbTuple;
  },
): { body: RowInput[]; meta: RowMeta[]; totalDataRows: number } {
  const modelRows = model?.rows?.length ? new Map(model.rows.map((row) => [row.id, row.cells])) : null;
  const view = model?.view ?? result.view;
  const colCount = columns.length;
  const headLength = colCount + (showIndex ? 1 : 0);
  const body: RowInput[] = new Array(view.length);
  const meta: RowMeta[] = new Array(view.length);
  let totalDataRows = 0;

  const groupStyles = {
    fillColor: palette.groupBg,
    textColor: palette.groupFg,
    fontStyle: "bold" as const,
    halign: "left" as const,
  };
  const separatorStyles = {
    fillColor: WHITE_RGB,
    lineWidth: 0,
    cellPadding: 0,
    minCellHeight: 9,
  };
  const totalPadding = { top: TOTAL_LABEL_BAND + 2, right: 5, bottom: 4, left: 5 };
  const totalMinHeight = TOTAL_LABEL_BAND + Math.round(baseFontSize * 1.2) + 8;

  for (let i = 0; i < view.length; i += 1) {
    const item = view[i]!;
    if (item.kind === "group") {
      meta[i] = { kind: "group" };
      body[i] = [{
        content: `${"  ".repeat(item.depth)}${item.label}  (${item.count.toLocaleString("en-US")})`,
        colSpan: headLength,
        styles: groupStyles,
      }];
      continue;
    }

    if (item.kind === "separator") {
      // Structural breathing space between sibling groups: no fill, no borders.
      meta[i] = { kind: "separator" };
      body[i] = [{
        content: "",
        colSpan: headLength,
        styles: separatorStyles,
      }];
      continue;
    }

    if (item.kind === "total") {
      // ONE indivisible table row. The label band is painted into the top of
      // the row after all cells are drawn (see didDrawCell), so a label can
      // never be stranded on a different page from its values.
      meta[i] = { kind: "total", variant: item.variant, label: item.label };
      const fillColor = item.variant === "grand" ? palette.grandFill : palette.subFill;
      const makeTotalStyle = (halign: "left" | "center" | "right") => ({
        fillColor,
        textColor: palette.totalFg,
        fontStyle: "bold" as const,
        halign,
        valign: "bottom" as const,
        cellPadding: totalPadding,
        minCellHeight: totalMinHeight,
        lineWidth: TOTAL_BORDER_WIDTH,
        lineColor: palette.borderColor,
      });
      const totalStyles = {
        left: makeTotalStyle("left"),
        center: makeTotalStyle("center"),
        right: makeTotalStyle("right"),
      };
      const valueRow: RowInput = new Array(headLength);
      let colOffset = 0;
      if (showIndex) {
        valueRow[0] = { content: "", styles: totalStyles.right };
        colOffset = 1;
      }
      const metricByColId = new Map(item.metrics.map((entry) => [entry.columnId, entry] as const));
      for (let c = 0; c < colCount; c += 1) {
        const column = columns[c]!;
        const metric = metricByColId.get(column.id);
        valueRow[colOffset + c] = {
          content: metric ? formatMetric(metric, result.columns) : "",
          styles: totalStyles[column.align],
        };
      }
      body[i] = valueRow;
      continue;
    }

    totalDataRows += 1;
    meta[i] = { kind: "row", n: item.n };
    const preformatted = modelRows?.get(item.row.id);
    const rawCells = item.row.cells;
    const cells: RowInput = new Array(headLength);
    let colOffset = 0;
    if (showIndex) {
      cells[0] = formatRowNumber(item.n);
      colOffset = 1;
    }
    for (let c = 0; c < colCount; c += 1) {
      const column = columns[c]!;
      cells[colOffset + c] = preformatted
        ? (preformatted[column.id] ?? formatCell(rawCells[column.id] ?? null, column))
        : formatCell(rawCells[column.id] ?? null, column);
    }
    body[i] = cells;
  }

  return { body, meta, totalDataRows };
}

type CapturedHeadCell = {
  x: number;
  width: number;
  height: number;
  text: string[];
  halign: "left" | "center" | "right";
  fontSize: number;
  padLeft: number;
  padRight: number;
};

function resolveCellPad(padding: unknown, side: "left" | "right"): number {
  if (typeof padding === "number") return padding;
  if (Array.isArray(padding)) {
    return side === "left" ? Number(padding[3] ?? padding[1] ?? 4.5) : Number(padding[1] ?? padding[3] ?? 4.5);
  }
  const obj = padding as Record<string, number> | undefined;
  return Number((side === "left" ? obj?.left : obj?.right) ?? obj?.horizontal ?? 4.5);
}

function drawRepeatedTableHead(
  doc: PdfDoc,
  headCells: CapturedHeadCell[],
  topY: number,
  height: number,
  font: PdfFont,
) {
  if (!headCells.length || height <= 0) return;
  const first = headCells[0]!;
  const last = headCells[headCells.length - 1]!;
  const totalWidth = last.x + last.width - first.x;
  doc.setFillColor(...HEAD_BG_RGB);
  doc.setDrawColor(...HEAD_BG_RGB);
  doc.setLineWidth(0.35);
  doc.rect(first.x, topY, totalWidth, height, "FD");

  const fontSize = first.fontSize;
  doc.setFont(font, "bold");
  doc.setFontSize(fontSize);
  doc.setTextColor(...WHITE_RGB);
  const lineHeight = fontSize * 1.15;

  for (let i = 0; i < headCells.length; i += 1) {
    const cell = headCells[i]!;
    if (i > 0) {
      doc.setDrawColor(...HEAD_BG_RGB);
      doc.line(cell.x, topY, cell.x, topY + height);
    }
    const lines = cell.text;
    if (!lines.length) continue;
    const totalTextHeight = lines.length * lineHeight;
    const startBaseline = topY + (height - totalTextHeight) / 2 + fontSize * 0.85;
    const textX = cell.halign === "right"
      ? cell.x + cell.width - cell.padRight
      : cell.halign === "center"
        ? cell.x + cell.width / 2
        : cell.x + cell.padLeft;
    const alignOpt = cell.halign === "left" ? undefined : { align: cell.halign };
    for (let li = 0; li < lines.length; li += 1) {
      doc.text(lines[li]!, textX, startBaseline + li * lineHeight, alignOpt);
    }
  }
}

type PdfLinkTarget = { kind: "url" | "email" | "phone"; href: string };

/** Conservative whole-cell link detection; numeric identifiers are never treated as phone numbers. */
export function detectSafePdfLink(value: string): PdfLinkTarget | null {
  const text = value.trim();
  if (!text || text.length > 2048 || /\n/.test(text)) return null;
  if (/^(?:https?:\/\/|www\.)/i.test(text)) {
    try { const parsed = new URL(/^www\./i.test(text) ? `https://${text}` : text);
      if ((parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.hostname.includes(".") && !parsed.username && !parsed.password) return { kind: "url", href: parsed.toString() };
    } catch { return null; }
  }
  if (/^[A-Z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i.test(text)) return { kind: "email", href: `mailto:${text}` };
  const digits = text.replace(/\D/g, "");
  if (digits.length >= 7 && digits.length <= 15 && /^[+()\d .-]+$/.test(text) && /[+() .]/.test(text) && !/^0+$/.test(digits)) return { kind: "phone", href: `tel:${text.replace(/[^+\d]/g, "")}` };
  return null;
}

export type RenderedPdf = {
  blob: Blob;
  pages: number;
  pageWidth: number;
  pageHeight: number;
  orientation: "portrait" | "landscape";
  /** Number of horizontal column sections when the "sections" wide layout was used. */
  columnSections: number;
};

export type RenderedPdfBuffer = {
  buffer: ArrayBuffer;
  pages: number;
  pageWidth: number;
  pageHeight: number;
  orientation: "portrait" | "landscape";
  /** Number of horizontal column sections when the "sections" wide layout was used. */
  columnSections: number;
};

export async function renderPdf(result: ProcessResult, report: ReportConfig, model?: ReportModel, options?: RenderPdfOptions): Promise<Blob> {
  return (await renderPdfDocument(result, report, model, options)).blob;
}

export async function renderPdfDocument(result: ProcessResult, report: ReportConfig, model?: ReportModel, options?: RenderPdfOptions): Promise<RenderedPdf> {
  const { buffer, ...meta } = await renderPdfBuffer(result, report, model, options);
  return { blob: new Blob([buffer], { type: "application/pdf" }), ...meta };
}

export async function renderPdfBuffer(result: ProcessResult, report: ReportConfig, model?: ReportModel, options?: RenderPdfOptions): Promise<RenderedPdfBuffer> {
  const signal = options?.signal;
  const onProgress = options?.onProgress;
  assertNotAborted(signal);
  if (!result.included.length) throw new Error("Cannot generate a PDF because no columns are included.");
  if (!result.rows.length) throw new Error("Cannot generate a PDF because the current dataset contains no records.");

  const totalRows = result.rows.length;
  onProgress?.({ percent: 4, stage: "preparing", detail: "Sizing columns and layout…", processedRows: 0, totalRows });

  const includedById = new Map(result.included.map((column) => [column.id, column] as const));
  const columns = (model?.columns?.length
    ? model.columns.map((item) => includedById.get(item.id)).filter((column): column is (typeof result.included)[number] => Boolean(column))
    : result.included);
  const sampleLimit = Math.min(100, result.rows.length);
  const sampleColumns = columns.map((column) => {
    const values: string[] = new Array(sampleLimit);
    for (let i = 0; i < sampleLimit; i += 1) {
      values[i] = formatCell(result.rows[i]!.cells[column.id] ?? null, column);
    }
    return { name: column.name, values };
  });
  // One shared margin calculation (also used by the in-app preview and layout).
  const margin = resolvePdfMargin(report.pageMargin);
  const orientation = resolvePdfOrientation(report.orientation, sampleColumns, report.paper, report.fontSize, margin);
  // Wide datasets automatically use a custom-width page; no user-facing layout switch.
  const sectioned = false;
  const standardWidth = report.paper === "letter" ? (orientation === "landscape" ? 792 : 612) : (orientation === "landscape" ? 841.89 : 595.28);
  const pageWidth = sectioned || report.orientation === "portrait"
    ? (report.orientation === "portrait" ? (report.paper === "letter" ? 612 : 595.28) : standardWidth)
    : resolvePdfPageWidth(sampleColumns, report.paper, orientation, report.fontSize, margin);
  const standardHeight = report.paper === "letter" ? 612 : 595.28;
  const pageHeight = orientation === "portrait" ? (report.paper === "letter" ? 792 : 841.89) : standardHeight;
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  assertNotAborted(signal);

  const doc = new jsPDF({ orientation, unit: "pt", format: [pageWidth, pageHeight], compress: true });
  const embeddedFonts = await registerPdfFonts(doc);
  assertNotAborted(signal);

  const font: PdfFont = embeddedFonts ? "Lato" : "helvetica";
  const actualPageWidth = doc.internal.pageSize.getWidth();
  const actualPageHeight = doc.internal.pageSize.getHeight();

  doc.setProperties({
    title: model?.metadata.title || report.title.trim() || "Data report",
    subject: (report.brandingDescription || "").slice(0, 60),
    author: report.organizationName.trim() || "DocBit",
    creator: "DocBit",
    keywords: `data report, analytics, DocBit, ${model?.templateId ?? "custom"}`,
  });

  const headerOn = sectionEnabled(model, "header", report.includeHeader);
  const repeatFullHeader = headerOn && (report.headerPages ?? "first") === "all";
  const layout = createPdfLayout(pageWidth, pageHeight, report, 0);
  const flow: Flow = {
    doc, report, font, pageWidth, pageHeight, layout, headerOn, repeatFullHeader,
    recordCount: totalRows, y: 0, pageTop: 0,
  };

  flow.y = headerOn
    ? drawHeader(doc, report, actualPageWidth, true, font, layout.marginX, totalRows)
    : plainPageTop(layout);
  flow.pageTop = flow.y;

  // Report metadata cards are the only KPI-like summary; no separate KPI band.
  const scale = buildTypeScale(report.fontSize);
  const showIndex = report.rowNumbers;
  // Render enabled visual analytics before the table when configured.
  const hasVisuals = (report.visuals ?? []).some((visual) => visual.enabled);
  const visualsPosition = report.visualsPosition ?? "before_table";
  const visualFlow = {
    get y() { return flow.y; },
    set y(value: number) { flow.y = value; },
    get pageTop() { return flow.pageTop; },
    limit: flowLimit(flow),
    newPage: () => flowNewPage(flow),
  };

  if (hasVisuals && visualsPosition === "before_table") {
    flowGap(flow, 4);
    flow.y = drawVisualsSection(doc, report, result.rows, result.included, layout.marginX, layout.contentWidth, font, visualFlow);
    if (flow.y + 100 > flowLimit(flow)) {
      flowNewPage(flow);
    } else {
      flowGap(flow, 6);
    }
  }

  if (report.showRecordCount) {
    flowGap(flow, 2);
    flowEnsure(flow, 18);
    doc.setFont(font, "normal");
    doc.setFontSize(scale.base);
    doc.setTextColor(...BRAND.slate);
    doc.text(`${totalRows.toLocaleString("en-US")} records`, layout.marginX, flow.y + scale.base * 0.85);
    flow.y += Math.round(scale.base * 1.9);
  }

  const tableFontSize = scale.base;
  const view = model?.view ?? result.view;
  let maxRowNumber = 0;
  for (let i = 0; i < view.length; i += 1) {
    const item = view[i]!;
    if (item.kind === "row" && item.n > maxRowNumber) maxRowNumber = item.n;
  }
  const cellPadding = report.density === "compact" ? 3.1 : 4.8;
  const indexWidth = showIndex ? pdfRowNumberColumnWidth(maxRowNumber, tableFontSize, cellPadding) : 0;

  // Very wide tables can be split into column sections on standard paper. The
  // first (identifier) column repeats in each section; record order is shared.
  const bands: (typeof columns)[] = sectioned
    ? planColumnBands(columns, layout.contentWidth - indexWidth)
    : [columns];

  const continuationMarginTop = repeatFullHeader
    ? flow.pageTop
    : headerOn
      ? Math.min(30, layout.marginX) + 28 + Math.round(scale.base * 1.4)
      : plainPageTop(layout);

  // Precompute palette once per PDF render instead of hex parsing on every cell/row.
  const totalBg = hexToRgb(report.totalBg) as RgbTuple;
  const totalFg = hexToRgb(report.totalFg) as RgbTuple;
  const grandBg = hexToRgb(report.grandBg) as RgbTuple;
  const grandFg = hexToRgb(report.grandFg) as RgbTuple;
  const palette = {
    groupBg: hexToRgb(report.groupBg) as RgbTuple,
    groupFg: hexToRgb(report.groupFg) as RgbTuple,
    totalBg,
    totalFg,
    grandBg,
    borderColor: hexToRgb(report.borderColor) as RgbTuple,
    subFill: mixWithWhite(totalBg, 0.9),
    grandFill: mixWithWhite(grandBg, 0.88),
  };
  const bandBg = hexToRgb(report.bandBg) as RgbTuple;
  const baseCellStyles = {
    font,
    fontSize: tableFontSize,
    cellPadding,
    overflow: report.wrap ? ("linebreak" as const) : ("ellipsize" as const),
    textColor: BODY_TEXT_RGB,
    lineColor: BODY_BORDER_RGB,
    lineWidth: report.border ? 0.35 : 0,
    valign: "middle" as const,
    minCellHeight: report.density === "compact" ? 15 : 18,
  };
  const baseHeadStyles = {
    font,
    fillColor: HEAD_BG_RGB,
    textColor: WHITE_RGB,
    fontStyle: "bold" as const,
    lineColor: HEAD_BG_RGB,
    lineWidth: 0.35,
    cellPadding: report.density === "compact" ? 4.5 : 6.5,
  };

  onProgress?.({ percent: 10, stage: "rendering", detail: "Formatting table rows…", processedRows: 0, totalRows, pages: 1 });

  const drawTableBand = async (bandColumns: typeof columns, initialStartY: number, bandIndex: number) => {
    const tableColumns = [...(showIndex ? [null] : []), ...bandColumns];
    const linkColOffset = showIndex ? 1 : 0;
    const linkEligible = bandColumns.map((column) => column.type === "text" || column.type === "mixed");
    const weights = bandColumns.map((column) => estimateColumnWeight(result, column));
    const dataWidths = proportionalColumnWidths(weights, layout.contentWidth - indexWidth);
    const cellWidths = showIndex ? [indexWidth, ...dataWidths] : dataWidths;
    const head = [[...(showIndex ? ["#"] : []), ...bandColumns.map((column) => column.name)]];

    const { body, meta, totalDataRows } = buildTableBody(result, report, model, bandColumns, showIndex, tableFontSize, palette);
    const lastColumnIndex = tableColumns.length - 1;
    const rowPage = new Int32Array(meta.length);

    const dataOverflow = report.wrap ? ("linebreak" as const) : ("ellipsize" as const);
    const columnStyles = Object.fromEntries(cellWidths.map((cellWidth, index) => {
      const column = tableColumns[index];
      return [index, {
        cellWidth,
        halign: showIndex && index === 0 ? ("right" as const) : column?.align ?? ("left" as const),
        overflow: showIndex && index === 0 ? ("ellipsize" as const) : dataOverflow,
      }];
    }));

    const headCells: CapturedHeadCell[] = [];
    let capturedHeadHeight = 0;

    const drawContinuationHeader = () => {
      if (repeatFullHeader) {
        return drawHeader(doc, report, actualPageWidth, true, font, layout.marginX, totalRows);
      }
      if (headerOn) {
        return drawRunningHeader(doc, report, pageWidth, font, layout.marginX);
      }
      return plainPageTop(layout);
    };

    const chunkSize = body.length > CHUNK_THRESHOLD ? CHUNK_SIZE : body.length;
    let currentStartY = initialStartY;
    let processedDataRows = 0;

    for (let offset = 0; offset < body.length; offset += chunkSize) {
      assertNotAborted(signal);
      const isFirstChunk = offset === 0;
      const end = Math.min(body.length, offset + chunkSize);
      const chunkBody = chunkSize === body.length ? body : body.slice(offset, end);
      const chunkStartPage = doc.getNumberOfPages();
      let chunkProcessedRows = 0;

      autoTable(doc, {
        head: isFirstChunk ? head : [],
        body: chunkBody,
        startY: currentStartY,
        margin: {
          top: isFirstChunk ? (hasVisuals ? continuationMarginTop : initialStartY) : continuationMarginTop,
          right: layout.marginX,
          bottom: layout.bottom + FOOTER_GAP,
          left: layout.marginX,
        },
        showHead: isFirstChunk ? (report.repeatHeader ? "everyPage" : "firstPage") : "never",
        rowPageBreak: "avoid",
        styles: baseCellStyles,
        headStyles: baseHeadStyles,
        columnStyles,
        didParseCell: (data) => {
          if (data.section === "body") {
            const info = meta[offset + data.row.index];
            if (info?.kind === "row") {
              data.cell.styles.fillColor = report.band && info.n % 2 === 0 ? bandBg : WHITE_RGB;
            }
            if (!showIndex || data.column.index !== 0 || info?.kind !== "row") return;
            data.cell.styles.fillColor = BRAND.mist;
            data.cell.styles.textColor = BRAND.slate;
            data.cell.styles.halign = "right";
            data.cell.styles.lineWidth = INDEX_BORDER_WIDTH;
            data.cell.styles.lineColor = BODY_BORDER_RGB;
            return;
          }
          if (showIndex && data.column.index === 0 && data.section === "head") {
            data.cell.styles.halign = "right";
          }
        },
        willDrawCell: (data) => {
          if (data.section !== "body") return;
          const globalIndex = offset + data.row.index;
          rowPage[globalIndex] = data.pageNumber;
          if (meta[globalIndex]?.kind === "separator" && globalIndex > 0 && rowPage[globalIndex - 1] !== data.pageNumber) {
            data.row.height = 0;
            data.cell.height = 0;
            return false;
          }
        },
        didDrawCell: (data) => {
          if (data.section === "head") {
            if (isFirstChunk && data.row.index === 0 && headCells.length < tableColumns.length) {
              const rawText = data.cell.text;
              const lines = Array.isArray(rawText) ? rawText.map(String) : [String(rawText ?? "")];
              capturedHeadHeight = Math.max(capturedHeadHeight, data.cell.height);
              headCells[data.column.index] = {
                x: data.cell.x,
                width: data.cell.width,
                height: data.cell.height,
                text: lines,
                halign: (data.cell.styles.halign ?? "left") as "left" | "center" | "right",
                fontSize: Number(data.cell.styles.fontSize ?? tableFontSize),
                padLeft: resolveCellPad(data.cell.styles.cellPadding, "left"),
                padRight: resolveCellPad(data.cell.styles.cellPadding, "right"),
              };
            }
            return;
          }
          if (data.section !== "body") return;
          const globalIndex = offset + data.row.index;
          const info = meta[globalIndex];
          if (info?.kind === "total" && data.column.index === lastColumnIndex) {
            // Paint the label band over the full row width, after every cell fill.
            const left = layout.marginX;
            const width = data.cell.x + data.cell.width - left;
            const bandFill = info.variant === "grand" ? grandBg : totalBg;
            const bandText = info.variant === "grand" ? grandFg : totalFg;
            doc.setFillColor(...bandFill);
            doc.rect(left, data.cell.y, width, TOTAL_LABEL_BAND, "F");
            doc.setFont(font, "bold");
            doc.setFontSize(tableFontSize);
            doc.setTextColor(...bandText);
            const text = String(doc.splitTextToSize(info.label, Math.max(20, width - 12))[0] ?? "");
            doc.text(text, left + 6, data.cell.y + TOTAL_LABEL_BAND / 2 + tableFontSize * 0.34);
            return;
          }
          if (info?.kind !== "row") return;
          if (data.column.index === lastColumnIndex) chunkProcessedRows += 1;
          const dataColIndex = data.column.index - linkColOffset;
          if (dataColIndex < 0 || !linkEligible[dataColIndex]) return;

          const rawText = data.cell.text;
          let lines: string[];
          let joinedTight: string;
          if (Array.isArray(rawText)) {
            const len = rawText.length;
            if (len === 0) return;
            lines = len === 1 ? [String(rawText[0] ?? "")] : rawText.map(String);
            joinedTight = len === 1 ? lines[0]! : lines.join("");
          } else {
            const str = String(rawText ?? "");
            if (!str) return;
            lines = [str];
            joinedTight = str;
          }

          if (
            joinedTight.length < 4 ||
            (!joinedTight.includes(".") && !joinedTight.includes("@") && !joinedTight.includes(" ") && !joinedTight.includes("+") && !joinedTight.includes("("))
          ) {
            return;
          }
          const target = detectSafePdfLink(joinedTight) ?? (lines.length > 1 ? detectSafePdfLink(lines.join(" ")) : null);
          if (!target) return;

          const padding = data.cell.styles.cellPadding;
          const leftPad = resolveCellPad(padding, "left");
          const rightPad = resolveCellPad(padding, "right");
          const fontSize = Number(data.cell.styles.fontSize ?? tableFontSize);
          const lineHeight = fontSize * 1.18;
          const totalTextHeight = lines.length * lineHeight;
          const firstBaseline = data.cell.y + (data.cell.height - totalTextHeight) / 2 + fontSize * 0.88;
          doc.setFont(data.cell.styles.font ?? font, data.cell.styles.fontStyle === "bold" ? "bold" : "normal");
          doc.setFontSize(fontSize);
          const available = Math.max(0, data.cell.width - leftPad - rightPad);
          const align = data.cell.styles.halign ?? "left";
          for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
            const line = lines[lineIndex]!;
            const textWidth = doc.getTextWidth(line);
            const textX = align === "right"
              ? data.cell.x + data.cell.width - rightPad - textWidth
              : align === "center"
                ? data.cell.x + (data.cell.width - textWidth) / 2
                : data.cell.x + leftPad;
            const textY = firstBaseline + lineIndex * lineHeight - fontSize * 0.82;
            if (textWidth > 0 && textWidth <= available + 1) doc.link(textX, textY, textWidth, lineHeight, { url: target.href });
          }
        },
        willDrawPage: (data) => {
          if (isFirstChunk) {
            if (data.pageNumber > 1) {
              const nextTop = drawContinuationHeader();
              if (data.cursor) data.cursor.y = nextTop;
            }
            return;
          }
          if (data.pageNumber > chunkStartPage) {
            let nextTop = drawContinuationHeader();
            if (report.repeatHeader && headCells.length > 0 && capturedHeadHeight > 0) {
              drawRepeatedTableHead(doc, headCells, nextTop, capturedHeadHeight, font);
              nextTop += capturedHeadHeight;
            }
            if (data.cursor) data.cursor.y = nextTop;
          }
        },
      });

      const lastAutoTable = (doc as PdfDoc & { lastAutoTable?: { finalY?: number } }).lastAutoTable;
      currentStartY = lastAutoTable?.finalY ?? currentStartY;
      processedDataRows += chunkProcessedRows || Math.max(0, end - offset);
      const renderedRows = Math.min(totalRows, processedDataRows);
      const bandFraction = (bandIndex + end / Math.max(1, body.length)) / bands.length;
      const percent = Math.min(86, Math.round(12 + bandFraction * 74));
      onProgress?.({
        percent,
        stage: "rendering",
        detail: `Rendering rows (${renderedRows.toLocaleString("en-US")} of ${totalRows.toLocaleString("en-US")})…`,
        processedRows: renderedRows,
        totalRows,
        pages: doc.getNumberOfPages(),
      });
      if (end < body.length && options?.yieldBetweenChunks) {
        await yieldTick();
      }
    }
    void totalDataRows;
  };

  for (let bandIndex = 0; bandIndex < bands.length; bandIndex += 1) {
    assertNotAborted(signal);
    const bandColumns = bands[bandIndex]!;
    if (bandIndex > 0) {
      // Each column section starts on a fresh page with the usual header treatment.
      flowNewPage(flow);
    }
    await drawTableBand(bandColumns, flow.y, bandIndex);
    const lastAutoTable = (doc as PdfDoc & { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    if (doc.getNumberOfPages() > 1) flow.pageTop = continuationMarginTop;
    flow.y = Math.max(flow.pageTop, (lastAutoTable?.finalY ?? flow.y) + 12);
  }

  assertNotAborted(signal);
  if (hasVisuals && visualsPosition === "after_table") {
    doc.setPage(doc.getNumberOfPages());
    flowGap(flow, 8);
    flow.y = drawVisualsSection(doc, report, result.rows, result.included, layout.marginX, layout.contentWidth, font, visualFlow);
  }

  const pages = doc.getNumberOfPages();
  const generatedAt = options?.generatedAt ?? model?.metadata.generatedAt;
  onProgress?.({ percent: 88, stage: "finalizing", detail: `Adding footers to ${pages.toLocaleString("en-US")} pages…`, processedRows: totalRows, totalRows, pages });

  for (let page = 1; page <= pages; page += 1) {
    if (page % 50 === 0) {
      assertNotAborted(signal);
      onProgress?.({
        percent: Math.min(93, 88 + Math.round((page / pages) * 5)),
        stage: "finalizing",
        detail: `Finalizing page ${page.toLocaleString("en-US")} of ${pages.toLocaleString("en-US")}…`,
        processedRows: totalRows,
        totalRows,
        pages,
      });
    }
    doc.setPage(page);
    drawFooter(doc, report, actualPageWidth, actualPageHeight, page, pages, font, layout.marginX, generatedAt);
  }

  assertNotAborted(signal);
  onProgress?.({ percent: 95, stage: "validating", detail: "Compressing and verifying PDF…", processedRows: totalRows, totalRows, pages });
  const bytes = doc.output("arraybuffer");
  assertNotAborted(signal);
  assertValidPdfArtifact(new Uint8Array(bytes), pages);
  onProgress?.({ percent: 100, stage: "complete", detail: "PDF ready", processedRows: totalRows, totalRows, pages });

  return { buffer: bytes, pages, pageWidth: actualPageWidth, pageHeight: actualPageHeight, orientation, columnSections: bands.length };
}

export function validatePdfConfig(report: ReportConfig, result: ProcessResult): string[] {
  const warnings: string[] = [];
  if (!result.included.length) warnings.push("The report has no visible columns.");
  if (!result.rows.length) warnings.push("The report contains no records.");
  if (report.title.length > 120) warnings.push("The report title exceeds the 120-character limit.");
  if (report.subtitle.length > 600) warnings.push("The report subtitle exceeds the 600-character limit.");
  if (report.logoDataUrl && !/^data:image\/(png|jpeg);base64,/i.test(report.logoDataUrl)) warnings.push("The logo format may not render correctly.");
  if (result.rows.length > 50000) warnings.push("This is a large PDF. Generation may use substantial memory on mobile devices.");
  return warnings;
}
