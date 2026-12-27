import type { jsPDF } from "jspdf";
import { hexToRgb } from "./colors.ts";

/**
 * Shared brand system for generated PDFs.
 *
 * One palette, one 4-pt spacing grid and one set of hand-built vector icons keep
 * the header, running header, metadata cards and footer visually locked together.
 * Social icons use each platform's real brand color and glyph so readers recognize
 * them at a glance; everything is drawn as PDF vector paths (no fonts, no emoji).
 */

export type PdfFontFamily = "Lato" | "helvetica";

export const BRAND = {
  navy: [16, 33, 62] as [number, number, number],
  ink: [36, 48, 66] as [number, number, number],
  slate: [96, 110, 130] as [number, number, number],
  blue: [0, 98, 208] as [number, number, number],
  paleBlue: [239, 246, 254] as [number, number, number],
  cardBorder: [219, 233, 251] as [number, number, number],
  mist: [244, 248, 252] as [number, number, number],
  hairline: [214, 224, 236] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

/** Real platform brand colors for social chips. */
export const SOCIAL_BRAND: Record<string, [number, number, number]> = {
  website: [0, 98, 208],
  instagram: [225, 48, 108],
  facebook: [24, 119, 242],
  linkedin: [10, 102, 194],
  x: [0, 0, 0],
  youtube: [255, 0, 0],
  whatsapp: [37, 211, 102],
  github: [36, 41, 47],
  tiktok: [0, 0, 0],
  phone: [0, 98, 208],
};

/** Accent color: the report's own blue when it is blue, otherwise the brand blue. */
export function brandAccent(report: { headerBg: string; brandColor?: string }): [number, number, number] {
  if (report.brandColor && /^#[0-9a-f]{6}$/i.test(report.brandColor)) return hexToRgb(report.brandColor);
  const rgb = hexToRgb(report.headerBg);
  const isBrandBlue = rgb[0] <= 70 && rgb[2] >= 90 && rgb[2] > rgb[0];
  return isBrandBlue ? rgb : BRAND.blue;
}

/** Hairline rule with a heavier accent segment anchored at the left edge. */
export function drawRule(
  doc: jsPDF,
  x: number, y: number, w: number,
  accent?: [number, number, number],
  accentW = 30,
  color: [number, number, number] = BRAND.hairline,
) {
  doc.setDrawColor(...color);
  doc.setLineWidth(0.6);
  doc.line(x, y, x + w, y);
  if (accent && w > 4) {
    doc.setDrawColor(...accent);
    doc.setLineWidth(1.7);
    doc.line(x, y, x + Math.min(accentW, w), y);
  }
}

/* ---------------------------------------------------------------------------------- *
 * Vector icon engine.
 *
 * Icons are authored on a 24×24 grid (y grows downward) as absolute path
 * commands. jsPDF's lines() chains every segment of one call into a single
 * continuous subpath, so each icon subpath becomes its own lines() call that
 * starts at its absolute origin and uses relative segment deltas.
 * ---------------------------------------------------------------------------------- */

type PathCmd =
  | ["M", number, number]
  | ["L", number, number]
  | ["C", number, number, number, number, number, number]
  | ["Z"];

type Subpath = { start: [number, number]; segs: number[][] };

function toSubpaths(cmds: PathCmd[]): Subpath[] {
  const out: Subpath[] = [];
  let cur: Subpath | null = null;
  let x = 0;
  let y = 0;
  for (const cmd of cmds) {
    if (cmd[0] === "M") {
      if (cur && cur.segs.length) out.push(cur);
      x = cmd[1];
      y = cmd[2];
      cur = { start: [x, y], segs: [] };
    } else if (cmd[0] === "L") {
      if (!cur) continue;
      cur.segs.push([cmd[1] - x, cmd[2] - y]);
      x = cmd[1];
      y = cmd[2];
    } else if (cmd[0] === "C") {
      if (!cur) continue;
      cur.segs.push([cmd[1] - x, cmd[2] - y, cmd[3] - x, cmd[4] - y, cmd[5] - x, cmd[6] - y]);
      x = cmd[5];
      y = cmd[6];
    } else if (cmd[0] === "Z") {
      if (cur && cur.segs.length) out.push(cur);
      cur = null;
    }
  }
  if (cur && cur.segs.length) out.push(cur);
  return out;
}

/** Classic telephone handset (Font Awesome "phone", converted to a 24-grid path). */
const PHONE: PathCmd[] = [
  ["M", 7.73, 1.15],
  ["C", 7.37, 0.28, 6.42, -0.18, 5.51, 0.07],
  ["L", 1.38, 1.19],
  ["C", 0.57, 1.42, 0, 2.16, 0, 3.0],
  ["C", 0, 14.6, 9.4, 24, 21, 24],
  ["C", 21.84, 24, 22.58, 23.43, 22.81, 22.62],
  ["L", 23.93, 18.49],
  ["C", 24.18, 17.61, 23.72, 16.65, 22.85, 16.29],
  ["L", 18.35, 14.4],
  ["C", 17.58, 14.08, 16.7, 14.3, 16.18, 14.94],
  ["L", 14.28, 17.25],
  ["C", 10.98, 15.69, 8.31, 13.02, 6.75, 9.73],
  ["L", 9.06, 7.83],
  ["C", 9.7, 7.31, 9.92, 6.42, 9.6, 5.66],
  ["L", 7.73, 1.16],
  ["Z"],
];

/** Globe outline: circle, meridian ellipse and equator. */
const GLOBE: PathCmd[] = [
  ["M", 12, 2.6],
  ["C", 17.19, 2.6, 21.4, 6.81, 21.4, 12],
  ["C", 21.4, 17.19, 17.19, 21.4, 12, 21.4],
  ["C", 6.81, 21.4, 2.6, 17.19, 2.6, 12],
  ["C", 2.6, 6.81, 6.81, 2.6, 12, 2.6],
  ["Z"],
  ["M", 12, 2.6],
  ["C", 14.51, 2.6, 16.4, 6.81, 16.4, 12],
  ["C", 16.4, 17.19, 14.51, 21.4, 12, 21.4],
  ["C", 9.49, 21.4, 7.6, 17.19, 7.6, 12],
  ["C", 7.6, 6.81, 9.49, 2.6, 12, 2.6],
  ["Z"],
  ["M", 2.6, 12],
  ["L", 21.4, 12],
];

/** Instagram camera: rounded square + lens (stroked); the dot is added separately. */
const INSTAGRAM: PathCmd[] = [
  ["M", 7.5, 3],
  ["L", 16.5, 3],
  ["C", 19.26, 3, 21, 4.74, 21, 7.5],
  ["L", 21, 16.5],
  ["C", 21, 19.26, 19.26, 21, 16.5, 21],
  ["L", 7.5, 21],
  ["C", 4.74, 21, 3, 19.26, 3, 16.5],
  ["L", 3, 7.5],
  ["C", 3, 4.74, 4.74, 3, 7.5, 3],
  ["Z"],
  ["M", 12, 8.1],
  ["C", 14.15, 8.1, 15.9, 9.85, 15.9, 12],
  ["C", 15.9, 14.15, 14.15, 15.9, 12, 15.9],
  ["C", 9.85, 15.9, 8.1, 14.15, 8.1, 12],
  ["C", 8.1, 9.85, 9.85, 8.1, 12, 8.1],
  ["Z"],
];

/** YouTube play triangle — sized to fill most of the icon box. */
const PLAY: PathCmd[] = [
  ["M", 6.4, 5.4],
  ["L", 18.2, 12],
  ["L", 6.4, 18.6],
  ["Z"],
];

/** GitHub mark: circle with ears + face (filled), white on the brand chip. */
const GITHUB_HEAD: PathCmd[] = [
  ["M", 4.4, 8.4],
  ["C", 4.9, 7.5, 5.9, 7.0, 7.0, 7.1],
  ["C", 8.4, 6.0, 15.6, 6.0, 17.0, 7.1],
  ["C", 18.1, 7.0, 19.1, 7.5, 19.6, 8.4],
  ["C", 20.0, 9.1, 19.8, 10.0, 19.1, 10.6],
  ["C", 19.9, 11.7, 20.2, 13.6, 19.0, 15.1],
  ["C", 17.9, 16.4, 15.8, 17.1, 12.0, 17.1],
  ["C", 8.2, 17.1, 6.1, 16.4, 5.0, 15.1],
  ["C", 3.8, 13.6, 4.1, 11.7, 4.9, 10.6],
  ["C", 4.2, 10.0, 4.0, 9.1, 4.4, 8.4],
  ["Z"],
];

/** TikTok note: the distinctive d-shape — round notehead, tall stem and a wide curling flag. */
const NOTE: PathCmd[] = [
  ["M", 9.4, 13.7],
  ["C", 11.3, 13.7, 12.8, 14.7, 12.8, 16.2],
  ["C", 12.8, 17.7, 11.3, 18.7, 9.4, 18.7],
  ["C", 7.5, 18.7, 6.0, 17.7, 6.0, 16.2],
  ["C", 6.0, 14.7, 7.5, 13.7, 9.4, 13.7],
  ["Z"],
  ["M", 11.6, 16.2],
  ["L", 11.6, 4.6],
  ["L", 13.1, 4.6],
  ["L", 13.1, 16.2],
  ["Z"],
  ["M", 13.1, 4.6],
  ["C", 14.4, 6.2, 16.5, 7.3, 18.0, 7.5],
  ["C", 18.9, 7.6, 19.3, 7.1, 19.3, 6.2],
  ["L", 19.3, 5.0],
  ["C", 19.3, 6.6, 17.9, 7.8, 16.1, 7.6],
  ["C", 14.9, 7.5, 13.9, 6.9, 13.1, 6.0],
  ["Z"],
];

const SUBPATHS: Record<string, Subpath[]> = {
  phone: toSubpaths(PHONE),
  globe: toSubpaths(GLOBE),
  instagram: toSubpaths(INSTAGRAM),
  play: toSubpaths(PLAY),
  githubHead: toSubpaths(GITHUB_HEAD),
  note: toSubpaths(NOTE),
};

function drawVectorFill(doc: jsPDF, name: string, x: number, y: number, size: number, color: [number, number, number]) {
  const subs = SUBPATHS[name];
  if (!subs) return;
  const s = size / 24;
  doc.setFillColor(...color);
  for (const sp of subs) {
    doc.lines(sp.segs, x + sp.start[0] * s, y + sp.start[1] * s, [s, s], "F", true);
  }
}

function drawVectorStroke(doc: jsPDF, name: string, x: number, y: number, size: number, color: [number, number, number], strokeWidth = 1.8) {
  const subs = SUBPATHS[name];
  if (!subs) return;
  const s = size / 24;
  doc.setDrawColor(...color);
  doc.setLineWidth(Math.max(0.4, strokeWidth * s));
  doc.setLineCap("round");
  doc.setLineJoin("round");
  for (const sp of subs) {
    doc.lines(sp.segs, x + sp.start[0] * s, y + sp.start[1] * s, [s, s], "S", true);
  }
  doc.setLineCap("butt");
  doc.setLineJoin("miter");
}

/** Navy rounded tile with the organization initial — the fallback brand mark. */
export function drawLettermark(doc: jsPDF, letter: string, x: number, y: number, size: number, font: PdfFontFamily) {
  doc.setFillColor(...BRAND.navy);
  doc.roundedRect(x, y, size, size, size * 0.24, size * 0.24, "F");
  doc.setFillColor(...BRAND.blue);
  doc.circle(x + size - size * 0.14, y + size * 0.14, size * 0.065, "F");
  doc.setFont(font, "bold");
  doc.setFontSize(size * 0.46);
  doc.setTextColor(...BRAND.white);
  // Cap-height optical centering: baseline sits at half the tile plus ~0.36 em.
  doc.text(letter.slice(0, 1).toUpperCase(), x + size / 2, y + size * 0.5 + size * 0.46 * 0.36, { align: "center" });
}

/** Blue circular chip with a white globe (website) or handset (phone). */
export function drawContactChip(doc: jsPDF, kind: "web" | "tel", cx: number, cy: number, diameter: number) {
  const r = diameter / 2;
  doc.setFillColor(...BRAND.blue);
  doc.circle(cx, cy, r, "F");
  const iconSize = diameter * 0.62;
  const ix = cx - iconSize / 2;
  const iy = cy - iconSize / 2;
  if (kind === "web") {
    drawVectorStroke(doc, "globe", ix, iy, iconSize, BRAND.white, 2.0);
  } else {
    drawVectorFill(doc, "phone", ix, iy, iconSize, BRAND.white);
  }
}

/** Social platform chip: real brand color + real glyph. Returns its diameter. */
export function drawSocialChip(doc: jsPDF, platform: string, cx: number, cy: number, diameter: number, font: PdfFontFamily) {
  const color = SOCIAL_BRAND[platform] ?? BRAND.navy;
  const r = diameter / 2;
  doc.setFillColor(...color);
  doc.circle(cx, cy, r, "F");
  const iconSize = diameter * 0.68;
  const ix = cx - iconSize / 2;
  const iy = cy - iconSize / 2;
  switch (platform) {
    case "website":
      drawVectorStroke(doc, "globe", ix, iy, iconSize, BRAND.white, 2.0);
      break;
    case "facebook":
    case "linkedin":
    case "x": {
      const glyph = platform === "facebook" ? "f" : platform === "linkedin" ? "in" : "X";
      doc.setFont(font, "bold");
      doc.setFontSize(diameter * (platform === "linkedin" ? 0.46 : platform === "x" ? 0.58 : 0.82));
      doc.setTextColor(...BRAND.white);
      doc.text(glyph, cx, cy + diameter * (platform === "facebook" ? 0.3 : 0.19), { align: "center" });
      break;
    }
    case "youtube":
      drawVectorFill(doc, "play", ix, iy, iconSize, BRAND.white);
      break;
    case "phone":
      drawVectorFill(doc, "phone", ix, iy, iconSize, BRAND.white);
      break;
    case "whatsapp":
      drawVectorFill(doc, "phone", ix, iy, iconSize, BRAND.white);
      break;
    case "instagram":
      drawVectorStroke(doc, "instagram", ix, iy, iconSize, BRAND.white, 1.9);
      doc.setFillColor(...BRAND.white);
      doc.circle(ix + iconSize * (16.9 / 24), iy + iconSize * (7.1 / 24), iconSize * 0.045, "F");
      break;
    case "github": {
      drawVectorFill(doc, "githubHead", ix, iy, iconSize, BRAND.white);
      doc.setFillColor(...color);
      doc.circle(ix + iconSize * (10.0 / 24), iy + iconSize * (11.6 / 24), iconSize * 0.028, "F");
      doc.circle(ix + iconSize * (14.0 / 24), iy + iconSize * (11.6 / 24), iconSize * 0.028, "F");
      doc.circle(ix + iconSize * (12 / 24), iy + iconSize * (13.4 / 24), iconSize * 0.022, "F");
      break;
    }
    case "tiktok":
      drawVectorFill(doc, "note", ix, iy, iconSize, BRAND.white);
      break;
    default:
      return 0;
  }
  return diameter;
}

/** Metadata glyphs: calendar (period), stacked rows (records), document (reference). */
export function drawMetaGlyph(doc: jsPDF, kind: "period" | "records" | "reference", x: number, y: number, size: number, color: [number, number, number]) {
  doc.setDrawColor(...color);
  doc.setFillColor(...color);
  doc.setLineWidth(Math.max(0.5, size * 0.055));
  doc.setLineJoin("round");
  if (kind === "period") {
    doc.roundedRect(x + size * 0.08, y + size * 0.20, size * 0.84, size * 0.72, size * 0.14, size * 0.14, "S");
    doc.setLineWidth(Math.max(0.4, size * 0.045));
    doc.line(x + size * 0.08, y + size * 0.44, x + size * 0.92, y + size * 0.44);
    doc.line(x + size * 0.32, y + size * 0.10, x + size * 0.32, y + size * 0.28);
    doc.line(x + size * 0.68, y + size * 0.10, x + size * 0.68, y + size * 0.28);
    doc.circle(x + size * 0.34, y + size * 0.61, size * 0.05, "F");
    doc.circle(x + size * 0.66, y + size * 0.61, size * 0.05, "F");
    doc.circle(x + size * 0.34, y + size * 0.78, size * 0.05, "F");
  } else if (kind === "records") {
    const w = size * 0.84;
    const h = size * 0.20;
    const ox = x + size * 0.08;
    doc.roundedRect(ox, y + size * 0.16, w, h, size * 0.09, size * 0.09, "S");
    doc.roundedRect(ox, y + size * 0.44, w, h, size * 0.09, size * 0.09, "S");
    doc.roundedRect(ox, y + size * 0.72, w, h, size * 0.09, size * 0.09, "S");
    doc.circle(ox + size * 0.14, y + size * 0.26, size * 0.04, "F");
    doc.circle(ox + size * 0.14, y + size * 0.54, size * 0.04, "F");
    doc.circle(ox + size * 0.14, y + size * 0.82, size * 0.04, "F");
  } else {
    doc.roundedRect(x + size * 0.16, y + size * 0.06, size * 0.68, size * 0.88, size * 0.09, size * 0.09, "S");
    doc.setLineWidth(Math.max(0.4, size * 0.045));
    doc.line(x + size * 0.30, y + size * 0.34, x + size * 0.70, y + size * 0.34);
    doc.line(x + size * 0.30, y + size * 0.52, x + size * 0.70, y + size * 0.52);
    doc.line(x + size * 0.30, y + size * 0.70, x + size * 0.54, y + size * 0.70);
  }
  doc.setLineJoin("miter");
}
