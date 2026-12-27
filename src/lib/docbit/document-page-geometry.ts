import { paginateDocumentBlocks } from "./document-model.ts";
import type { DocumentBlock, DocumentPageSetup, PaginationOptions } from "./document-model.ts";

export type PageDimensionsMm = { width: number; height: number };
export type PrintablePageRectMm = { x: number; y: number; width: number; height: number; right: number; bottom: number };

/**
 * Single source of truth for the printable content rectangle.
 * Header/footer reservations are included only when those regions are enabled,
 * matching both the editor pagination budget and the PDF renderer's flow bounds.
 */
export function getPrintablePageRectMm(
  setup: DocumentPageSetup,
  dimensions: PageDimensionsMm,
): PrintablePageRectMm {
  const finite = (value: number, fallback = 0) => Number.isFinite(value) ? value : fallback;
  const pageWidth = Math.max(10, finite(dimensions.width, 210));
  const pageHeight = Math.max(10, finite(dimensions.height, 297));
  const left = Math.max(0, finite(setup.marginsMm.left));
  const rightMargin = Math.max(0, finite(setup.marginsMm.right));
  const topMargin = Math.max(0, finite(setup.marginsMm.top));
  const bottomMargin = Math.max(0, finite(setup.marginsMm.bottom));
  const header = setup.header.enabled ? Math.max(0, finite(setup.header.heightMm)) : 0;
  const footer = setup.footer.enabled ? Math.max(0, finite(setup.footer.heightMm)) : 0;
  const x = Math.min(pageWidth - 5, left);
  const y = Math.min(pageHeight - 5, topMargin + header);
  const right = Math.max(x + 5, pageWidth - rightMargin);
  const bottom = Math.max(y + 5, pageHeight - bottomMargin - footer);
  return { x, y, width: right - x, height: bottom - y, right, bottom };
}

/**
 * Shared page-layout plan consumed by the editor preview and PDF export.
 * The plan owns the printable rectangle and the ordered page fragments; renderers
 * may draw blocks differently, but must not independently decide page ownership.
 */
export type DocumentLayoutPlan = {
  pageDimensions: PageDimensionsMm;
  printable: PrintablePageRectMm;
  pages: DocumentBlock[][];
};

export function createDocumentLayoutPlan(
  blocks: DocumentBlock[],
  setup: DocumentPageSetup,
  dimensions: PageDimensionsMm,
  options: PaginationOptions = {},
): DocumentLayoutPlan {
  const printable = getPrintablePageRectMm(setup, dimensions);
  const mmToPx = (mm: number) => mm * (96 / 25.4);
  const pages = paginateDocumentBlocks(blocks, {
    ...options,
    pageHeight: mmToPx(dimensions.height),
    pageWidth: mmToPx(printable.width),
    verticalPadding: mmToPx(printable.y + (dimensions.height - printable.bottom)),
  });
  return { pageDimensions: dimensions, printable, pages };
}

