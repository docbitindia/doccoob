import type { jsPDF } from "jspdf";
import type { ReportConfig } from "../types.ts";
import { PDF_FONT, buildTypeScale, type PdfTypeScale } from "./typography.ts";
import { BRAND, brandAccent, drawRule, drawSocialChip, drawLettermark, type PdfFontFamily } from "./brand.ts";

/**
 * Branded report identity for generated PDFs.
 *
 * Layout system:
 * - Everything sits on one left margin and one content width; the right edge of
 *   every row is the same right margin (no centered/orphan blocks).
 * - Vertical rhythm advances in explicit steps so the gap between identity row,
 *   title block, metadata cards and content is always predictable.
 * - All text sizes come from the font-size driven type scale: the user picks the
 *   table/data size and the title, subtitle and label sizes derive from it.
 * - Website and social links render as circular icon chips with platform glyphs
 *   and brand colors, right-aligned on their own baseline.
 */

function safeHttpHref(value: string): string {
  try {
    const url = new URL(value.trim());
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? url.toString() : "";
  } catch { return ""; }
}

function lines(doc: jsPDF, value: string, width: number, max = 2): string[] {
  if (!value.trim()) return [];
  const result = doc.splitTextToSize(value.trim(), Math.max(24, width)) as string[];
  if (result.length <= max) return result;
  const visible = result.slice(0, max);
  visible[max - 1] = `${visible[max - 1]!.replace(/[\s.,;:]+$/, "")}…`;
  return visible;
}
const logoCache = new WeakMap<object, Map<string, { width: number; height: number; format: "PNG" | "JPEG"; alias: string } | null>>();

function drawLogo(doc: jsPDF, report: ReportConfig, x: number, y: number, maxW: number, maxH: number): number {
  const dataUrl = report.logoDataUrl;
  if (!dataUrl?.startsWith("data:image/")) return 0;
  try {
    let byUrl = logoCache.get(doc);
    if (!byUrl) {
      byUrl = new Map();
      logoCache.set(doc, byUrl);
    }
    let cached = byUrl.get(dataUrl);
    if (cached === undefined) {
      const format = dataUrl.includes("image/jpeg") ? "JPEG" : "PNG";
      const props = doc.getImageProperties(dataUrl);
      const alias = `docbit-logo-${byUrl.size + 1}-${dataUrl.length}`;
      cached = props.width > 0 && props.height > 0 ? { width: props.width, height: props.height, format, alias } : null;
      byUrl.set(dataUrl, cached);
    }
    if (!cached) return 0;
    const scale = Math.min(maxW / cached.width, maxH / cached.height, 1);
    const w = cached.width * scale, h = cached.height * scale;
    doc.addImage(dataUrl, cached.format, x, y + (maxH - h) / 2, w, h, cached.alias);
    return w;
  } catch { return 0; }
}

type Chip = { platform: string; href: string };

function contactChips(report: ReportConfig): Chip[] {
  const social: Chip[] = (report.socialLinks || []).filter((item) => item.url.trim()).slice(0, 7).map((item) => ({
    platform: item.platform,
    href: safeHttpHref(item.url.trim()),
  })).filter((item) => item.href);
  const phone = (report.phoneNumber || "").trim();
  const digits = phone.replace(/\D/g, "");
  if (digits.length >= 7 && digits.length <= 15 && /^[+()\d .-]+$/.test(phone)) {
    social.push({ platform: "phone", href: `tel:${phone.replace(/[^+\d]/g, "")}` });
  }
  return social.slice(0, 8);
}

/**
 * Right-aligned row of contact chips. Each chip = circular icon + short text
 * label, all vertically centered on one baseline. Returns the row's left edge
 * so links can be attached precisely.
 */
function drawChipRow(doc: jsPDF, chips: Chip[], rightX: number, centerY: number, font: PdfFontFamily, compact: boolean) {
  const chipD = compact ? 11 : 13;
  const gap = compact ? 9 : 12;
  let cursor = rightX;
  for (let i = chips.length - 1; i >= 0; i -= 1) {
    const chip = chips[i]!;
    const cx = cursor - chipD / 2;
    drawSocialChip(doc, chip.platform, cx, centerY, chipD, font);
    if (chip.href) doc.link(cx - chipD / 2, centerY - chipD / 2, chipD, chipD, { url: chip.href });
    cursor -= chipD + gap;
  }
  return cursor + gap;
}

/** Chip row without text labels — used when horizontal space is tight. */
function drawChipIconsOnly(doc: jsPDF, chips: Chip[], x: number, centerY: number, font: PdfFontFamily, gap: number) {
  const chipD = 12;
  chips.forEach((chip, i) => {
    const cx = x + i * (chipD + gap) + chipD / 2;
    drawSocialChip(doc, chip.platform, cx, centerY, chipD, font);
    if (chip.href) doc.link(cx - chipD / 2, centerY - chipD / 2, chipD, chipD, { url: chip.href });
  });
  return x + chips.length * (chipD + gap) - gap;
}

type MetaField = { kind: "period" | "createdBy" | "reference" | "custom"; label: string; value: string };

function metaFields(report: ReportConfig): MetaField[] {
  const cards = Array.isArray(report.summaryCards) ? report.summaryCards.slice(0, 6) : [];
  if (cards.length) {
    return cards.map((card) => ({
      kind: "custom" as const,
      label: String(card?.label ?? "").trim(),
      value: String(card?.value ?? "").trim(),
    })).filter((field) => field.label && field.value);
  }
  // No implicit metadata defaults: only explicitly added summary cards are rendered.
  return [];
}

/**
 * Metadata cards (summary cards): hairline-bordered tiles with the label on the
 * secondary tier and the value on the base tier, sized from the type scale.
 */
function drawMetadataCards(doc: jsPDF, fields: MetaField[], x: number, y: number, width: number, font: PdfFontFamily, scale: PdfTypeScale): number {
  const gap = 8;
  const columns = Math.min(3, fields.length);
  const cellW = (width - gap * (columns - 1)) / columns;
  const cellH = Math.round(scale.secondary + scale.base + 33);
  const labelBaseline = scale.secondary + 1;
  const dividerY = scale.secondary + 10;
  const valueBaseline = scale.secondary + scale.base + 13;
  fields.forEach((field, i) => {
    const cx = x + (i % columns) * (cellW + gap);
    const cy = y + Math.floor(i / columns) * (cellH + gap);
    doc.setFillColor(...BRAND.mist);
    doc.setDrawColor(...BRAND.cardBorder);
    doc.setLineWidth(0.7);
    doc.roundedRect(cx, cy, cellW, cellH, 5, 5, "FD");
    const tx = cx + 10;
    const tw = Math.max(30, cellW - 20);
    doc.setFont(font, "bold");
    doc.setFontSize(scale.secondary);
    doc.setTextColor(...BRAND.slate);
    doc.text(lines(doc, field.label.toUpperCase(), tw, 1), tx, cy + labelBaseline);
    doc.setDrawColor(...BRAND.cardBorder);
    doc.setLineWidth(0.5);
    doc.line(cx + 9, cy + dividerY, cx + cellW - 9, cy + dividerY);
    doc.setFont(font, "bold");
    doc.setFontSize(scale.base);
    doc.setTextColor(...BRAND.navy);
    doc.text(lines(doc, field.value, tw, 2), tx, cy + valueBaseline, { lineHeightFactor: 1.15 });
  });
  return y + Math.ceil(fields.length / columns) * cellH + (Math.ceil(fields.length / columns) - 1) * gap;
}

/**
 * First-page branded header. Returns the y where report content should start.
 */
export function drawHeader(doc: jsPDF, report: ReportConfig, pageWidth: number, firstPage: boolean, font: PdfFontFamily = PDF_FONT, marginX = 27, recordCount = 0): number {
  if (!firstPage) return drawRunningHeader(doc, report, pageWidth, font, marginX);
  void recordCount;
  const scale = buildTypeScale(report.fontSize);
  const x = marginX, width = pageWidth - marginX * 2;
  const right = x + width;
  const portrait = pageWidth < 700;
  const accent = brandAccent(report);
  const org = report.organizationName.trim() || "DocBit";
  const chips = contactChips(report);

  /* --- identity row ------------------------------------------------------ */
  const logoFactor = report.logoScale === "small" ? 0.82 : report.logoScale === "large" ? 1.18 : 1;
  const markSize = Math.round((portrait ? 30 : 34) * logoFactor);
  // The first-page brand block starts at the same uniform padding as every other edge.
  const rowTop = Math.min(portrait ? 34 : 36, marginX);
  const markY = rowTop;
  let brandX = x;
  const logoW = drawLogo(doc, report, x, markY, markSize * 1.35, markSize);
  if (logoW) {
    brandX = x + logoW + 10;
  } else {
    drawLettermark(doc, org, x, markY, markSize, font);
    brandX = x + markSize + 10;
  }
  const nameSize = scale.title;
  doc.setFont(font, "bold");
  doc.setFontSize(nameSize);
  doc.setTextColor(...BRAND.navy);
  const nameLines = lines(doc, org, Math.min(width * 0.6, right - brandX - 8), 1);
  const nameBaseline = markY + markSize * 0.5 + nameSize * 0.34;
  doc.text(nameLines, brandX, nameBaseline);
  const tagline = (report.brandingDescription || "").trim();
  if (tagline) {
    doc.setFont(font, "normal");
    doc.setFontSize(scale.supporting);
    doc.setTextColor(...BRAND.slate);
    doc.text(tagline.slice(0, 60), brandX, nameBaseline + scale.supporting * 0.9 + 1);
  }

  if (chips.length) {
    if (portrait) {
      // chips continue on the same baseline row, right-aligned
      const estimated = chips.length * 20;
      if (width - (brandX - x) - doc.getTextWidth(nameLines[0] ?? "") > estimated) {
        drawChipRow(doc, chips, right, markY + markSize / 2, font, true);
      } else {
        // second row under the identity, right-aligned
        drawChipRow(doc, chips, right, markY + markSize + 14, font, true);
      }
    } else {
      drawChipRow(doc, chips, right, markY + markSize / 2, font, false);
    }
  }

  const identityBottom = markY + markSize + (portrait && chips.length && width - (brandX - x) - doc.getTextWidth(nameLines[0] ?? "") <= chips.length * 34 ? 28 : 10);
  drawRule(doc, x, identityBottom, width, accent, 30);

  /* --- title block -------------------------------------------------------- */
  // The title block mirrors the identity row's rhythm: the same left-edge
  // accent + text indent as the brand mark + name, and the subtitle offset
  // uses the exact tagline ratio (supporting * 0.9 + 1) so the title→subtitle
  // pairing reads like the name→tagline pairing above it.
  let y = identityBottom + 26;
  const title = report.title.trim() || "Data report";
  let titleSize = scale.title;
  let titleLines: string[] = [];
  while (titleSize > scale.secondary) {
    doc.setFont(font, "bold");
    doc.setFontSize(titleSize);
    titleLines = lines(doc, title, width - 16, 2);
    if (titleLines.length <= 2) break;
    titleSize = Math.max(scale.secondary, titleSize - 1);
  }
  doc.setFillColor(...accent);
  const titleLineHeight = titleSize * 1.12;
  // Visual top of the accent bar, anchored to the title's first cap height.
  const titleVisualTop = y - titleSize * 0.76;
  const titleVisualHeight = titleSize * 0.92 + Math.max(0, titleLines.length - 1) * titleLineHeight;
  // The accent bar and the title/subtitle text share one left indent (12pt),
  // so the entire title block reads as one left-aligned column — the accent
  // bar sits in the gutter at the page margin, the text at the shared indent.
  doc.roundedRect(x, titleVisualTop, 4, titleVisualHeight, 2, 2, "F");
  const textIndent = 12;
  doc.setFont(font, "bold");
  doc.setFontSize(titleSize);
  doc.setTextColor(...BRAND.navy);
  doc.text(titleLines, x + textIndent, y, { maxWidth: width - textIndent, lineHeightFactor: 1.12 });
  // Advance only to the title's visual bottom (not a full extra line height),
  // then start the subtitle on the same tagline offset used by the brand row
  // so the title block hugs together like the name→tagline lockup above.
  const titleBottom = y + (titleLines.length - 1) * titleLineHeight + titleSize * 0.18;
  y = titleBottom;

  const subtitle = report.subtitle.trim().slice(0, 600);
  if (subtitle) {
    doc.setFont(font, "normal");
    doc.setFontSize(scale.supporting);
    doc.setTextColor(...BRAND.slate);
    // Subtitle uses the identical tagline offset (supporting * 0.9 + 1) as the
    // brand name→tagline pair, anchored to the title's visual bottom.
    const subtitleTop = y + scale.supporting * 0.9 + 1;
    const subtitleLines = doc.splitTextToSize(subtitle, width - textIndent) as string[];
    doc.text(subtitleLines, x + textIndent, subtitleTop, { maxWidth: width - textIndent, lineHeightFactor: 1.25 });
    y = subtitleTop + (subtitleLines.length - 1) * (scale.supporting * 1.25) + scale.supporting * 0.4;
  }

  y += 6;

  /* --- metadata cards ----------------------------------------------------- */
  const fields = metaFields(report);
  if (fields.length) {
    y += 8;
    y = drawMetadataCards(doc, fields, x, y, width, font, scale);
    y += 16;
  } else {
    y += 10;
  }
  return y;
}

/**
 * Compact continuation-page identity. The first-page brand line is retained as
 * a short mark beneath the logo, while the continuation cue sits at the left
 * edge immediately above the table rather than competing with the running title.
 *
 * The running title uses the secondary tier: it is a compact echo of the report
 * title, one step below the first-page title so continuation pages stay quiet.
 */
export function drawRunningHeader(doc: jsPDF, report: ReportConfig, pageWidth: number, font: PdfFontFamily = PDF_FONT, marginX = 27): number {
  const scale = buildTypeScale(report.fontSize);
  const x = marginX, width = pageWidth - marginX * 2, right = x + width;
  const accent = brandAccent(report);
  // The compact identity starts inside the uniform top padding, never deeper than before.
  const y = Math.min(30, marginX);
  const chips = contactChips(report);
  const logoFactor = report.logoScale === "small" ? 0.82 : report.logoScale === "large" ? 1.18 : 1;
  const markSize = Math.round((scale.secondary + 1) * logoFactor);
  const logoW = drawLogo(doc, report, x, y - markSize / 2, markSize * 1.3, markSize);
  let titleX = x;
  if (logoW) {
    titleX = x + logoW + 7;
  } else {
    drawLettermark(doc, report.organizationName.trim() || report.title.trim() || "D", x, y - markSize / 2, markSize, font);
    titleX = x + markSize + 7;
  }
  doc.setFont(font, "bold");
  doc.setFontSize(scale.secondary);
  doc.setTextColor(...BRAND.navy);
  doc.text(lines(doc, report.title.trim() || report.organizationName.trim() || "Data report", width * 0.62, 1)[0] ?? "", titleX, y + 3, { maxWidth: width * 0.62 });
  if (chips.length) {
    const iconsRight = right - 52;
    const used = drawChipIconsOnly(doc, chips, Math.max(titleX + 120, iconsRight - chips.length * 17), y, font, 5);
    void used;
  }
  // The continuation-page rule is intentionally only as wide as the logo or
  // fallback lettermark, matching the first-page brand mark treatment.
  const identityWidth = Math.max(4, logoW || markSize);
  drawRule(doc, x, y + 12, identityWidth, accent, identityWidth);

  // The continuation cue is left-aligned in the content flow, directly above
  // the data table, instead of being isolated at the far right of the header.
  const cueY = y + 28;
  doc.setFont(font, "bold");
  doc.setFontSize(scale.base);
  doc.setTextColor(...accent);
  doc.text("CONTINUED", x, cueY, { charSpace: 0.8 });
  return cueY + Math.round(scale.base * 1.4);
}
