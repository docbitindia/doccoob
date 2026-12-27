import { parseDocumentTableText, getDocumentTableColumnPercentages } from "./document-table.ts";
export type DocumentBlockType = "title" | "heading" | "paragraph" | "bullet" | "numbered" | "quote" | "divider" | "pagebreak" | "table" | "image" | "dataTable" | "container" | "section" | "row" | "columns";
export type DocumentAlignment = "left" | "center" | "right" | "justify";

export type InlineMark = "bold" | "italic" | "underline" | "strike";
export type InlineRun = { text: string; marks?: InlineMark[]; color?: string; highlight?: string; href?: string };

export type DocumentBlock = {
  id: string;
  type: DocumentBlockType;
  text: string;
  /** Preserve an intentionally empty page created by the page manager. */
  keepEmptyPage?: boolean;
  /** Optional page-relative placement. Flow remains the default. Coordinates are millimetres from the printable area's top-left. */
  position?: { mode: "flow" | "absolute"; xMm: number; yMm: number; widthMm?: number; heightMm?: number; zIndex?: number };
  fontSize?: number;
  color?: string;
  align?: DocumentAlignment;
  bold?: boolean;
  italic?: boolean;
  runs?: InlineRun[];
  imageSrc?: string;
  imageAlt?: string;
  imageCaption?: string;
  imageWidth?: number;
  imageNaturalWidth?: number;
  imageNaturalHeight?: number;
  imageFit?: "contain";
  imageAlign?: "left" | "center" | "right";
  /** Relative width weights for ordinary editable-table columns; omitted means automatic equal widths. */
  tableColumnWidths?: number[];
  /** Whether the first ordinary-table row is a repeating PDF header. Defaults to true. */
  tableHasHeader?: boolean;
  /** Hex fill colour for the ordinary-table header row. */
  tableHeaderFill?: string;
  /** Hex text colour for the ordinary-table header row. */
  tableHeaderTextColor?: string;
  /** Whether ordinary-table body rows use alternating background fills. Defaults to true. */
  tableStripedRows?: boolean;
  /** Cell padding in CSS pixels; omitted preserves the legacy renderer default. */
  tableCellPadding?: number;
  /** Vertical alignment for ordinary-table cells. */
  tableVerticalAlign?: "top" | "middle" | "bottom";
  /** Hex border colour for ordinary-table cells. */
  tableBorderColor?: string;
  /** Border width in CSS pixels; zero removes grid lines. */
  tableBorderWidth?: number;
  /** Allow exceptionally tall ordinary-table rows to split across PDF pages. Defaults to false. */
  tableAllowRowSplit?: boolean;
  /** Split oversized ordinary tables into horizontal page bands during PDF export. */
  tableHorizontalPageBreak?: boolean;
  /** Repeat the first ordinary-table column in each horizontal PDF band. */
  tableRepeatFirstColumn?: boolean;
  /** Column IDs selected from the active dataset for a live, data-bound table. */
  dataColumns?: string[];
  /** Ephemeral canvas-only row window for a page-fragmented live dataset table. */
  dataRowStart?: number;
  dataRowEnd?: number;
  dataFragmentIndex?: number;
  dataFragmentCount?: number;
  children?: DocumentBlock[];
  layout?: { width?: number; minHeight?: number; padding?: number; margin?: number; gap?: number; background?: string; borderColor?: string; borderWidth?: number; radius?: number; align?: "start" | "center" | "end" | "stretch"; columns?: number };
};

export type PaperPreset = "a3" | "a4" | "a5" | "letter" | "legal" | "tabloid" | "custom";
export type DocumentPageSetup = {
  paper: PaperPreset;
  orientation: "portrait" | "landscape";
  customWidthMm: number;
  customHeightMm: number;
  marginsMm: { top: number; right: number; bottom: number; left: number };
  bleedMm: number;
  showMargins: boolean;
  showBleed: boolean;
  showGrid: boolean;
  snapToGrid: boolean;
  gridMm: number;
  header: { enabled: boolean; text: string; heightMm: number; showOnFirstPage: boolean };
  footer: { enabled: boolean; text: string; heightMm: number; showOnFirstPage: boolean };
};

export const DEFAULT_PAGE_SETUP: DocumentPageSetup = {
  paper: "a4", orientation: "portrait", customWidthMm: 210, customHeightMm: 297,
  marginsMm: { top: 18, right: 18, bottom: 18, left: 18 }, bleedMm: 0,
  showMargins: true, showBleed: false, showGrid: false, snapToGrid: false, gridMm: 5,
  header: { enabled: false, text: "", heightMm: 10, showOnFirstPage: true },
  footer: { enabled: false, text: "", heightMm: 10, showOnFirstPage: true },
};

const PAPER_MM: Record<Exclude<PaperPreset, "custom">, [number, number]> = {
  a3: [297, 420], a4: [210, 297], a5: [148, 210], letter: [215.9, 279.4], legal: [215.9, 355.6], tabloid: [279.4, 431.8],
};

export function getPageDimensionsMm(setup: DocumentPageSetup): { width: number; height: number } {
  const [baseWidth, baseHeight] = setup.paper === "custom" ? [setup.customWidthMm, setup.customHeightMm] : PAPER_MM[setup.paper];
  const width = setup.orientation === "landscape" ? baseHeight : baseWidth;
  const height = setup.orientation === "landscape" ? baseWidth : baseHeight;
  return { width, height };
}

export function mmToCssPx(mm: number): number { return mm * (96 / 25.4); }
export function mmToPdfPt(mm: number): number { return mm * (72 / 25.4); }

export function normalizePageSetup(value: unknown): DocumentPageSetup {
  if (!value || typeof value !== "object") return structuredClone(DEFAULT_PAGE_SETUP);
  const raw = value as Record<string, unknown>;
  const margins = raw.marginsMm && typeof raw.marginsMm === "object" ? raw.marginsMm as Record<string, unknown> : {};
  const header = raw.header && typeof raw.header === "object" ? raw.header as Record<string, unknown> : {};
  const footer = raw.footer && typeof raw.footer === "object" ? raw.footer as Record<string, unknown> : {};
  const number = (v: unknown, fallback: number, min: number, max: number) => typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  const text = (v: unknown, fallback: string) => typeof v === "string" ? v.slice(0, 1000) : fallback;
  const bool = (v: unknown, fallback: boolean) => typeof v === "boolean" ? v : fallback;
  const paper = ["a3", "a4", "a5", "letter", "legal", "tabloid", "custom"].includes(raw.paper as string) ? raw.paper as PaperPreset : "a4";
  return {
    paper, orientation: raw.orientation === "landscape" ? "landscape" : "portrait",
    customWidthMm: number(raw.customWidthMm, 210, 50, 1000), customHeightMm: number(raw.customHeightMm, 297, 50, 1000),
    marginsMm: { top: number(margins.top, 18, 0, 100), right: number(margins.right, 18, 0, 100), bottom: number(margins.bottom, 18, 0, 100), left: number(margins.left, 18, 0, 100) },
    bleedMm: number(raw.bleedMm, 0, 0, 20), showMargins: bool(raw.showMargins, true), showBleed: bool(raw.showBleed, false),
    showGrid: bool(raw.showGrid, false), snapToGrid: bool(raw.snapToGrid, false), gridMm: number(raw.gridMm, 5, 1, 50),
    header: { enabled: bool(header.enabled, false), text: text(header.text, ""), heightMm: number(header.heightMm, 10, 3, 40), showOnFirstPage: bool(header.showOnFirstPage, true) },
    footer: { enabled: bool(footer.enabled, false), text: text(footer.text, ""), heightMm: number(footer.heightMm, 10, 3, 40), showOnFirstPage: bool(footer.showOnFirstPage, true) },
  };
}

/** Clamp page-relative absolute placement to the printable content rectangle. */
export function clampBlockPosition(position: { xMm: number; yMm: number; widthMm?: number; heightMm?: number }, area: { widthMm: number; heightMm: number }): { xMm: number; yMm: number; widthMm?: number; heightMm?: number } {
  const widthMm = position.widthMm === undefined ? undefined : Math.max(10, Math.min(area.widthMm, position.widthMm));
  const heightMm = position.heightMm === undefined ? undefined : Math.max(5, Math.min(area.heightMm, position.heightMm));
  return { xMm: Math.max(0, Math.min(Math.max(0, area.widthMm - (widthMm ?? 10)), position.xMm)), yMm: Math.max(0, Math.min(Math.max(0, area.heightMm - (heightMm ?? 5)), position.yMm)), ...(widthMm === undefined ? {} : { widthMm }), ...(heightMm === undefined ? {} : { heightMm }) };
}

/** Snap millimetre coordinates to the configured physical grid, then clamp to page bounds. */
export function snapBlockPosition(position: { xMm: number; yMm: number; widthMm?: number; heightMm?: number }, gridMm: number, area: { widthMm: number; heightMm: number }): { xMm: number; yMm: number; widthMm?: number; heightMm?: number } {
  const step = Number.isFinite(gridMm) ? Math.max(1, Math.min(50, gridMm)) : 5;
  return clampBlockPosition({ ...position, xMm: Math.round(position.xMm / step) * step, yMm: Math.round(position.yMm / step) * step }, area);
}

export function resolvePageVariables(template: string, page: number, totalPages: number, date = new Date()): string {
  return template.replace(/\{\{\s*(page_number|total_pages|current_date)\s*\}\}/g, (_match, key: string) => {
    if (key === "page_number") return String(page);
    if (key === "total_pages") return String(totalPages);
    return date.toLocaleDateString();
  });
}

export type DocumentPageRecord = {
  /** Stable identity for an explicitly managed content page. */
  id: string;
  /** The page-break block that starts this page; null for the first page. */
  boundaryBlockId: string | null;
  /** Top-level block IDs belonging to this page at save time. */
  blockIds: string[];
};

/** Absolute placement is intentionally limited to single-flow leaf blocks.
 * AutoTables and structural containers can span pages and need dedicated clipping
 * and fragmentation semantics before they can be safely positioned absolutely.
 */
export function supportsAbsoluteBlockPosition(type: DocumentBlockType): boolean {
  return ["title", "heading", "paragraph", "bullet", "numbered", "quote", "divider", "image"].includes(type);
}

export type DocumentPageEntity = {
  /** Stable identity for an explicitly managed content page. */
  id: string;
  /** The page-break block that starts this page; null for the first page. */
  boundaryBlockId: string | null;
  /** Canonical top-level content for this page. Nested blocks remain intact. */
  blocks: DocumentBlock[];
};

export type DocumentSnapshot = {
  version: 3;
  /** Canonical explicit page entities. Automatic overflow pages remain derived at layout time. */
  pageEntities: DocumentPageEntity[];
  /** Compatibility projection for older consumers; pageEntities is authoritative in v3. */
  pages?: DocumentPageRecord[];
  pageSetup: DocumentPageSetup;
  title: string;
  blocks: DocumentBlock[];
  selected: string;
  savedAt: number;
  cover?: { subtitle: string; date: string; accentColor: string; logoPlacement: "left" | "right" };
};

const BLOCK_TYPES = new Set<DocumentBlockType>(["title", "heading", "paragraph", "bullet", "numbered", "quote", "divider", "pagebreak", "table", "image", "dataTable", "container", "section", "row", "columns"]);
const ALIGNMENTS = new Set<DocumentAlignment>(["left", "center", "right", "justify"]);
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function createDocumentId(): string {
  return `b-${Math.random().toString(36).slice(2, 10)}`;
}

export function createDefaultDocument(): DocumentBlock[] {
  return [
    { id: createDocumentId(), type: "title", text: "Your document title", fontSize: 26, color: "#202938", bold: true },
    { id: createDocumentId(), type: "paragraph", text: "Start writing your document here. Select any text block to edit it directly, or insert new blocks from the panel on the left.", fontSize: 11, color: "#465264" },
    { id: createDocumentId(), type: "heading", text: "Introduction", fontSize: 17, color: "#273449", bold: true },
    { id: createDocumentId(), type: "paragraph", text: "Use DocBit to create polished documents with headings, paragraphs, lists, tables and more. Your document is designed on real pages and can be exported as a PDF.", fontSize: 11, color: "#465264" },
  ];
}

function normalizeBlock(value: unknown, depth = 0, budget: { count: number } = { count: 0 }, ids = new Set<string>()): DocumentBlock | null {
  if (depth > 8 || ++budget.count > 500) return null;
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== "string" || !candidate.id || typeof candidate.text !== "string" || typeof candidate.type !== "string" || !BLOCK_TYPES.has(candidate.type as DocumentBlockType)) return null;
  const id = candidate.id.slice(0, 100);
  if (!id || ids.has(id)) return null;
  ids.add(id);
  const block: DocumentBlock = { id, type: candidate.type as DocumentBlockType, text: candidate.text.slice(0, 100_000) };
  if (candidate.keepEmptyPage === true && candidate.type === "pagebreak") block.keepEmptyPage = true;
  if (candidate.position && typeof candidate.position === "object") {
    const pos = candidate.position as Record<string, unknown>;
    if (pos.mode === "flow" || (pos.mode === "absolute" && supportsAbsoluteBlockPosition(candidate.type as DocumentBlockType))) {
      const bounded = (v: unknown, fallback: number, max: number) => typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : fallback;
      block.position = { mode: pos.mode, xMm: bounded(pos.xMm, 0, 1000), yMm: bounded(pos.yMm, 0, 1500),
        ...(typeof pos.widthMm === "number" && Number.isFinite(pos.widthMm) ? { widthMm: bounded(pos.widthMm, 10, 1000) } : {}),
        ...(typeof pos.heightMm === "number" && Number.isFinite(pos.heightMm) ? { heightMm: bounded(pos.heightMm, 5, 1500) } : {}),
        ...(typeof pos.zIndex === "number" && Number.isFinite(pos.zIndex) ? { zIndex: Math.max(0, Math.min(100, Math.round(pos.zIndex))) } : {}) };
    }
  }
  if (typeof candidate.fontSize === "number" && Number.isFinite(candidate.fontSize)) block.fontSize = Math.min(48, Math.max(8, candidate.fontSize));
  if (typeof candidate.color === "string" && HEX_COLOR.test(candidate.color)) block.color = candidate.color;
  if (typeof candidate.align === "string" && ALIGNMENTS.has(candidate.align as DocumentAlignment)) block.align = candidate.align as DocumentAlignment;
  if (typeof candidate.bold === "boolean") block.bold = candidate.bold;
  if (typeof candidate.italic === "boolean") block.italic = candidate.italic;
  if (candidate.type === "image") {
    if (typeof candidate.imageSrc === "string" && isSafeImageDataUrl(candidate.imageSrc)) block.imageSrc = candidate.imageSrc;
    if (typeof candidate.imageAlt === "string") block.imageAlt = candidate.imageAlt.slice(0, 500);
    if (typeof candidate.imageCaption === "string") block.imageCaption = candidate.imageCaption.slice(0, 1000);
    if (typeof candidate.imageWidth === "number" && Number.isFinite(candidate.imageWidth)) block.imageWidth = clampImageWidth(candidate.imageWidth);
    if (typeof candidate.imageNaturalWidth === "number" && Number.isFinite(candidate.imageNaturalWidth)) block.imageNaturalWidth = Math.max(1, Math.min(20_000, candidate.imageNaturalWidth));
    if (typeof candidate.imageNaturalHeight === "number" && Number.isFinite(candidate.imageNaturalHeight)) block.imageNaturalHeight = Math.max(1, Math.min(20_000, candidate.imageNaturalHeight));
    if (candidate.imageFit === "contain") block.imageFit = candidate.imageFit;
    if (candidate.imageAlign === "left" || candidate.imageAlign === "center" || candidate.imageAlign === "right") block.imageAlign = candidate.imageAlign;
  }
  if (["container", "section", "row", "columns"].includes(candidate.type as string)) {
    if (Array.isArray(candidate.children) && candidate.children.length <= 100) {
      const children = candidate.children.map((child) => normalizeBlock(child, depth + 1, budget, ids));
      if (children.some((child) => child === null)) return null;
      block.children = children as DocumentBlock[];
    } else block.children = [];
    const rawLayout = candidate.layout && typeof candidate.layout === "object" ? candidate.layout as Record<string, unknown> : {};
    const layout: NonNullable<DocumentBlock["layout"]> = {};
    for (const key of ["width", "minHeight", "padding", "margin", "gap", "borderWidth", "radius", "columns"] as const) {
      const value = rawLayout[key]; if (typeof value === "number" && Number.isFinite(value)) (layout as Record<string, unknown>)[key] = Math.max(0, Math.min(key === "width" || key === "columns" ? 100 : 500, value));
    }
    for (const key of ["background", "borderColor"] as const) { const value = rawLayout[key]; if (typeof value === "string" && HEX_COLOR.test(value)) layout[key] = value; }
    if (["start", "center", "end", "stretch"].includes(rawLayout.align as string)) layout.align = rawLayout.align as "start" | "center" | "end" | "stretch";
    block.layout = layout;
  }
  if (candidate.type === "table") {
    if (Array.isArray(candidate.tableColumnWidths)) block.tableColumnWidths = candidate.tableColumnWidths.slice(0, 100).map((width) => typeof width === "number" && Number.isFinite(width) ? Math.max(0.25, Math.min(4, width)) : 1);
    if (typeof candidate.tableHasHeader === "boolean") block.tableHasHeader = candidate.tableHasHeader;
    if (typeof candidate.tableHeaderFill === "string" && HEX_COLOR.test(candidate.tableHeaderFill)) block.tableHeaderFill = candidate.tableHeaderFill;
    if (typeof candidate.tableHeaderTextColor === "string" && HEX_COLOR.test(candidate.tableHeaderTextColor)) block.tableHeaderTextColor = candidate.tableHeaderTextColor;
    if (typeof candidate.tableStripedRows === "boolean") block.tableStripedRows = candidate.tableStripedRows;
    if (typeof candidate.tableCellPadding === "number" && Number.isFinite(candidate.tableCellPadding)) block.tableCellPadding = Math.max(2, Math.min(16, candidate.tableCellPadding));
    if (candidate.tableVerticalAlign === "top" || candidate.tableVerticalAlign === "middle" || candidate.tableVerticalAlign === "bottom") block.tableVerticalAlign = candidate.tableVerticalAlign;
    if (typeof candidate.tableBorderColor === "string" && HEX_COLOR.test(candidate.tableBorderColor)) block.tableBorderColor = candidate.tableBorderColor;
    if (typeof candidate.tableBorderWidth === "number" && Number.isFinite(candidate.tableBorderWidth)) block.tableBorderWidth = Math.max(0, Math.min(4, candidate.tableBorderWidth));
    if (typeof candidate.tableAllowRowSplit === "boolean") block.tableAllowRowSplit = candidate.tableAllowRowSplit;
    if (typeof candidate.tableHorizontalPageBreak === "boolean") block.tableHorizontalPageBreak = candidate.tableHorizontalPageBreak;
    if (typeof candidate.tableRepeatFirstColumn === "boolean") block.tableRepeatFirstColumn = candidate.tableRepeatFirstColumn;
  }
  if (candidate.type === "dataTable" && Array.isArray(candidate.dataColumns)) {
    block.dataColumns = [...new Set(candidate.dataColumns.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 160))].slice(0, 250);
  }
  if (Array.isArray(candidate.runs) && candidate.runs.length <= 2000) {
    const runs: InlineRun[] = [];
    for (const item of candidate.runs) {
      if (!item || typeof item !== "object" || typeof (item as Record<string, unknown>).text !== "string") continue;
      const run = item as Record<string, unknown>;
      const normalized: InlineRun = { text: (run.text as string).slice(0, 100_000) };
      if (Array.isArray(run.marks)) normalized.marks = [...new Set(run.marks.filter((mark): mark is InlineMark => mark === "bold" || mark === "italic" || mark === "underline" || mark === "strike"))];
      if (typeof run.color === "string" && HEX_COLOR.test(run.color)) normalized.color = run.color;
      if (typeof run.highlight === "string" && HEX_COLOR.test(run.highlight)) normalized.highlight = run.highlight;
      if (typeof run.href === "string") { try { const url = new URL(run.href); if (url.protocol === "https:" || url.protocol === "http:") normalized.href = url.toString(); } catch { /* discard invalid links */ } }
      if (normalized.text) runs.push(normalized);
    }
    block.runs = runs;
  }
  return block;
}

/** Build stable page records from explicit page boundaries. Page identity is anchored to
 * the page-break block ID, so editing/reordering content does not silently rename pages.
 * Automatic overflow pages are deliberately excluded because they are layout results.
 */
export function createDocumentPageRecords(blocks: DocumentBlock[]): DocumentPageRecord[] {
  const records: DocumentPageRecord[] = [];
  let current: DocumentPageRecord = { id: "page:first", boundaryBlockId: null, blockIds: [] };
  records.push(current);
  for (const block of blocks) {
    if (block.type === "pagebreak") {
      current = { id: `page:${block.id}`, boundaryBlockId: block.id, blockIds: [] };
      records.push(current);
    } else {
      current.blockIds.push(block.id);
    }
  }
  return records;
}

function normalizePageRecords(value: unknown, blocks: DocumentBlock[]): DocumentPageRecord[] {
  const derived = createDocumentPageRecords(blocks);
  if (!Array.isArray(value) || value.length !== derived.length) return derived;
  const valid = value.every((item, index) => {
    if (!item || typeof item !== "object") return false;
    const record = item as Record<string, unknown>;
    return record.id === derived[index].id && record.boundaryBlockId === derived[index].boundaryBlockId
      && Array.isArray(record.blockIds)
      && record.blockIds.length === derived[index].blockIds.length
      && record.blockIds.every((id, i) => id === derived[index].blockIds[i]);
  });
  return valid ? value as DocumentPageRecord[] : derived;
}

/** Convert the legacy linear block stream into canonical explicit page entities. */
export function documentPageEntitiesFromBlocks(blocks: DocumentBlock[]): DocumentPageEntity[] {
  const entities: DocumentPageEntity[] = [{ id: "page:first", boundaryBlockId: null, blocks: [] }];
  for (const block of blocks) {
    if (block.type === "pagebreak") entities.push({ id: `page:${block.id}`, boundaryBlockId: block.id, blocks: [] });
    else entities[entities.length - 1].blocks.push(block);
  }
  return entities;
}

/** Rebuild the compatibility linear stream without changing content block identities. */
export function documentBlocksFromPageEntities(entities: DocumentPageEntity[]): DocumentBlock[] {
  const safe = entities.length ? entities : [{ id: "page:first", boundaryBlockId: null, blocks: [] }];
  return safe.flatMap((page, index) => [
    ...(index > 0 ? [{ id: page.boundaryBlockId!, type: "pagebreak" as const, text: "", keepEmptyPage: true }] : []),
    ...page.blocks,
  ]);
}

/** Canonical page operations. These preserve boundary IDs for unaffected pages. */
export function insertPageEntity(entities: DocumentPageEntity[], index: number, blocks: DocumentBlock[] = []): DocumentPageEntity[] {
  if (entities.length >= 100) return entities;
  const next = entities.map((page) => ({ ...page, blocks: [...page.blocks] }));
  const at = Number.isFinite(index) ? Math.max(0, Math.min(next.length, Math.floor(index))) : next.length;
  const boundaryBlockId = at === 0 ? null : createDocumentId();
  next.splice(at, 0, { id: at === 0 ? "page:first" : `page:${boundaryBlockId}`, boundaryBlockId, blocks: [...blocks] });
  if (at === 0 && next.length > 1) {
    const formerFirst = next[1];
    if (!formerFirst.boundaryBlockId) {
      const boundary = createDocumentId();
      next[1] = { ...formerFirst, id: `page:${boundary}`, boundaryBlockId: boundary };
    }
  }
  return next;
}

export function duplicatePageEntity(entities: DocumentPageEntity[], index: number): DocumentPageEntity[] {
  if (index < 0 || index >= entities.length || entities.length >= 100) return entities;
  const source = entities[index];
  const cloned = clonePageBlocks(source.blocks);
  const boundaryBlockId = createDocumentId();
  const next = entities.map((page) => ({ ...page, blocks: [...page.blocks] }));
  next.splice(index + 1, 0, { id: `page:${boundaryBlockId}`, boundaryBlockId, blocks: cloned });
  return next;
}

export function deletePageEntity(entities: DocumentPageEntity[], index: number): DocumentPageEntity[] {
  if (entities.length <= 1 || index < 0 || index >= entities.length) return entities;
  const next = entities.filter((_, i) => i !== index).map((page) => ({ ...page, blocks: [...page.blocks] }));
  if (next[0].boundaryBlockId !== null) next[0] = { ...next[0], id: "page:first", boundaryBlockId: null };
  return next;
}

export function movePageEntity(entities: DocumentPageEntity[], from: number, to: number): DocumentPageEntity[] {
  if (from < 0 || from >= entities.length || to < 0 || to >= entities.length || from === to) return entities;
  const next = entities.map((page) => ({ ...page, blocks: [...page.blocks] }));
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  // Boundary blocks belong to positions in the ordered document stream, not
  // to the content itself. Reconcile only boundaries whose position changed.
  next[0] = { ...next[0], id: "page:first", boundaryBlockId: null };
  for (let index = 1; index < next.length; index++) {
    if (!next[index].boundaryBlockId || next[index].boundaryBlockId === next[index - 1].boundaryBlockId) {
      const boundary = createDocumentId();
      next[index] = { ...next[index], id: `page:${boundary}`, boundaryBlockId: boundary };
    } else next[index] = { ...next[index], id: `page:${next[index].boundaryBlockId}` };
  }
  return next;
}

export function moveBlockBetweenPageEntities(entities: DocumentPageEntity[], blockId: string, fromPage: number, toPage: number, toIndex?: number): DocumentPageEntity[] {
  if (fromPage < 0 || fromPage >= entities.length || toPage < 0 || toPage >= entities.length) return entities;
  const source = entities[fromPage];
  const blockIndex = source.blocks.findIndex((block) => block.id === blockId);
  if (blockIndex < 0) return entities;
  const next = entities.map((page) => ({ ...page, blocks: [...page.blocks] }));
  const [block] = next[fromPage].blocks.splice(blockIndex, 1);
  const target = next[toPage].blocks;
  const at = toIndex === undefined ? target.length : Math.max(0, Math.min(target.length, Math.floor(toIndex)));
  target.splice(at, 0, block);
  return next;
}

export function normalizeDocumentSnapshot(value: unknown): DocumentSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  // v3 page entities are authoritative. Older v1/v2 snapshots migrate from `blocks`.
  let sourceBlocks: unknown[] | null = Array.isArray(candidate.blocks) ? candidate.blocks : null;
  if (candidate.version === 3) {
    if (!Array.isArray(candidate.pageEntities)) return null;
    const rawPages = candidate.pageEntities as unknown[];
    const validPages = rawPages.length > 0 && rawPages.length <= 100 && rawPages.every((page, index) => {
      if (!page || typeof page !== "object") return false;
      const item = page as Record<string, unknown>;
      return item.id === (index === 0 ? "page:first" : `page:${String(item.boundaryBlockId ?? "")}`)
        && (index === 0 ? item.boundaryBlockId === null : typeof item.boundaryBlockId === "string" && item.boundaryBlockId.length > 0)
        && Array.isArray(item.blocks) && item.blocks.length <= 500;
    });
    // Never fall back to a potentially stale compatibility projection when a v3
    // canonical payload is malformed; fail closed rather than restore the wrong draft.
    if (!validPages) return null;
    sourceBlocks = rawPages.flatMap((page, index) => {
      const item = page as Record<string, unknown>;
      return [...(index > 0 ? [{ id: item.boundaryBlockId, type: "pagebreak", text: "", keepEmptyPage: true }] : []), ...(item.blocks as unknown[])];
    });
  }
  if (!sourceBlocks) return null;
  const budget = { count: 0 };
  const ids = new Set<string>();
  const blocks = sourceBlocks.map((block) => normalizeBlock(block, 0, budget, ids));
  if (blocks.some((block) => block === null) || blocks.length === 0 || blocks.length > 500 || budget.count > 500) return null;
  const normalized = blocks as DocumentBlock[];
  const pageEntities = documentPageEntitiesFromBlocks(normalized);
  if (pageEntities.length > 100) return null;
  const selected = typeof candidate.selected === "string" && ids.has(candidate.selected) ? candidate.selected : normalized.find((block) => block.type !== "pagebreak")?.id ?? normalized[0].id;
  return {
    version: 3,
    pageEntities,
    pages: normalizePageRecords(candidate.pages, normalized),
    pageSetup: normalizePageSetup(candidate.pageSetup),
    title: typeof candidate.title === "string" ? candidate.title.slice(0, 180) : "Untitled document",
    blocks: normalized,
    selected,
    savedAt: typeof candidate.savedAt === "number" && Number.isFinite(candidate.savedAt) ? candidate.savedAt : Date.now(),
    ...(candidate.cover && typeof candidate.cover === "object" ? (() => {
      const cover = candidate.cover as Record<string, unknown>;
      return { cover: {
        subtitle: typeof cover.subtitle === "string" ? cover.subtitle.slice(0, 500) : "",
        date: typeof cover.date === "string" ? cover.date.slice(0, 120) : "",
        accentColor: typeof cover.accentColor === "string" && HEX_COLOR.test(cover.accentColor) ? cover.accentColor : "#2e75ff",
        logoPlacement: cover.logoPlacement === "right" ? "right" as const : "left" as const,
      } };
    })() : {}),
  };
}

/** Find a block at any nesting level. */
export function findDocumentBlock(blocks: DocumentBlock[], id: string): DocumentBlock | undefined {
  for (const block of blocks) {
    if (block.id === id) return block;
    const nested = block.children ? findDocumentBlock(block.children, id) : undefined;
    if (nested) return nested;
  }
  return undefined;
}

/** Immutable recursive update; returns the original tree when no ID matches. */
export function updateDocumentBlock(blocks: DocumentBlock[], id: string, update: (block: DocumentBlock) => DocumentBlock): DocumentBlock[] {
  let changed = false;
  const next = blocks.map((block) => {
    if (block.id === id) { changed = true; return update(block); }
    if (block.children?.length) {
      const children = updateDocumentBlock(block.children, id, update);
      if (children !== block.children) { changed = true; return { ...block, children }; }
    }
    return block;
  });
  return changed ? next : blocks;
}

/** Insert a block immediately after a target within the target's sibling list. */
export function insertAfterDocumentBlock(blocks: DocumentBlock[], targetId: string, inserted: DocumentBlock): DocumentBlock[] {
  const index = blocks.findIndex((block) => block.id === targetId);
  if (index >= 0) { const next = [...blocks]; next.splice(index + 1, 0, inserted); return next; }
  let changed = false;
  const next = blocks.map((block) => {
    if (!block.children?.length) return block;
    const children = insertAfterDocumentBlock(block.children, targetId, inserted);
    if (children !== block.children) { changed = true; return { ...block, children }; }
    return block;
  });
  return changed ? next : blocks;
}

/** Move a block one position within its current sibling list, never across layout parents. */
export function moveDocumentBlock(blocks: DocumentBlock[], id: string, direction: -1 | 1): DocumentBlock[] {
  const index = blocks.findIndex((block) => block.id === id);
  if (index >= 0) {
    const target = index + direction;
    if (target < 0 || target >= blocks.length) return blocks;
    const next = [...blocks]; [next[index], next[target]] = [next[target], next[index]]; return next;
  }
  let changed = false;
  const next = blocks.map((block) => {
    if (!block.children?.length) return block;
    const children = moveDocumentBlock(block.children, id, direction);
    if (children !== block.children) { changed = true; return { ...block, children }; }
    return block;
  });
  return changed ? next : blocks;
}

/** Remove a block recursively while retaining the surrounding layout tree. */
export function removeDocumentBlock(blocks: DocumentBlock[], id: string): DocumentBlock[] {
  let changed = false;
  const next: DocumentBlock[] = [];
  for (const block of blocks) {
    if (block.id === id) { changed = true; continue; }
    if (block.children?.length) {
      const children = removeDocumentBlock(block.children, id);
      if (children !== block.children) { changed = true; next.push({ ...block, children }); continue; }
    }
    next.push(block);
  }
  return changed ? next : blocks;
}

/** Flatten nested layout children for the current linear PDF renderer. Layout backgrounds and multi-column positioning are rendered in the editor; PDF layout fidelity is being expanded separately. */
export function flattenDocumentBlocks(blocks: DocumentBlock[]): DocumentBlock[] {
  const output: DocumentBlock[] = [];
  for (const block of blocks) {
    if (["container", "section", "row", "columns"].includes(block.type)) output.push(...flattenDocumentBlocks(block.children ?? []));
    else output.push(block);
  }
  return output;
}

export function splitDocumentPages(blocks: DocumentBlock[]): DocumentBlock[][] {
  const pages: DocumentBlock[][] = [[]];
  for (const block of blocks) {
    if (block.type === "pagebreak") pages.push([]);
    else pages[pages.length - 1].push(block);
  }
  return pages;
}

/** Rebuild a flat block stream from explicitly managed content pages. */
export function joinDocumentPages(pages: DocumentBlock[][]): DocumentBlock[] {
  const safePages = pages.length ? pages : [[]];
  return safePages.flatMap((page, index) => index === 0
    ? page
    : [{ id: createDocumentId(), type: "pagebreak" as const, text: "", keepEmptyPage: true }, ...page]);
}

function clonePageBlocks(blocks: DocumentBlock[]): DocumentBlock[] {
  return blocks.map((block) => ({
    ...block,
    id: createDocumentId(),
    ...(block.runs ? { runs: block.runs.map((run) => ({ ...run, marks: run.marks ? [...run.marks] : undefined })) } : {}),
    ...(block.children ? { children: clonePageBlocks(block.children) } : {}),
    ...(block.dataRowStart !== undefined ? { dataRowStart: undefined, dataRowEnd: undefined, dataFragmentIndex: undefined, dataFragmentCount: undefined } : {}),
  }));
}

/** Insert an empty explicit page at a content-page position. */
export function insertDocumentPage(blocks: DocumentBlock[], index: number, initialBlocks: DocumentBlock[] = []): DocumentBlock[] {
  const pages = splitDocumentPages(blocks);
  // Keep manual page operations bounded independently of automatic overflow pages.
  // A page manager must never create a document that the editor cannot reasonably render.
  if (pages.length >= 100) return blocks;
  const at = Number.isFinite(index) ? Math.max(0, Math.min(pages.length, Math.floor(index))) : pages.length;
  pages.splice(at, 0, initialBlocks);
  return joinDocumentPages(pages);
}

/** Duplicate an explicit page with fresh IDs for every nested block. */
export function duplicateDocumentPage(blocks: DocumentBlock[], index: number): DocumentBlock[] {
  const pages = splitDocumentPages(blocks);
  if (index < 0 || index >= pages.length || pages.length >= 100) return blocks;
  pages.splice(index + 1, 0, clonePageBlocks(pages[index]));
  return joinDocumentPages(pages);
}

/** Delete an explicit page; a document always retains at least one content page. */
export function deleteDocumentPage(blocks: DocumentBlock[], index: number): DocumentBlock[] {
  const pages = splitDocumentPages(blocks);
  if (pages.length <= 1 || index < 0 || index >= pages.length) return blocks;
  pages.splice(index, 1);
  return joinDocumentPages(pages);
}

/** Move an explicit page without changing the order of blocks within it. */
export function moveDocumentPage(blocks: DocumentBlock[], from: number, to: number): DocumentBlock[] {
  const pages = splitDocumentPages(blocks);
  if (from < 0 || from >= pages.length || to < 0 || to >= pages.length || from === to) return blocks;
  const [page] = pages.splice(from, 1);
  pages.splice(to, 0, page);
  return joinDocumentPages(pages);
}

export type DatasetTableRow = { id?: string; cells: Record<string, string> };

/** Resolve a page-local live-table row window against the current source length. */
export function getDatasetTableFragmentRange(
  rowCount: number,
  block: Pick<DocumentBlock, "dataRowStart" | "dataRowEnd">,
): { start: number; end: number } {
  const safeCount = Number.isFinite(rowCount) ? Math.max(0, Math.floor(rowCount)) : 0;
  const rawStart = Number.isFinite(block.dataRowStart) ? Math.floor(block.dataRowStart!) : 0;
  const start = Math.max(0, Math.min(safeCount, rawStart));
  const rawEnd = Number.isFinite(block.dataRowEnd) ? Math.floor(block.dataRowEnd!) : safeCount;
  const end = Math.max(start, Math.min(safeCount, rawEnd));
  return { start, end };
}

/** Return only the source rows represented by a page-local live-table fragment. */
export function getDatasetTableFragmentRows<T>(rows: T[], block: Pick<DocumentBlock, "dataRowStart" | "dataRowEnd">): T[] {
  const { start, end } = getDatasetTableFragmentRange(rows.length, block);
  return rows.slice(start, end);
}
export type PaginationOptions = { pageHeight?: number; pageWidth?: number; verticalPadding?: number; blockGap?: number; dataTableRows?: number; dataTableRowsPerPage?: number; dataTableRowHeights?: number[] }; 

/**
 * Shared live-table typography contract. Canvas uses 10px text with 8px cell
 * padding; PDF uses 7.5pt text and 6pt padding (the same physical dimensions
 * at 96 CSS px per inch). Keep these values in one place to reduce drift.
 */
export const DATA_TABLE_LAYOUT = {
  canvasFontSizePx: 10,
  canvasCellPaddingPx: 8,
  pdfFontSizePt: 7.5,
  pdfCellPaddingPt: 6,
  estimatedLineHeightPx: 14.5,
  estimatedHorizontalGlyphWidthPx: 5.4,
  minimumRowHeightPx: 28,
} as const;

/** Estimate live-table row heights using the shared table typography and selected-column wrapping model. */
export type DatasetTextLineCounter = (text: string, availableWidthPt: number) => number;

export function estimateDatasetTableRowHeights(rows: DatasetTableRow[], columnIds: string[], pageWidth = 613, countPdfTextLines?: DatasetTextLineCounter): number[] {
  // The canvas table uses the printable content width (paper width minus its
  // horizontal padding), with equal-width columns. PDF Studio applies the same
  // equal-width policy to AutoTable below. Keep the estimator in CSS pixels;
  // the relative text-width ratio is what determines wrapping and row height.
  const columns = Math.max(1, columnIds.length);
  const cellWidthPx = Math.max(36, Math.max(160, pageWidth) / columns);
  const cellWidthPt = cellWidthPx * 72 / 96;
  const availableTextWidthPt = Math.max(12, cellWidthPt - DATA_TABLE_LAYOUT.pdfCellPaddingPt * 2);
  const charsPerLine = Math.max(5, Math.floor((cellWidthPx - DATA_TABLE_LAYOUT.canvasCellPaddingPx * 2) / DATA_TABLE_LAYOUT.estimatedHorizontalGlyphWidthPx));
  return rows.map((row) => {
    const maxLines = Math.max(1, ...columnIds.map((id) => {
      const value = String(row.cells?.[id] ?? "");
      const fallbackLines = () => value.split(/\r?\n/).reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / charsPerLine)), 0);
      if (!countPdfTextLines) return fallbackLines();
      // Measurement is an enhancement, never a single point of failure for the
      // editor. A malformed callback result or jsPDF measurement exception must
      // fall back to deterministic wrapping instead of poisoning pagination
      // with NaN/Infinity or aborting the render.
      try {
        const measuredLines = countPdfTextLines(value, availableTextWidthPt);
        if (Number.isFinite(measuredLines) && measuredLines >= 1) return Math.min(10_000, Math.ceil(measuredLines));
      } catch {
        // Use the deterministic estimator below when the PDF metrics are unavailable.
      }
      return fallbackLines();
    }));
    // AutoTable's Helvetica 7.5pt line box plus 6pt top/bottom padding,
    // converted back to CSS pixels for the canvas page-flow model.
    const measuredPdfHeightPt = maxLines * DATA_TABLE_LAYOUT.pdfFontSizePt * 1.15 + DATA_TABLE_LAYOUT.pdfCellPaddingPt * 2;
    return Math.max(DATA_TABLE_LAYOUT.minimumRowHeightPx, measuredPdfHeightPt * 96 / 72);
  });
}

/** Estimate printable block height in CSS pixels. Nested layouts are measured recursively so the editor's page flow follows the same content hierarchy as export. */
export function estimateDocumentBlockHeight(block: DocumentBlock, pageWidth = 748, dataTableRows = 8): number {
  // Explicit page breaks are pagination instructions, not printable content.
  // They are handled only by the top-level page-flow pass.
  if (block.type === "pagebreak") return 0;
  const layoutTypes = new Set(["container", "section", "row", "columns"]);
  if (layoutTypes.has(block.type)) {
    const children = (block.children ?? []).filter((child) => child.type !== "pagebreak");
    // Legacy nested page-break blocks are non-rendering instructions. Remove
    // them before distributing columns or applying inter-block gaps so they
    // cannot inflate a container's measured height.
    const padding = Math.max(0, Math.min(120, block.layout?.padding ?? 16));
    const margin = Math.max(0, Math.min(120, block.layout?.margin ?? 4));
    const gap = Math.max(0, Math.min(80, block.layout?.gap ?? 12));
    const innerWidth = Math.max(80, pageWidth - padding * 2);
    let contentHeight = children.length ? 0 : 48;
    if ((block.type === "columns" || block.type === "row") && children.length) {
      const count = block.type === "columns"
        ? Math.min(4, Math.max(1, Math.floor(block.layout?.columns ?? 2)))
        : children.length;
      const columnWidth = Math.max(80, (innerWidth - gap * (count - 1)) / count);
      const heights = Array.from({ length: count }, () => 0);
      children.forEach((child, childIndex) => {
        const target = block.type === "row" ? childIndex : heights.indexOf(Math.min(...heights));
        const safeTarget = Math.max(0, Math.min(heights.length - 1, target));
        heights[safeTarget] += (heights[safeTarget] ? gap : 0) + estimateDocumentBlockHeight(child, columnWidth);
      });
      contentHeight = Math.max(...heights);
    } else {
      contentHeight = children.reduce((sum, child, index) => sum + (index ? gap : 0) + estimateDocumentBlockHeight(child, innerWidth), 0);
    }
    return Math.max(block.layout?.minHeight ?? 12, contentHeight + padding * 2) + margin;
  }
  if (block.type === "divider") return 18;
  if (block.type === "image") {
    const width = Math.max(80, pageWidth * (clampImageWidth(block.imageWidth ?? 100) / 100));
    const ratio = block.imageNaturalWidth && block.imageNaturalHeight ? block.imageNaturalHeight / block.imageNaturalWidth : 0.62;
    const imageHeight = Math.min(640, width * ratio);
    const captionHeight = block.imageCaption ? Math.max(20, Math.ceil(block.imageCaption.length / Math.max(24, Math.floor(width / 6))) * 18) : 0;
    return imageHeight + captionHeight + 18;
  }
  if (block.type === "table") {
    const rows = parseDocumentTableText(block.text);
    const columnCount = Math.max(1, ...rows.map((row) => row.length));
    const columnPercentages = getDocumentTableColumnPercentages(block.tableColumnWidths, columnCount);
    return rows.reduce((total, cells) => {
      const wrappedLines = Math.max(1, ...cells.map((cell, index) => {
        const cellWidth = Math.max(24, pageWidth * ((columnPercentages[index] ?? (100 / columnCount)) / 100));
        const charsPerCellLine = Math.max(4, Math.floor(cellWidth / 6));
        return Math.max(1, Math.ceil(cell.length / charsPerCellLine));
      }));
      return total + Math.max(30, wrappedLines * 16 + 14);
    }, 0);
  }
  // Live data tables participate in document pagination using the active dataset row count.
  if (block.type === "dataTable") return 40 + Math.max(0, dataTableRows) * 28;
  const fontPx = (block.fontSize ?? (block.type === "title" ? 26 : block.type === "heading" ? 17 : 11)) * 1.333;
  const usableWidth = Math.max(120, pageWidth - (block.type === "quote" ? 28 : 0));
  const averageCharWidth = Math.max(4, fontPx * 0.52);
  const charsPerLine = Math.max(12, Math.floor(usableWidth / averageCharWidth));
  const text = getBlockText(block);
  const lines = text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / charsPerLine)), 0);
  const lineHeight = Math.max(16, fontPx * 1.55);
  return lines * lineHeight + (block.type === "title" ? 28 : block.type === "heading" ? 24 : 18);
}

/** Flow blocks onto pages by estimated height while respecting explicit page breaks.
 * Live dataset tables are split into page-local row windows; every fragment repeats
 * its header in the canvas, matching the PDF table renderer's repeated-header policy.
 */
export function paginateDocumentBlocks(blocks: DocumentBlock[], options: PaginationOptions = {}): DocumentBlock[][] {
  const pageHeight = options.pageHeight ?? 1056;
  const verticalPadding = options.verticalPadding ?? 190;
  const blockGap = options.blockGap ?? 20;
  const available = Math.max(100, pageHeight - verticalPadding);
  const pages: DocumentBlock[][] = [[]];
  let used = 0;
  let preserveTrailingEmptyPage = false;
  const pushPage = (force = false) => { if (pages[pages.length - 1].length || force) pages.push([]); used = 0; };
  for (const block of blocks) {
    if (block.type === "pagebreak") { preserveTrailingEmptyPage = block.keepEmptyPage === true; pushPage(preserveTrailingEmptyPage); continue; }
    preserveTrailingEmptyPage = false;
    // Absolute leaf blocks belong to the current explicit page but consume no
    // flow height. This keeps their page-relative coordinates stable and avoids
    // accidental pagination caused by their estimated text height.
    if (block.position?.mode === "absolute" && supportsAbsoluteBlockPosition(block.type)) {
      pages[pages.length - 1].push(block);
      continue;
    }
    if (block.type === "dataTable") {
      const totalRows = Math.max(0, options.dataTableRows ?? 0);
      const rowHeights = options.dataTableRowHeights?.length === totalRows
        ? options.dataTableRowHeights.map((height) => Math.max(18, Math.min(1200, Number.isFinite(height) ? height : 28)))
        : Array.from({ length: totalRows }, () => 28);
      const headerHeight = 58;
      const maxRowsPerPage = Math.max(1, Math.floor(options.dataTableRowsPerPage ?? 10000));
      const firstAvailable = Math.max(100, available - (used ? blockGap : 0));
      const fragments: Array<{ start: number; end: number; height: number }> = [];
      let cursor = 0;
      if (totalRows === 0) fragments.push({ start: 0, end: 0, height: headerHeight });
      while (cursor < totalRows) {
        const pageBudget = fragments.length === 0 ? firstAvailable : available;
        let height = headerHeight;
        const start = cursor;
        while (cursor < totalRows && cursor - start < maxRowsPerPage) {
          const next = rowHeights[cursor];
          if (cursor > start && height + next > pageBudget) break;
          // A single exceptionally tall row remains intact and is allowed to overflow its own page.
          height += next;
          cursor++;
          if (height >= pageBudget) break;
        }
        fragments.push({ start, end: cursor, height });
      }
      fragments.forEach((fragment, fragmentIndex) => {
        if (fragmentIndex > 0 || (used > 0 && used + fragment.height > available)) pushPage();
        const fragmentCount = fragments.length;
        pages[pages.length - 1].push({ ...block, dataRowStart: fragment.start, dataRowEnd: fragment.end, dataFragmentIndex: fragmentIndex, dataFragmentCount: fragmentCount });
        used += (pages[pages.length - 1].length > 1 ? blockGap : 0) + fragment.height;
      });
      continue;
    }
    const height = estimateDocumentBlockHeight(block, options.pageWidth, options.dataTableRows ?? 8);
    const required = (pages[pages.length - 1].length ? blockGap : 0) + height;
    if (used > 0 && used + required > available) pushPage();
    pages[pages.length - 1].push(block);
    used += (pages[pages.length - 1].length > 1 ? blockGap : 0) + height;
  }
  // A trailing explicit break is a cursor instruction, not a request for a blank
  // trailing sheet. Keep the empty first page only for a genuinely empty document.
  if (pages.length > 1 && pages[pages.length - 1].length === 0 && !preserveTrailingEmptyPage) pages.pop();
  return pages;
}

export function safeDocumentFilename(title: string): string {
  const base = title.normalize("NFKD").replace(/[^\p{L}\p{N}._ -]+/gu, "").trim().replace(/[ ._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
  return base || "document";
}


export function getBlockText(block: Pick<DocumentBlock, "text" | "runs">): string {
  return block.runs?.map((run) => run.text).join("") ?? block.text;
}

export function normalizeInlineRuns(runs: InlineRun[]): InlineRun[] {
  return runs.filter((run) => run.text.length > 0).map((run) => { const marks = run.marks ? [...new Set(run.marks)] : []; const { marks: _marks, ...rest } = run; return marks.length ? { ...rest, marks } : rest; });
}

/** Apply or remove one mark over a UTF-16 text range without losing surrounding formatting. */
export function formatInlineRange(runs: InlineRun[], start: number, end: number, mark: InlineMark): InlineRun[] {
  const source = normalizeInlineRuns(runs);
  const total = source.reduce((sum, run) => sum + run.text.length, 0);
  const from = Math.max(0, Math.min(total, Math.min(start, end)));
  const to = Math.max(from, Math.min(total, Math.max(start, end)));
  if (from === to) return source;
  const selectedHasMark = (() => {
    let cursor = 0;
    for (const run of source) {
      const next = cursor + run.text.length;
      if (next > from && cursor < to && !run.marks?.includes(mark)) return false;
      cursor = next;
    }
    return true;
  })();
  const output: InlineRun[] = [];
  let cursor = 0;
  for (const run of source) {
    const next = cursor + run.text.length;
    const cuts = [0, Math.max(0, from - cursor), Math.max(0, to - cursor), run.text.length].filter((v, i, a) => v <= run.text.length && a.indexOf(v) === i).sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i], b = cuts[i + 1]; if (a === b) continue;
      const part: InlineRun = { ...run, text: run.text.slice(a, b), marks: run.marks ? [...run.marks] : [] };
      const overlaps = cursor + a < to && cursor + b > from;
      if (overlaps) {
        const currentMarks = part.marks ?? [];
        part.marks = selectedHasMark ? currentMarks.filter((value) => value !== mark) : [...new Set([...currentMarks, mark])];
      }
      output.push(part);
    }
    cursor = next;
  }
  return normalizeInlineRuns(output);
}

/** Only embedded, bounded raster data is accepted; remote URLs and SVG are rejected. */
export function isSafeImageDataUrl(value: string): boolean {
  return value.length <= 1_200_000 && /^data:image\/jpeg;base64,[a-z0-9+/]+=*$/i.test(value);
}

export function clampImageWidth(value: number): number {
  return Math.min(100, Math.max(10, Math.round(value)));
}
