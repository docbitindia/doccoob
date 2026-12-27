/**
 * AutoTable may advance jsPDF's physical page counter while rendering a table.
 * A subsequent editor-planned page break must not add a duplicate page when
 * the table renderer has already moved beyond the last planned page.
 */
export function shouldAddPlannedPdfPage(currentPhysicalPage: number, lastPlannedPhysicalPage: number): boolean {
  const current = Number.isFinite(currentPhysicalPage) ? Math.max(1, Math.floor(currentPhysicalPage)) : 1;
  const planned = Number.isFinite(lastPlannedPhysicalPage) ? Math.max(1, Math.floor(lastPlannedPhysicalPage)) : 1;
  return current <= planned;
}

/** Paint AutoTable continuation pages once, excluding its starting page. */
export function shouldPaintAutoTablePageBackground(currentPhysicalPage: number, tableStartPhysicalPage: number, alreadyPaintedPages: ReadonlySet<number>): boolean {
  // A non-finite page counter must never authorize drawing. In particular,
  // Infinity previously passed the `current > start` comparison and could
  // cause a page-decoration callback to run with an invalid physical page.
  if (!Number.isFinite(currentPhysicalPage) || !Number.isFinite(tableStartPhysicalPage)) return false;
  const current = Math.floor(currentPhysicalPage);
  const start = Math.floor(tableStartPhysicalPage);
  return current > start && current > 0 && !alreadyPaintedPages.has(current);
}


/** Split already-wrapped PDF text into page-sized line groups without losing order.
 * The caller remains responsible for checking the current y-position before each group.
 */
export function splitPdfLinesIntoPageChunks<T>(lines: readonly T[], maxLinesPerPage: number): T[][] {
  if (lines.length === 0) return [];
  const limit = Number.isFinite(maxLinesPerPage) ? Math.max(1, Math.floor(maxLinesPerPage)) : 1;
  const chunks: T[][] = [];
  for (let offset = 0; offset < lines.length; offset += limit) {
    chunks.push(lines.slice(offset, offset + limit));
  }
  return chunks;
}


export interface PdfImageCaptionPlacement {
  moveToNextPage: boolean;
  imageHeight: number;
}

/**
 * Keep an image with the beginning of its caption whenever possible. If the
 * combined block is taller than a printable page, scale the image down to
 * reserve room for a useful caption segment; remaining caption lines may flow
 * onto later pages.
 */
export function planPdfImageCaptionPlacement(
  imageHeight: number,
  captionLineCount: number,
  remainingPageHeight: number,
  printablePageHeight: number,
  hasPriorPageContent: boolean,
  lineHeight = 4.5,
  imageCaptionGap = 4,
  trailingGap = 8,
): PdfImageCaptionPlacement {
  const pageHeight = Number.isFinite(printablePageHeight) ? Math.max(1, printablePageHeight) : 1;
  const safeImageHeight = Number.isFinite(imageHeight) ? Math.max(0, imageHeight) : 0;
  const safeLineHeight = Number.isFinite(lineHeight) ? Math.max(0.1, lineHeight) : 4.5;
  const safeCaptionLines = Number.isFinite(captionLineCount) ? Math.max(0, Math.floor(captionLineCount)) : 0;
  const captionHeight = safeCaptionLines * safeLineHeight;
  const groupHeight = safeImageHeight + (safeCaptionLines ? imageCaptionGap + captionHeight : 0) + trailingGap;
  const remaining = Number.isFinite(remainingPageHeight) ? Math.max(0, remainingPageHeight) : 0;
  const moveToNextPage = hasPriorPageContent && groupHeight > remaining;

  if (groupHeight <= pageHeight) return { moveToNextPage, imageHeight: safeImageHeight };

  // Reserve up to 35% of the page for caption text, but never more than the
  // caption actually needs. A very long caption continues normally afterward.
  const captionReserve = safeCaptionLines
    ? Math.min(captionHeight, Math.max(safeLineHeight, pageHeight * 0.35))
    : 0;
  const availableForImage = Math.max(1, pageHeight - captionReserve - (safeCaptionLines ? imageCaptionGap : 0) - trailingGap);
  return { moveToNextPage, imageHeight: Math.min(safeImageHeight, availableForImage) };
}


export { parseDocumentTableText } from "../document-table.ts";
