import type { jsPDF } from "jspdf";
import type { Column, DataRow, ReportConfig, ReportVisual } from "../types.ts";
import {
  formatCompactMetric,
  resolveVisualData,
  type ResolvedVisualData,
} from "../pdf-visuals.ts";
import { BRAND, brandAccent, type PdfFontFamily } from "./brand.ts";
import { buildTypeScale } from "./typography.ts";
import type { PdfRgb } from "./color.ts";

function mixWhite(rgb: PdfRgb, amount: number): PdfRgb {
  return [
    Math.round(rgb[0] + (255 - rgb[0]) * amount),
    Math.round(rgb[1] + (255 - rgb[1]) * amount),
    Math.round(rgb[2] + (255 - rgb[2]) * amount),
  ];
}

function ellipsize(doc: jsPDF, text: string, maxWidth: number): string {
  const clean = text.trim();
  if (!clean) return "";
  if (doc.getTextWidth(clean) <= maxWidth) return clean;
  let end = clean.length;
  while (end > 1 && doc.getTextWidth(`${clean.slice(0, end)}…`) > maxWidth) {
    end -= 1;
  }
  return `${clean.slice(0, Math.max(1, end)).trimEnd()}…`;
}

function drawPolygon(
  doc: jsPDF,
  points: [number, number][],
  fillRgb?: PdfRgb,
  strokeRgb?: PdfRgb,
  lineWidth = 0.75,
) {
  if (points.length < 3) return;
  const segs: number[][] = [];
  for (let i = 1; i < points.length; i += 1) {
    segs.push([points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]]);
  }
  if (fillRgb) doc.setFillColor(...fillRgb);
  if (strokeRgb) {
    doc.setDrawColor(...strokeRgb);
    doc.setLineWidth(lineWidth);
  }
  const style = fillRgb && strokeRgb ? "FD" : fillRgb ? "F" : "S";
  doc.lines(segs, points[0]![0], points[0]![1], [1, 1], style, true);
}

function drawPolyline(
  doc: jsPDF,
  points: [number, number][],
  strokeRgb: PdfRgb,
  lineWidth = 1.6,
) {
  if (points.length < 2) return;
  doc.setDrawColor(...strokeRgb);
  doc.setLineWidth(lineWidth);
  doc.setLineCap("round");
  doc.setLineJoin("round");
  const segs: number[][] = [];
  for (let i = 1; i < points.length; i += 1) {
    segs.push([points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]]);
  }
  doc.lines(segs, points[0]![0], points[0]![1], [1, 1], "S", false);
  doc.setLineCap("butt");
  doc.setLineJoin("miter");
}

function drawDashedLine(doc: jsPDF, x1: number, y1: number, x2: number, y2: number, dash = 2.5, gap = 2.5) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len <= 0.1) return;
  const ux = dx / len;
  const uy = dy / len;
  let cursor = 0;
  while (cursor < len) {
    const segEnd = Math.min(len, cursor + dash);
    doc.line(x1 + ux * cursor, y1 + uy * cursor, x1 + ux * segEnd, y1 + uy * segEnd);
    cursor += dash + gap;
  }
}

function drawRoundedTopBar(doc: jsPDF, x: number, y: number, w: number, h: number, radius: number, fillRgb: PdfRgb) {
  if (w <= 0.3 || h <= 0.3) return;
  const r = Math.min(radius, w * 0.45, h * 0.45);
  if (r < 0.8) {
    doc.setFillColor(...fillRgb);
    doc.rect(x, y, w, h, "F");
    return;
  }
  const pts: [number, number][] = [
    [x, y + h],
    [x, y + r],
    [x + r * 0.29, y + r * 0.29],
    [x + r, y],
    [x + w - r, y],
    [x + w - r * 0.29, y + r * 0.29],
    [x + w, y + r],
    [x + w, y + h],
  ];
  drawPolygon(doc, pts, fillRgb);
}

function drawRoundedRightBar(doc: jsPDF, x: number, y: number, w: number, h: number, radius: number, fillRgb: PdfRgb) {
  if (w <= 0.3 || h <= 0.3) return;
  const r = Math.min(radius, w * 0.45, h * 0.45);
  if (r < 0.8) {
    doc.setFillColor(...fillRgb);
    doc.rect(x, y, w, h, "F");
    return;
  }
  const pts: [number, number][] = [
    [x, y],
    [x + w - r, y],
    [x + w - r * 0.29, y + r * 0.29],
    [x + w, y + r],
    [x + w, y + h - r],
    [x + w - r * 0.29, y + h - r * 0.29],
    [x + w - r, y + h],
    [x, y + h],
  ];
  drawPolygon(doc, pts, fillRgb);
}

function drawAnnularSlice(
  doc: jsPDF,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startRad: number,
  endRad: number,
  fillRgb: PdfRgb,
  strokeRgb: PdfRgb = BRAND.white,
  lineWidth = 1.1,
) {
  const span = endRad - startRad;
  if (span <= 0.005) return;
  if (span >= Math.PI * 1.995) {
    doc.setFillColor(...fillRgb);
    doc.circle(cx, cy, outerR, "F");
    if (innerR > 0.5) {
      doc.setFillColor(...BRAND.white);
      doc.circle(cx, cy, innerR, "F");
    }
    return;
  }
  const steps = Math.max(8, Math.ceil(span / 0.065));
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = startRad + (span * i) / steps;
    pts.push([cx + Math.cos(a) * outerR, cy + Math.sin(a) * outerR]);
  }
  if (innerR <= 0.3) {
    pts.push([cx, cy]);
  } else {
    for (let i = steps; i >= 0; i -= 1) {
      const a = startRad + (span * i) / steps;
      pts.push([cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR]);
    }
  }
  drawPolygon(doc, pts, fillRgb, strokeRgb, lineWidth);
}

function drawCardFrame(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  subtitle: string,
  accentRgb: PdfRgb,
  font: PdfFontFamily,
  baseSize: number,
): { px: number; py: number; pw: number; ph: number } {
  doc.setFillColor(...BRAND.white);
  doc.setDrawColor(...BRAND.cardBorder);
  doc.setLineWidth(0.7);
  doc.roundedRect(x, y, w, h, 5, 5, "FD");

  const pad = 11;
  const headerTop = y + 10;
  const titleSize = Math.min(11.5, Math.max(8.5, baseSize + 0.8));
  const subSize = Math.min(8.5, Math.max(6.5, baseSize - 1.5));

  // Quiet accent dot + crisp title
  doc.setFillColor(...accentRgb);
  doc.circle(x + pad + 2.5, headerTop + titleSize * 0.35, 2.3, "F");

  doc.setFont(font, "bold");
  doc.setFontSize(titleSize);
  doc.setTextColor(...BRAND.navy);
  const titleText = ellipsize(doc, title, w - pad * 2 - 10);
  doc.text(titleText, x + pad + 8.5, headerTop + titleSize * 0.72);

  let dividerY = headerTop + titleSize + 5;
  if (subtitle) {
    doc.setFont(font, "normal");
    doc.setFontSize(subSize);
    doc.setTextColor(...BRAND.slate);
    const subText = ellipsize(doc, subtitle, w - pad * 2);
    doc.text(subText, x + pad, headerTop + titleSize + subSize * 1.15);
    dividerY = headerTop + titleSize + subSize + 7;
  }

  doc.setDrawColor(...BRAND.hairline);
  doc.setLineWidth(0.45);
  doc.line(x + pad, dividerY, x + w - pad, dividerY);

  const py = dividerY + 8;
  const ph = Math.max(40, y + h - pad - py);
  return { px: x + pad, py, pw: w - pad * 2, ph };
}

function drawBarVisual(
  doc: jsPDF,
  data: Extract<ResolvedVisualData, { kind: "category" }>,
  visual: ReportVisual,
  px: number,
  py: number,
  pw: number,
  ph: number,
  font: PdfFontFamily,
  baseSize: number,
) {
  const items = data.items;
  const labelSize = Math.max(6, Math.min(7.5, baseSize - 1.8));
  const minVal = Math.min(0, data.minValue);
  const maxVal = Math.max(0, data.maxValue) || 1;
  const span = Math.max(1e-6, maxVal - minVal);
  const ticks = 4;
  const tickValues = Array.from({ length: ticks + 1 }, (_, i) => minVal + (span * i) / ticks);
  doc.setFont(font, "normal");
  doc.setFontSize(labelSize);
  const maxTickW = Math.max(...tickValues.map((v) => doc.getTextWidth(formatCompactMetric(v, data.format, data.isCount))));
  const yAxisW = Math.min(pw * 0.28, maxTickW + 6);
  const chartX = px + yAxisW;
  const chartW = pw - yAxisW - 2;
  const bottomPad = labelSize + 7;
  const topPad = visual.showValues ? labelSize + 5 : 4;
  const chartY = py + topPad;
  const chartH = Math.max(30, ph - topPad - bottomPad);
  const zeroY = chartY + chartH * (maxVal / span);

  for (const tv of tickValues) {
    const ty = chartY + chartH * ((maxVal - tv) / span);
    doc.setDrawColor(...(Math.abs(tv) < 1e-9 ? BRAND.hairline : ([236, 241, 247] as PdfRgb)));
    doc.setLineWidth(Math.abs(tv) < 1e-9 ? 0.65 : 0.45);
    doc.line(chartX, ty, chartX + chartW, ty);
    doc.setFont(font, "normal");
    doc.setFontSize(labelSize);
    doc.setTextColor(...BRAND.slate);
    doc.text(formatCompactMetric(tv, data.format, data.isCount), chartX - 4, ty + labelSize * 0.32, { align: "right" });
  }

  const slotW = chartW / items.length;
  const barW = Math.max(4, Math.min(28, slotW * 0.62));
  const primary = data.paletteRgb[0]!;

  items.forEach((item, idx) => {
    const cx = chartX + idx * slotW + slotW / 2;
    const bx = cx - barW / 2;
    const valY = chartY + chartH * ((maxVal - item.value) / span);
    const bh = Math.max(1.2, Math.abs(zeroY - valY));
    const color = item.value < 0 ? ([210, 62, 62] as PdfRgb) : (data.paletteRgb[idx % Math.min(3, data.paletteRgb.length)] ?? primary);
    if (item.value >= 0) {
      drawRoundedTopBar(doc, bx, valY, barW, bh, 2.2, color);
    } else {
      doc.setFillColor(...color);
      doc.rect(bx, zeroY, barW, bh, "F");
    }
    if (visual.showValues !== false) {
      doc.setFont(font, "bold");
      doc.setFontSize(Math.max(5.5, labelSize - 0.5));
      doc.setTextColor(...BRAND.ink);
      const valYLabel = item.value >= 0 ? valY - 2.5 : zeroY + bh + labelSize;
      doc.text(ellipsize(doc, item.formattedValue, slotW + 4), cx, valYLabel, { align: "center" });
    }
    doc.setFont(font, "normal");
    doc.setFontSize(labelSize);
    doc.setTextColor(...BRAND.slate);
    doc.text(ellipsize(doc, item.label, Math.max(12, slotW - 3)), cx, chartY + chartH + labelSize + 2, { align: "center" });
  });
}

function drawHorizontalBarVisual(
  doc: jsPDF,
  data: Extract<ResolvedVisualData, { kind: "category" }>,
  px: number,
  py: number,
  pw: number,
  ph: number,
  font: PdfFontFamily,
  baseSize: number,
) {
  const maxRows = Math.max(3, Math.floor(ph / 11));
  const items = data.items.slice(0, Math.min(data.items.length, maxRows));
  const rowH = ph / items.length;
  const labelSize = Math.max(6.5, Math.min(8, baseSize - 1.2));
  const maxAbs = Math.max(1e-6, ...items.map((i) => Math.abs(i.value)));

  doc.setFont(font, "bold");
  doc.setFontSize(labelSize);
  const maxValW = Math.max(...items.map((i) => doc.getTextWidth(`${i.formattedValue} (${i.sharePct.toFixed(0)}%)`)));
  const rightW = Math.min(pw * 0.34, maxValW + 6);
  const labelW = Math.min(pw * 0.34, 95);
  const barAreaX = px + labelW + 6;
  const barAreaW = Math.max(30, pw - labelW - rightW - 12);

  items.forEach((item, idx) => {
    const cy = py + idx * rowH + rowH / 2;
    const barH = Math.min(10, Math.max(5.5, rowH * 0.44));
    const barY = cy - barH / 2;
    const color = data.paletteRgb[idx % data.paletteRgb.length] ?? data.paletteRgb[0]!;

    doc.setFont(font, "bold");
    doc.setFontSize(labelSize - 0.8);
    doc.setTextColor(...BRAND.slate);
    doc.text(`${String(idx + 1).padStart(2, "0")}`, px, cy + labelSize * 0.3);

    doc.setFont(font, "normal");
    doc.setFontSize(labelSize);
    doc.setTextColor(...BRAND.ink);
    doc.text(ellipsize(doc, item.label, labelW - 14), px + 14, cy + labelSize * 0.32);

    // Track
    doc.setFillColor(...BRAND.mist);
    doc.roundedRect(barAreaX, barY, barAreaW, barH, barH / 2, barH / 2, "F");

    // Filled bar
    const fillW = Math.max(2.5, (Math.abs(item.value) / maxAbs) * barAreaW);
    drawRoundedRightBar(doc, barAreaX, barY, fillW, barH, barH / 2, color);

    // Tabular right readout
    doc.setFont(font, "bold");
    doc.setFontSize(labelSize);
    doc.setTextColor(...BRAND.navy);
    doc.text(`${item.formattedValue}`, px + pw, cy + labelSize * 0.32, { align: "right" });
  });
}

function drawGroupedBarVisual(
  doc: jsPDF,
  data: Extract<ResolvedVisualData, { kind: "grouped_bar" }>,
  px: number,
  py: number,
  pw: number,
  ph: number,
  font: PdfFontFamily,
  baseSize: number,
) {
  const { categories, seriesNames, matrix, maxValue } = data.series;
  const labelSize = Math.max(6, Math.min(7.5, baseSize - 1.8));
  // Legend row at top of plot
  let lx = px;
  const legendH = 14;
  doc.setFont(font, "normal");
  doc.setFontSize(labelSize);
  seriesNames.forEach((name, sIdx) => {
    const color = data.paletteRgb[sIdx % data.paletteRgb.length]!;
    const text = ellipsize(doc, name, 78);
    const itemW = 10 + doc.getTextWidth(text) + 10;
    if (lx + itemW <= px + pw) {
      doc.setFillColor(...color);
      doc.roundedRect(lx, py + 1.5, 6.5, 6.5, 1.5, 1.5, "F");
      doc.setTextColor(...BRAND.ink);
      doc.text(text, lx + 9.5, py + 6.8);
      lx += itemW;
    }
  });

  const ticks = 4;
  const tickVals = Array.from({ length: ticks + 1 }, (_, i) => (maxValue * i) / ticks);
  const maxTickW = Math.max(...tickVals.map((v) => doc.getTextWidth(formatCompactMetric(v, data.format, data.isCount))));
  const yAxisW = Math.min(pw * 0.24, maxTickW + 6);
  const chartX = px + yAxisW;
  const chartW = pw - yAxisW - 2;
  const chartY = py + legendH + 2;
  const chartH = Math.max(30, ph - legendH - labelSize - 10);

  for (const tv of tickVals) {
    const ty = chartY + chartH * (1 - tv / maxValue);
    doc.setDrawColor(...(tv === 0 ? BRAND.hairline : ([236, 241, 247] as PdfRgb)));
    doc.setLineWidth(tv === 0 ? 0.65 : 0.45);
    doc.line(chartX, ty, chartX + chartW, ty);
    doc.setFont(font, "normal");
    doc.setFontSize(labelSize);
    doc.setTextColor(...BRAND.slate);
    doc.text(formatCompactMetric(tv, data.format, data.isCount), chartX - 4, ty + labelSize * 0.32, { align: "right" });
  }

  const groupW = chartW / categories.length;
  const innerGroupW = groupW * 0.72;
  const gap = 1.5;
  const barW = Math.max(2.5, Math.min(16, (innerGroupW - gap * (seriesNames.length - 1)) / seriesNames.length));
  const totalBarsW = barW * seriesNames.length + gap * (seriesNames.length - 1);

  categories.forEach((cat, cIdx) => {
    const groupCenter = chartX + cIdx * groupW + groupW / 2;
    const startX = groupCenter - totalBarsW / 2;
    seriesNames.forEach((_, sIdx) => {
      const v = Math.max(0, matrix[sIdx]?.[cIdx] ?? 0);
      const bh = (v / maxValue) * chartH;
      const bx = startX + sIdx * (barW + gap);
      const by = chartY + chartH - bh;
      const color = data.paletteRgb[sIdx % data.paletteRgb.length]!;
      drawRoundedTopBar(doc, bx, by, barW, Math.max(1, bh), 1.5, color);
    });
    doc.setFont(font, "normal");
    doc.setFontSize(labelSize);
    doc.setTextColor(...BRAND.slate);
    doc.text(ellipsize(doc, cat, Math.max(14, groupW - 3)), groupCenter, chartY + chartH + labelSize + 2, { align: "center" });
  });
}

function drawTrendVisual(
  doc: jsPDF,
  data: Extract<ResolvedVisualData, { kind: "trend" }>,
  visual: ReportVisual,
  px: number,
  py: number,
  pw: number,
  ph: number,
  font: PdfFontFamily,
  baseSize: number,
) {
  const pts = data.points;
  const labelSize = Math.max(6, Math.min(7.5, baseSize - 1.8));
  const primary = data.paletteRgb[0]!;
  const areaFill = mixWhite(primary, 0.85);

  // Header stat strip inside top right of plot area
  const statsText = data.deltaPct !== null
    ? `${data.deltaPct >= 0 ? "+" : ""}${data.deltaPct.toFixed(1)}% change  ·  Avg ${formatCompactMetric(data.avgValue, data.format, data.isCount)}`
    : `Avg ${formatCompactMetric(data.avgValue, data.format, data.isCount)}`;
  doc.setFont(font, "bold");
  doc.setFontSize(labelSize);
  doc.setTextColor(...(data.deltaPct !== null && data.deltaPct < 0 ? ([190, 50, 50] as PdfRgb) : primary));
  doc.text(statsText, px + pw, py + labelSize, { align: "right" });

  const minVal = Math.min(data.minValue, 0 < data.minValue && data.minValue < data.maxValue * 0.25 ? 0 : data.minValue);
  const maxVal = data.maxValue === minVal ? minVal + 1 : data.maxValue;
  const span = maxVal - minVal;
  const ticks = 4;
  const tickValues = Array.from({ length: ticks + 1 }, (_, i) => minVal + (span * i) / ticks);
  doc.setFont(font, "normal");
  doc.setFontSize(labelSize);
  const maxTickW = Math.max(...tickValues.map((v) => doc.getTextWidth(formatCompactMetric(v, data.format, data.isCount))));
  const yAxisW = Math.min(pw * 0.22, maxTickW + 6);
  const chartX = px + yAxisW;
  const chartW = pw - yAxisW - 6;
  const chartY = py + labelSize + 8;
  const chartH = Math.max(30, ph - labelSize * 2 - 15);

  for (const tv of tickValues) {
    const ty = chartY + chartH * (1 - (tv - minVal) / span);
    doc.setDrawColor(...([236, 241, 247] as PdfRgb));
    doc.setLineWidth(0.45);
    doc.line(chartX, ty, chartX + chartW, ty);
    doc.setFont(font, "normal");
    doc.setFontSize(labelSize);
    doc.setTextColor(...BRAND.slate);
    doc.text(formatCompactMetric(tv, data.format, data.isCount), chartX - 4, ty + labelSize * 0.32, { align: "right" });
  }

  // Average dashed reference line
  const avgY = chartY + chartH * (1 - (data.avgValue - minVal) / span);
  doc.setDrawColor(...BRAND.hairline);
  doc.setLineWidth(0.6);
  drawDashedLine(doc, chartX, avgY, chartX + chartW, avgY, 3, 2.5);

  const coords: [number, number][] = pts.map((pt, i) => [
    chartX + (pts.length === 1 ? chartW / 2 : (chartW * i) / (pts.length - 1)),
    chartY + chartH * (1 - (pt.value - minVal) / span),
  ]);

  if (data.type === "area" && coords.length >= 2) {
    const poly: [number, number][] = [
      [coords[0]![0], chartY + chartH],
      ...coords,
      [coords[coords.length - 1]![0], chartY + chartH],
    ];
    drawPolygon(doc, poly, areaFill);
  }

  drawPolyline(doc, coords, primary, 1.85);

  // Peak highlight + subtle point markers
  let peakIdx = 0;
  pts.forEach((p, i) => { if (p.value > pts[peakIdx]!.value) peakIdx = i; });
  coords.forEach(([cx, cy], idx) => {
    if (pts.length <= 22 || idx === peakIdx || idx === 0 || idx === pts.length - 1) {
      doc.setFillColor(...BRAND.white);
      doc.setDrawColor(...primary);
      doc.setLineWidth(idx === peakIdx ? 1.4 : 1.0);
      doc.circle(cx, cy, idx === peakIdx ? 2.7 : 1.9, "FD");
    }
  });

  if (visual.showValues !== false) {
    const [pkX, pkY] = coords[peakIdx]!;
    doc.setFont(font, "bold");
    doc.setFontSize(Math.max(5.8, labelSize - 0.3));
    doc.setTextColor(...BRAND.navy);
    const align = peakIdx === 0 ? "left" : peakIdx === pts.length - 1 ? "right" : "center";
    doc.text(`Peak: ${pts[peakIdx]!.formattedValue}`, pkX, Math.max(chartY + 6, pkY - 5), { align });
  }

  // Evenly spaced X ticks
  const maxXTicks = Math.min(pts.length, Math.max(2, Math.floor(chartW / 46)));
  const xTickIndices = new Set<number>([0, pts.length - 1]);
  for (let i = 1; i < maxXTicks - 1; i += 1) {
    xTickIndices.add(Math.round((i * (pts.length - 1)) / (maxXTicks - 1)));
  }
  doc.setFont(font, "normal");
  doc.setFontSize(labelSize);
  doc.setTextColor(...BRAND.slate);
  for (const idx of xTickIndices) {
    const [cx] = coords[idx]!;
    const align = idx === 0 ? "left" : idx === pts.length - 1 ? "right" : "center";
    doc.text(ellipsize(doc, pts[idx]!.label, 48), cx, chartY + chartH + labelSize + 3, { align });
  }
}

function drawDonutOrPieVisual(
  doc: jsPDF,
  data: Extract<ResolvedVisualData, { kind: "category" }>,
  px: number,
  py: number,
  pw: number,
  ph: number,
  font: PdfFontFamily,
  baseSize: number,
) {
  const isDonut = data.type === "donut";
  const items = data.items;
  const sideBySide = pw >= 190;
  const ringAreaW = sideBySide ? Math.min(ph * 1.05, pw * 0.44) : pw;
  const ringAreaH = sideBySide ? ph : ph * 0.56;
  const outerR = Math.max(22, Math.min(ringAreaW, ringAreaH) * 0.45);
  const innerR = isDonut ? outerR * 0.57 : 0;
  const cx = px + ringAreaW / 2;
  const cy = py + ringAreaH / 2;
  const absTotal = Math.max(1e-6, items.reduce((s, i) => s + Math.abs(i.value), 0));

  let angle = -Math.PI / 2;
  items.forEach((item, idx) => {
    const slice = (Math.abs(item.value) / absTotal) * Math.PI * 2;
    const color = data.paletteRgb[idx % data.paletteRgb.length]!;
    drawAnnularSlice(doc, cx, cy, outerR, innerR, angle, angle + slice, color, BRAND.white, 1.2);
    if (!isDonut && item.sharePct >= 10) {
      const mid = angle + slice / 2;
      const lr = outerR * 0.64;
      doc.setFont(font, "bold");
      doc.setFontSize(Math.max(5.8, baseSize - 2));
      doc.setTextColor(...BRAND.white);
      doc.text(`${item.sharePct.toFixed(0)}%`, cx + Math.cos(mid) * lr, cy + Math.sin(mid) * lr + 2, { align: "center" });
    }
    angle += slice;
  });

  if (isDonut) {
    const totalSize = Math.min(11, Math.max(7.5, outerR * 0.28));
    doc.setFont(font, "bold");
    doc.setFontSize(totalSize);
    doc.setTextColor(...BRAND.navy);
    doc.text(ellipsize(doc, data.formattedTotal, innerR * 1.75), cx, cy + totalSize * 0.22, { align: "center" });
    doc.setFont(font, "normal");
    doc.setFontSize(Math.max(5.5, totalSize * 0.62));
    doc.setTextColor(...BRAND.slate);
    doc.text("TOTAL", cx, cy - totalSize * 0.68, { align: "center" });
  }

  // Right-side (or bottom) structured legend
  const legX = sideBySide ? px + ringAreaW + 10 : px;
  const legY = sideBySide ? py + 4 : py + ringAreaH + 6;
  const legW = sideBySide ? pw - ringAreaW - 10 : pw;
  const legH = sideBySide ? ph - 8 : ph - ringAreaH - 6;
  const visibleItems = items.slice(0, Math.min(items.length, Math.max(3, Math.floor(legH / 9))));
  const rowH = Math.min(18, legH / Math.max(1, visibleItems.length));
  const labelSize = Math.max(6.2, Math.min(8, baseSize - 1.3));

  visibleItems.forEach((item, idx) => {
    const ry = legY + idx * rowH + rowH * 0.55;
    const color = data.paletteRgb[idx % data.paletteRgb.length]!;
    doc.setFillColor(...color);
    doc.roundedRect(legX, ry - 4.5, 6.5, 6.5, 1.5, 1.5, "F");

    const rightTxt = `${item.formattedValue} · ${item.sharePct.toFixed(0)}%`;
    doc.setFont(font, "bold");
    doc.setFontSize(labelSize);
    const rightW = doc.getTextWidth(rightTxt);
    doc.setTextColor(...BRAND.navy);
    doc.text(rightTxt, legX + legW, ry + 0.5, { align: "right" });

    doc.setFont(font, "normal");
    doc.setTextColor(...BRAND.ink);
    doc.text(ellipsize(doc, item.label, Math.max(20, legW - rightW - 15)), legX + 10, ry + 0.5);
  });
}

function drawScatterVisual(
  doc: jsPDF,
  data: Extract<ResolvedVisualData, { kind: "scatter" }>,
  visual: ReportVisual,
  px: number,
  py: number,
  pw: number,
  ph: number,
  font: PdfFontFamily,
  baseSize: number,
) {
  const labelSize = Math.max(6, Math.min(7.5, baseSize - 1.8));
  const primary = data.paletteRgb[0]!;
  const dotFill = mixWhite(primary, 0.35);

  if (data.regression) {
    doc.setFont(font, "bold");
    doc.setFontSize(labelSize);
    doc.setTextColor(...BRAND.slate);
    doc.text(`r = ${data.regression.r.toFixed(2)}  ·  R² = ${data.regression.r2.toFixed(2)}`, px + pw, py + labelSize, { align: "right" });
  }

  const ySpan = Math.max(1e-6, data.yMax - data.yMin);
  const xSpan = Math.max(1e-6, data.xMax - data.xMin);
  const yTicks = [data.yMin, data.yMin + ySpan * 0.5, data.yMax];
  doc.setFont(font, "normal");
  doc.setFontSize(labelSize);
  const maxTickW = Math.max(...yTicks.map((v) => doc.getTextWidth(formatCompactMetric(v, data.yFormat))));
  const yAxisW = Math.min(pw * 0.24, maxTickW + 6);
  const chartX = px + yAxisW;
  const chartW = pw - yAxisW - 6;
  const chartY = py + labelSize + 8;
  const chartH = Math.max(30, ph - labelSize * 2 - 16);

  for (const tv of yTicks) {
    const ty = chartY + chartH * (1 - (tv - data.yMin) / ySpan);
    doc.setDrawColor(...([236, 241, 247] as PdfRgb));
    doc.setLineWidth(0.45);
    doc.line(chartX, ty, chartX + chartW, ty);
    doc.setTextColor(...BRAND.slate);
    doc.text(formatCompactMetric(tv, data.yFormat), chartX - 4, ty + labelSize * 0.32, { align: "right" });
  }

  // Axis frame
  doc.setDrawColor(...BRAND.hairline);
  doc.setLineWidth(0.6);
  doc.line(chartX, chartY + chartH, chartX + chartW, chartY + chartH);
  doc.line(chartX, chartY, chartX, chartY + chartH);

  // Regression line
  if (visual.showTrendline !== false && data.regression) {
    const { slope, intercept } = data.regression;
    const yAtMin = Math.max(data.yMin, Math.min(data.yMax, slope * data.xMin + intercept));
    const yAtMax = Math.max(data.yMin, Math.min(data.yMax, slope * data.xMax + intercept));
    const x1 = chartX;
    const y1 = chartY + chartH * (1 - (yAtMin - data.yMin) / ySpan);
    const x2 = chartX + chartW;
    const y2 = chartY + chartH * (1 - (yAtMax - data.yMin) / ySpan);
    doc.setDrawColor(...(data.paletteRgb[3] ?? BRAND.navy));
    doc.setLineWidth(1.0);
    drawDashedLine(doc, x1, y1, x2, y2, 3, 2);
  }

  // Points
  for (const pt of data.points) {
    const cx = chartX + ((pt.x - data.xMin) / xSpan) * chartW;
    const cy = chartY + chartH * (1 - (pt.y - data.yMin) / ySpan);
    doc.setFillColor(...dotFill);
    doc.setDrawColor(...primary);
    doc.setLineWidth(0.5);
    doc.circle(cx, cy, 2.2, "FD");
  }

  doc.setFont(font, "normal");
  doc.setFontSize(labelSize);
  doc.setTextColor(...BRAND.slate);
  doc.text(formatCompactMetric(data.xMin, data.xFormat), chartX, chartY + chartH + labelSize + 3, { align: "left" });
  doc.text(ellipsize(doc, data.xLabel, chartW * 0.45), chartX + chartW / 2, chartY + chartH + labelSize + 3, { align: "center" });
  doc.text(formatCompactMetric(data.xMax, data.xFormat), chartX + chartW, chartY + chartH + labelSize + 3, { align: "right" });
}

function drawHistogramVisual(
  doc: jsPDF,
  data: Extract<ResolvedVisualData, { kind: "histogram" }>,
  px: number,
  py: number,
  pw: number,
  ph: number,
  font: PdfFontFamily,
  baseSize: number,
) {
  const labelSize = Math.max(6, Math.min(7.5, baseSize - 1.8));
  const primary = data.paletteRgb[0]!;
  doc.setFont(font, "bold");
  doc.setFontSize(labelSize);
  doc.setTextColor(...BRAND.slate);
  doc.text(
    `Mean ${formatCompactMetric(data.mean, data.format)} · Median ${formatCompactMetric(data.median, data.format)} · n=${data.count.toLocaleString()}`,
    px + pw,
    py + labelSize,
    { align: "right" },
  );

  const ticks = 4;
  const maxC = Math.max(1, data.maxBinCount);
  const tickVals = Array.from({ length: ticks + 1 }, (_, i) => Math.round((maxC * i) / ticks));
  doc.setFont(font, "normal");
  doc.setFontSize(labelSize);
  const yAxisW = Math.max(...tickVals.map((v) => doc.getTextWidth(String(v)))) + 6;
  const chartX = px + yAxisW;
  const chartW = pw - yAxisW - 2;
  const chartY = py + labelSize + 8;
  const chartH = Math.max(30, ph - labelSize * 2 - 15);

  for (const tv of tickVals) {
    const ty = chartY + chartH * (1 - tv / maxC);
    doc.setDrawColor(...(tv === 0 ? BRAND.hairline : ([236, 241, 247] as PdfRgb)));
    doc.setLineWidth(tv === 0 ? 0.65 : 0.45);
    doc.line(chartX, ty, chartX + chartW, ty);
    doc.setTextColor(...BRAND.slate);
    doc.text(String(tv), chartX - 4, ty + labelSize * 0.32, { align: "right" });
  }

  const slotW = chartW / data.bins.length;
  const barW = Math.max(3, slotW - 2);
  data.bins.forEach((bin, idx) => {
    const bx = chartX + idx * slotW + (slotW - barW) / 2;
    const bh = (bin.count / maxC) * chartH;
    if (bh > 0.4) {
      drawRoundedTopBar(doc, bx, chartY + chartH - bh, barW, bh, 1.8, primary);
    }
    if (idx === 0 || idx === data.bins.length - 1 || idx % Math.ceil(data.bins.length / 4) === 0) {
      doc.setFont(font, "normal");
      doc.setFontSize(labelSize);
      doc.setTextColor(...BRAND.slate);
      doc.text(ellipsize(doc, bin.label, slotW * 1.4), bx + barW / 2, chartY + chartH + labelSize + 3, { align: "center" });
    }
  });

  // Mean vertical reference marker
  const firstFrom = data.bins[0]!.from;
  const lastTo = data.bins[data.bins.length - 1]!.to;
  if (lastTo > firstFrom && data.mean >= firstFrom && data.mean <= lastTo) {
    const mx = chartX + ((data.mean - firstFrom) / (lastTo - firstFrom)) * chartW;
    doc.setDrawColor(...BRAND.navy);
    doc.setLineWidth(0.9);
    drawDashedLine(doc, mx, chartY, mx, chartY + chartH, 2.5, 2);
  }
}

function drawWaterfallVisual(
  doc: jsPDF,
  data: Extract<ResolvedVisualData, { kind: "category" }>,
  px: number,
  py: number,
  pw: number,
  ph: number,
  font: PdfFontFamily,
  baseSize: number,
) {
  const labelSize = Math.max(6, Math.min(7.5, baseSize - 1.8));
  let running = 0;
  const steps = data.items.map((item) => {
    const start = running;
    const end = running + item.value;
    running = end;
    return { label: item.label, value: item.value, formatted: item.formattedValue, start, end, isTotal: false };
  });
  steps.push({ label: "Net Total", value: running, formatted: data.formattedTotal, start: 0, end: running, isTotal: true });

  const allY = [0, ...steps.flatMap((s) => [s.start, s.end])];
  const minVal = Math.min(...allY);
  const maxVal = Math.max(...allY) === minVal ? minVal + 1 : Math.max(...allY);
  const span = maxVal - minVal;
  const ticks = 4;
  const tickValues = Array.from({ length: ticks + 1 }, (_, i) => minVal + (span * i) / ticks);
  doc.setFont(font, "normal");
  doc.setFontSize(labelSize);
  const maxTickW = Math.max(...tickValues.map((v) => doc.getTextWidth(formatCompactMetric(v, data.format, data.isCount))));
  const yAxisW = Math.min(pw * 0.24, maxTickW + 6);
  const chartX = px + yAxisW;
  const chartW = pw - yAxisW - 2;
  const chartY = py + labelSize + 5;
  const chartH = Math.max(30, ph - labelSize * 2 - 12);
  const yOf = (v: number) => chartY + chartH * ((maxVal - v) / span);

  for (const tv of tickValues) {
    const ty = yOf(tv);
    doc.setDrawColor(...(Math.abs(tv) < 1e-9 ? BRAND.hairline : ([236, 241, 247] as PdfRgb)));
    doc.setLineWidth(Math.abs(tv) < 1e-9 ? 0.65 : 0.45);
    doc.line(chartX, ty, chartX + chartW, ty);
    doc.setTextColor(...BRAND.slate);
    doc.text(formatCompactMetric(tv, data.format, data.isCount), chartX - 4, ty + labelSize * 0.32, { align: "right" });
  }

  const slotW = chartW / steps.length;
  const barW = Math.max(6, Math.min(30, slotW * 0.58));
  const posColor: PdfRgb = [13, 148, 136];
  const negColor: PdfRgb = [214, 64, 64];

  steps.forEach((step, idx) => {
    const cx = chartX + idx * slotW + slotW / 2;
    const bx = cx - barW / 2;
    const yTop = yOf(Math.max(step.start, step.end));
    const yBot = yOf(Math.min(step.start, step.end));
    const bh = Math.max(1.5, yBot - yTop);
    const fill: PdfRgb = step.isTotal ? BRAND.navy : step.value >= 0 ? posColor : negColor;

    doc.setFillColor(...fill);
    doc.roundedRect(bx, yTop, barW, bh, 1.5, 1.5, "F");

    if (!step.isTotal && idx < steps.length - 1) {
      const nextCx = chartX + (idx + 1) * slotW + slotW / 2;
      const connY = yOf(step.end);
      doc.setDrawColor(...BRAND.hairline);
      doc.setLineWidth(0.5);
      drawDashedLine(doc, bx + barW, connY, nextCx - barW / 2, connY, 2, 1.5);
    }

    doc.setFont(font, "bold");
    doc.setFontSize(Math.max(5.5, labelSize - 0.4));
    doc.setTextColor(...BRAND.ink);
    doc.text(ellipsize(doc, step.formatted, slotW + 2), cx, yTop - 2.5, { align: "center" });

    doc.setFont(font, step.isTotal ? "bold" : "normal");
    doc.setFontSize(labelSize);
    doc.setTextColor(...(step.isTotal ? BRAND.navy : BRAND.slate));
    doc.text(ellipsize(doc, step.label, Math.max(14, slotW - 2)), cx, chartY + chartH + labelSize + 2, { align: "center" });
  });
}

function drawGaugeVisual(
  doc: jsPDF,
  data: Extract<ResolvedVisualData, { kind: "gauge" }>,
  px: number,
  py: number,
  pw: number,
  ph: number,
  font: PdfFontFamily,
  baseSize: number,
) {
  const pct = Math.max(0, Math.min(100, data.attainmentPct));
  const primary = data.paletteRgb[0]!;
  const outerR = Math.max(28, Math.min(pw * 0.36, (ph - 26) * 0.86));
  const innerR = outerR * 0.68;
  const cx = px + pw / 2;
  const cy = py + Math.min(ph - 24, outerR + 12);

  // Full 180-deg track (from PI to 2*PI)
  drawAnnularSlice(doc, cx, cy, outerR, innerR, Math.PI, Math.PI * 2, BRAND.mist, BRAND.cardBorder, 0.5);
  if (pct > 0.5) {
    drawAnnularSlice(doc, cx, cy, outerR, innerR, Math.PI, Math.PI + (Math.PI * pct) / 100, primary, primary, 0.2);
  }

  // Center readout
  const pctSize = Math.min(16, Math.max(11, outerR * 0.34));
  doc.setFont(font, "bold");
  doc.setFontSize(pctSize);
  doc.setTextColor(...BRAND.navy);
  doc.text(`${data.attainmentPct.toFixed(0)}%`, cx, cy - outerR * 0.16, { align: "center" });

  doc.setFont(font, "normal");
  doc.setFontSize(Math.max(6.5, baseSize - 1.5));
  doc.setTextColor(...BRAND.slate);
  doc.text("OF TARGET", cx, cy + 1, { align: "center" });

  // Actual vs Target footer row
  const footY = Math.min(py + ph - 4, cy + 18);
  const footSize = Math.max(7, Math.min(8.5, baseSize - 0.5));
  doc.setFont(font, "bold");
  doc.setFontSize(footSize);
  doc.setTextColor(...BRAND.navy);
  doc.text(`Actual: ${data.formattedActual}`, cx - 6, footY, { align: "right" });
  doc.setFont(font, "normal");
  doc.setTextColor(...BRAND.slate);
  doc.text(`Target: ${data.formattedTarget}`, cx + 6, footY, { align: "left" });
}

function drawKpiSparklineVisual(
  doc: jsPDF,
  data: Extract<ResolvedVisualData, { kind: "kpi_sparkline" }>,
  px: number,
  py: number,
  pw: number,
  ph: number,
  font: PdfFontFamily,
  baseSize: number,
) {
  const primary = data.paletteRgb[0]!;
  const areaFill = mixWhite(primary, 0.85);
  const heroSize = Math.min(22, Math.max(14, baseSize + 9));

  doc.setFont(font, "bold");
  doc.setFontSize(heroSize);
  doc.setTextColor(...BRAND.navy);
  doc.text(ellipsize(doc, data.headline, pw * 0.7), px, py + heroSize * 0.88);

  if (data.deltaPct !== null) {
    const deltaText = `${data.deltaPct >= 0 ? "+" : ""}${data.deltaPct.toFixed(1)}%`;
    doc.setFont(font, "bold");
    doc.setFontSize(Math.max(7, baseSize - 1));
    doc.setTextColor(...(data.deltaPct < 0 ? ([190, 50, 50] as PdfRgb) : ([13, 148, 136] as PdfRgb)));
    doc.text(deltaText, px + pw, py + heroSize * 0.65, { align: "right" });
  }

  // Sparkline plot area in the middle
  const sparkY = py + heroSize + 8;
  const statsH = 16;
  const sparkH = Math.max(22, ph - heroSize - statsH - 12);

  if (data.sparkline.length >= 2) {
    const minV = Math.min(...data.sparkline);
    const maxV = Math.max(...data.sparkline);
    const span = Math.max(1e-6, maxV - minV);
    const coords: [number, number][] = data.sparkline.map((v, i) => [
      px + (pw * i) / (data.sparkline.length - 1),
      sparkY + sparkH - ((v - minV) / span) * (sparkH - 4) - 2,
    ]);
    drawPolygon(doc, [[coords[0]![0], sparkY + sparkH], ...coords, [coords[coords.length - 1]![0], sparkY + sparkH]], areaFill);
    drawPolyline(doc, coords, primary, 1.5);
    const [lx, ly] = coords[coords.length - 1]!;
    doc.setFillColor(...primary);
    doc.circle(lx, ly, 2.2, "F");
  }

  // Bottom Min / Avg / Max summary row
  const footY = py + ph - 3;
  doc.setDrawColor(...BRAND.hairline);
  doc.setLineWidth(0.45);
  doc.line(px, footY - 11, px + pw, footY - 11);

  const statSize = Math.max(6.2, Math.min(7.8, baseSize - 1.4));
  doc.setFont(font, "normal");
  doc.setFontSize(statSize);
  doc.setTextColor(...BRAND.slate);
  doc.text(`Min: ${data.minLabel}`, px, footY, { align: "left" });
  doc.text(`Avg: ${data.avgLabel}`, px + pw / 2, footY, { align: "center" });
  doc.text(`Max: ${data.maxLabel}`, px + pw, footY, { align: "right" });

  if (data.note) {
    doc.setFont(font, "normal");
    doc.setFontSize(Math.max(6, statSize - 0.6));
    doc.setTextColor(...BRAND.slate);
    doc.text(ellipsize(doc, data.note, pw), px, footY + statSize + 1.5);
  }
}

function drawVisualCard(
  doc: jsPDF,
  visual: ReportVisual,
  rows: readonly DataRow[],
  columns: readonly Column[],
  report: ReportConfig,
  x: number,
  y: number,
  w: number,
  h: number,
  font: PdfFontFamily,
  baseSize: number,
) {
  const data = resolveVisualData(visual, rows, columns, report.brandColor);
  const accent = data.kind === "empty" ? brandAccent(report) : data.paletteRgb[0]!;
  const { px, py, pw, ph } = drawCardFrame(doc, x, y, w, h, data.title, data.subtitle, accent, font, baseSize);

  if (data.kind === "empty") {
    doc.setFont(font, "normal");
    doc.setFontSize(Math.max(7, baseSize - 1));
    doc.setTextColor(...BRAND.slate);
    doc.text(ellipsize(doc, data.reason, pw), px + pw / 2, py + ph / 2, { align: "center" });
    return;
  }

  switch (data.kind) {
    case "category":
      if (data.type === "bar") drawBarVisual(doc, data, visual, px, py, pw, ph, font, baseSize);
      else if (data.type === "horizontal_bar") drawHorizontalBarVisual(doc, data, px, py, pw, ph, font, baseSize);
      else if (data.type === "waterfall") drawWaterfallVisual(doc, data, px, py, pw, ph, font, baseSize);
      else drawDonutOrPieVisual(doc, data, px, py, pw, ph, font, baseSize);
      break;
    case "grouped_bar":
      drawGroupedBarVisual(doc, data, px, py, pw, ph, font, baseSize);
      break;
    case "trend":
      drawTrendVisual(doc, data, visual, px, py, pw, ph, font, baseSize);
      break;
    case "scatter":
      drawScatterVisual(doc, data, visual, px, py, pw, ph, font, baseSize);
      break;
    case "histogram":
      drawHistogramVisual(doc, data, px, py, pw, ph, font, baseSize);
      break;
    case "gauge":
      drawGaugeVisual(doc, data, px, py, pw, ph, font, baseSize);
      break;
    case "kpi_sparkline":
      drawKpiSparklineVisual(doc, data, px, py, pw, ph, font, baseSize);
      break;
  }
}

export type VisualFlowControls = {
  y: number;
  pageTop: number;
  limit: number;
  newPage: () => void;
};

/**
 * Renders all enabled PDF visuals in a responsive 1- or 2-column executive
 * layout with automatic page-break protection. Returns the updated Y cursor.
 */
export function drawVisualsSection(
  doc: jsPDF,
  report: ReportConfig,
  rows: readonly DataRow[],
  columns: readonly Column[],
  marginX: number,
  contentWidth: number,
  font: PdfFontFamily,
  flow: VisualFlowControls,
): number {
  const visuals = (report.visuals ?? []).filter((v) => v.enabled);
  if (!visuals.length) return flow.y;

  const scale = buildTypeScale(report.fontSize);
  const gap = 10;
  const twoColAllowed = contentWidth >= 380;

  const cardHeightFor = (v: ReportVisual, isFull: boolean) => {
    if (v.type === "kpi_sparkline" || v.type === "gauge") return 154;
    const limit = Math.max(2, Math.min(14, v.limit ?? 8));
    const base = isFull ? 182 : 168;
    // Grow the card so every configured category actually fits instead of
    // silently truncating rows the user explicitly asked for.
    if (v.type === "horizontal_bar") return Math.max(base, 50 + 15 * limit);
    if (v.type === "donut" || v.type === "pie") return Math.max(base, 150 + 9 * limit);
    if (v.type === "grouped_bar") return Math.max(base, base + 12 * Math.max(0, Math.min(limit, 12) - 8));
    return base;
  };

  let idx = 0;
  while (idx < visuals.length) {
    const first = visuals[idx]!;
    const second = visuals[idx + 1];
    const canPair = twoColAllowed && first.span === "half" && second?.span === "half";

    if (canPair && second) {
      const rowH = Math.max(cardHeightFor(first, false), cardHeightFor(second, false));
      if (flow.y + rowH > flow.limit && flow.y > flow.pageTop) {
        flow.newPage();
      }
      const halfW = (contentWidth - gap) / 2;
      drawVisualCard(doc, first, rows, columns, report, marginX, flow.y, halfW, rowH, font, scale.base);
      drawVisualCard(doc, second, rows, columns, report, marginX + halfW + gap, flow.y, halfW, rowH, font, scale.base);
      flow.y += rowH + gap;
      idx += 2;
    } else {
      const isFull = first.span === "full" || !twoColAllowed;
      const cardW = isFull ? contentWidth : (contentWidth - gap) / 2;
      const rowH = cardHeightFor(first, isFull);
      if (flow.y + rowH > flow.limit && flow.y > flow.pageTop) {
        flow.newPage();
      }
      drawVisualCard(doc, first, rows, columns, report, marginX, flow.y, cardW, rowH, font, scale.base);
      flow.y += rowH + gap;
      idx += 1;
    }
  }

  return flow.y + 4;
}
