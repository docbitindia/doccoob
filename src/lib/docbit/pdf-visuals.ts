import type {
  Cell,
  Column,
  ColumnFormat,
  DataRow,
  ReportVisual,
  ReportVisualAgg,
  ReportVisualDateGranularity,
  ReportVisualPalette,
  ReportVisualSpan,
  ReportVisualType,
} from "./types.ts";
import { aggregateValues, derivePeriod, type PeriodGranularity } from "./analytics.ts";
import { defaultFormat, formatNumber, parseDate, parseLooseNumber } from "./format.ts";
import { groupDisplayLabel, groupIdentity } from "./group-keys.ts";
import { parsePdfColor, type PdfRgb } from "./pdf/color.ts";

export const MAX_REPORT_VISUALS = 16;

export type VisualCatalogGroup = "Comparison" | "Trend" | "Composition" | "Distribution" | "KPIs";

export type VisualCatalogItem = {
  type: ReportVisualType;
  label: string;
  shortLabel: string;
  group: VisualCatalogGroup;
  description: string;
  defaultSpan: ReportVisualSpan;
  needsCategory: boolean;
  needsValue: boolean;
  needsSeries: boolean;
};

export const PDF_VISUAL_CATALOG: readonly VisualCatalogItem[] = [
  {
    type: "bar",
    label: "Column Bar Chart",
    shortLabel: "Column bar",
    group: "Comparison",
    description: "Compare category totals or averages with crisp vertical columns.",
    defaultSpan: "half",
    needsCategory: true,
    needsValue: true,
    needsSeries: false,
  },
  {
    type: "horizontal_bar",
    label: "Ranked Horizontal Bars",
    shortLabel: "Ranked bars",
    group: "Comparison",
    description: "Leaderboard bars with rank order, values, and share percentages.",
    defaultSpan: "half",
    needsCategory: true,
    needsValue: true,
    needsSeries: false,
  },
  {
    type: "grouped_bar",
    label: "Grouped Multi-Series Bar",
    shortLabel: "Grouped bar",
    group: "Comparison",
    description: "Side-by-side category breakdown split across a secondary dimension.",
    defaultSpan: "full",
    needsCategory: true,
    needsValue: true,
    needsSeries: true,
  },
  {
    type: "line",
    label: "Line Trend Chart",
    shortLabel: "Line chart",
    group: "Trend",
    description: "Track trajectory over dates or sequence with peak callouts.",
    defaultSpan: "full",
    needsCategory: true,
    needsValue: true,
    needsSeries: false,
  },
  {
    type: "area",
    label: "Area Volume Trend",
    shortLabel: "Area chart",
    group: "Trend",
    description: "Shaded trend curve highlighting volume changes and average baseline.",
    defaultSpan: "full",
    needsCategory: true,
    needsValue: true,
    needsSeries: false,
  },
  {
    type: "donut",
    label: "Donut Share Ring",
    shortLabel: "Donut chart",
    group: "Composition",
    description: "Proportional ring with center total KPI and value/percent legend.",
    defaultSpan: "half",
    needsCategory: true,
    needsValue: true,
    needsSeries: false,
  },
  {
    type: "pie",
    label: "Pie Breakdown Chart",
    shortLabel: "Pie chart",
    group: "Composition",
    description: "Filled sector breakdown showing share of total across segments.",
    defaultSpan: "half",
    needsCategory: true,
    needsValue: true,
    needsSeries: false,
  },
  {
    type: "waterfall",
    label: "Variance Waterfall Bridge",
    shortLabel: "Waterfall",
    group: "Composition",
    description: "Cumulative positive and negative contributions leading to a net total.",
    defaultSpan: "full",
    needsCategory: true,
    needsValue: true,
    needsSeries: false,
  },
  {
    type: "histogram",
    label: "Distribution Histogram",
    shortLabel: "Histogram",
    group: "Distribution",
    description: "Frequency distribution across numeric intervals with mean & median.",
    defaultSpan: "half",
    needsCategory: false,
    needsValue: true,
    needsSeries: false,
  },
  {
    type: "scatter",
    label: "Scatter Correlation Plot",
    shortLabel: "Scatter plot",
    group: "Distribution",
    description: "Relationship between two numeric fields with linear trendline & R².",
    defaultSpan: "half",
    needsCategory: false,
    needsValue: true,
    needsSeries: true,
  },
  {
    type: "gauge",
    label: "Target Attainment Gauge",
    shortLabel: "Target gauge",
    group: "KPIs",
    description: "Semi-circular meter tracking metric progress against a goal target.",
    defaultSpan: "half",
    needsCategory: false,
    needsValue: true,
    needsSeries: false,
  },
  {
    type: "kpi_sparkline",
    label: "Executive KPI & Sparkline",
    shortLabel: "KPI sparkline",
    group: "KPIs",
    description: "Headline metric readout paired with an embedded trend sparkline.",
    defaultSpan: "half",
    needsCategory: true,
    needsValue: true,
    needsSeries: false,
  },
];

export const PDF_VISUAL_PALETTES: Record<ReportVisualPalette, { label: string; colors: string[] }> = {
  brand: {
    label: "Brand Accent",
    colors: ["#0062D0", "#0EA5E9", "#0D9488", "#6366F1", "#D97706", "#64748B"],
  },
  ocean: {
    label: "Ocean Blues",
    colors: ["#1E3A8A", "#0284C7", "#0EA5E9", "#38BDF8", "#0369A1", "#6366F1"],
  },
  emerald: {
    label: "Emerald & Teal",
    colors: ["#059669", "#0D9488", "#10B981", "#0284C7", "#65A30D", "#0F766E"],
  },
  executive: {
    label: "Executive Slate",
    colors: ["#172B4D", "#0062D0", "#475569", "#0D9488", "#B45309", "#64748B"],
  },
  amber: {
    label: "Warm Amber",
    colors: ["#D97706", "#EA580C", "#0284C7", "#059669", "#7C3AED", "#64748B"],
  },
  editorial: {
    label: "Editorial Ink",
    colors: ["#7A3E32", "#254B66", "#3D5A73", "#243F38", "#66513F", "#8C5A3C"],
  },
};

export function resolveVisualPaletteHex(palette: ReportVisualPalette, brandColor?: string): string[] {
  const base = [...(PDF_VISUAL_PALETTES[palette]?.colors ?? PDF_VISUAL_PALETTES.brand.colors)];
  if (palette === "brand" && brandColor && /^#[0-9a-f]{6}$/i.test(brandColor)) {
    base[0] = brandColor.toUpperCase();
  }
  return base;
}

export function resolveVisualPaletteRgb(palette: ReportVisualPalette, brandColor?: string): PdfRgb[] {
  return resolveVisualPaletteHex(palette, brandColor).map((hex) => parsePdfColor(hex));
}

export type VisualCategoryPoint = {
  label: string;
  value: number;
  formattedValue: string;
  count: number;
  sharePct: number;
};

export type VisualSeriesData = {
  categories: string[];
  seriesNames: string[];
  matrix: number[][]; // [seriesIndex][categoryIndex]
  maxValue: number;
};

export type VisualScatterPoint = { x: number; y: number; label?: string };

export type VisualHistogramBin = {
  from: number;
  to: number;
  label: string;
  count: number;
};

export type ResolvedVisualData =
  | {
      kind: "empty";
      title: string;
      subtitle: string;
      reason: string;
    }
  | {
      kind: "category"; // bar, horizontal_bar, donut, pie, waterfall
      type: "bar" | "horizontal_bar" | "donut" | "pie" | "waterfall";
      title: string;
      subtitle: string;
      items: VisualCategoryPoint[];
      total: number;
      formattedTotal: string;
      maxValue: number;
      minValue: number;
      format: ColumnFormat;
      isCount: boolean;
      paletteHex: string[];
      paletteRgb: PdfRgb[];
    }
  | {
      kind: "grouped_bar";
      title: string;
      subtitle: string;
      series: VisualSeriesData;
      format: ColumnFormat;
      isCount: boolean;
      paletteHex: string[];
      paletteRgb: PdfRgb[];
    }
  | {
      kind: "trend"; // line, area
      type: "line" | "area";
      title: string;
      subtitle: string;
      points: { label: string; value: number; formattedValue: string }[];
      minValue: number;
      maxValue: number;
      avgValue: number;
      deltaPct: number | null;
      format: ColumnFormat;
      isCount: boolean;
      paletteHex: string[];
      paletteRgb: PdfRgb[];
    }
  | {
      kind: "scatter";
      title: string;
      subtitle: string;
      xLabel: string;
      yLabel: string;
      points: VisualScatterPoint[];
      xMin: number;
      xMax: number;
      yMin: number;
      yMax: number;
      xFormat: ColumnFormat;
      yFormat: ColumnFormat;
      regression: { slope: number; intercept: number; r: number; r2: number } | null;
      paletteHex: string[];
      paletteRgb: PdfRgb[];
    }
  | {
      kind: "histogram";
      title: string;
      subtitle: string;
      bins: VisualHistogramBin[];
      count: number;
      mean: number;
      median: number;
      min: number;
      max: number;
      maxBinCount: number;
      format: ColumnFormat;
      paletteHex: string[];
      paletteRgb: PdfRgb[];
    }
  | {
      kind: "gauge";
      title: string;
      subtitle: string;
      actual: number;
      target: number;
      attainmentPct: number;
      formattedActual: string;
      formattedTarget: string;
      format: ColumnFormat;
      isCount: boolean;
      paletteHex: string[];
      paletteRgb: PdfRgb[];
    }
  | {
      kind: "kpi_sparkline";
      title: string;
      subtitle: string;
      headline: string;
      operationLabel: string;
      sparkline: number[];
      sparklineLabels: string[];
      minLabel: string;
      avgLabel: string;
      maxLabel: string;
      deltaPct: number | null;
      note: string;
      paletteHex: string[];
      paletteRgb: PdfRgb[];
    };

function toNumeric(value: Cell): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = parseLooseNumber(value);
    return parsed !== null && Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function formatCompactMetric(value: number, format: ColumnFormat, isCount = false, compactDecimals = 1): string {
  if (!Number.isFinite(value)) return "—";
  if (isCount) {
    const abs = Math.abs(value);
    if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(compactDecimals)}M`;
    if (abs >= 10_000) return `${(value / 1_000).toFixed(compactDecimals)}K`;
    return Math.round(value).toLocaleString("en-US");
  }
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  const prefix = format.currency || "";
  const suffix = format.percent === "suffix" ? "%" : "";
  if (abs >= 1_000_000_000) return `${sign}${prefix}${(abs / 1_000_000_000).toFixed(compactDecimals)}B${suffix}`;
  if (abs >= 1_000_000) return `${sign}${prefix}${(abs / 1_000_000).toFixed(compactDecimals)}M${suffix}`;
  if (abs >= 10_000) return `${sign}${prefix}${(abs / 1_000).toFixed(compactDecimals)}K${suffix}`;
  return formatNumber(value, format);
}

function aggLabel(op: ReportVisualAgg): string {
  switch (op) {
    case "sum": return "Sum";
    case "average": return "Avg";
    case "count": return "Count";
    case "minimum": return "Min";
    case "maximum": return "Max";
    case "median": return "Median";
  }
}

function aggregateOp(values: readonly Cell[], op: ReportVisualAgg): number | null {
  return aggregateValues(values, op === "count" ? "row_count" : op).value;
}

function aggregateColumnValues(rows: readonly DataRow[], columnId: string, op: ReportVisualAgg): number | null {
  if (op === "count") return rows.length;
  if (op === "median") {
    const nums: number[] = [];
    for (let i = 0; i < rows.length; i++) {
      const num = toNumeric(rows[i]!.cells[columnId] ?? null);
      if (num !== null) nums.push(num);
    }
    if (nums.length === 0) return null;
    nums.sort((a, b) => a - b);
    const mid = Math.floor(nums.length / 2);
    return nums.length % 2 ? nums[mid]! : (nums[mid - 1]! + nums[mid]!) / 2;
  }
  let count = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < rows.length; i++) {
    const num = toNumeric(rows[i]!.cells[columnId] ?? null);
    if (num === null) continue;
    count += 1;
    sum += num;
    if (num < min) min = num;
    if (num > max) max = num;
  }
  if (count === 0) return null;
  if (op === "sum") return sum;
  if (op === "average") return sum / count;
  if (op === "minimum") return min;
  if (op === "maximum") return max;
  return null;
}

type FastBucket = {
  label: string;
  count: number;
  numCount: number;
  sum: number;
  min: number;
  max: number;
  values: Cell[] | null;
};

function createFastBucket(label: string, needsValues: boolean): FastBucket {
  return { label, count: 0, numCount: 0, sum: 0, min: Infinity, max: -Infinity, values: needsValues ? [] : null };
}

function pushToBucket(bucket: FastBucket, raw: Cell) {
  bucket.count += 1;
  if (bucket.values !== null) {
    bucket.values.push(raw);
    return;
  }
  const num = toNumeric(raw);
  if (num !== null) {
    bucket.numCount += 1;
    bucket.sum += num;
    if (num < bucket.min) bucket.min = num;
    if (num > bucket.max) bucket.max = num;
  }
}

function resolveBucketMetric(bucket: FastBucket, op: ReportVisualAgg, isCount: boolean): number | null {
  if (isCount) return bucket.count;
  if (bucket.values !== null) return aggregateOp(bucket.values, op);
  if (bucket.numCount === 0) return null;
  if (op === "sum") return bucket.sum;
  if (op === "average") return bucket.sum / bucket.numCount;
  if (op === "minimum") return bucket.min;
  if (op === "maximum") return bucket.max;
  return null;
}

function niceStep(range: number, targetSteps = 6): number {
  if (!Number.isFinite(range) || range <= 0) return 1;
  const rough = range / Math.max(2, targetSteps);
  const pow = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / pow;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return step * pow;
}

function pickAutoGranularity(dates: string[]): PeriodGranularity {
  if (dates.length < 2) return "day";
  const sorted = [...dates].sort();
  const first = Date.parse(sorted[0]!);
  const last = Date.parse(sorted[sorted.length - 1]!);
  const days = Math.max(1, (last - first) / 86_400_000);
  if (days > 730) return "quarter";
  if (days > 110) return "month";
  if (days > 35) return "week";
  return "day";
}

function resolveDefaultTitle(visual: ReportVisual, categoryCol?: Column, valueCol?: Column, seriesCol?: Column): string {
  if (visual.title.trim()) return visual.title.trim();
  const op = visual.operation ?? "sum";
  const metricName = op === "count" || !valueCol ? "Records" : valueCol.name;
  switch (visual.type) {
    case "bar": return categoryCol ? `${metricName} by ${categoryCol.name}` : `${metricName} comparison`;
    case "horizontal_bar": return categoryCol ? `Top ${categoryCol.name} by ${metricName}` : `Ranked ${metricName}`;
    case "grouped_bar": return categoryCol && seriesCol ? `${metricName} by ${categoryCol.name} & ${seriesCol.name}` : `${metricName} breakdown`;
    case "line": return categoryCol ? `${metricName} trend over ${categoryCol.name}` : `${metricName} trend`;
    case "area": return categoryCol ? `${metricName} volume over ${categoryCol.name}` : `${metricName} volume`;
    case "donut": return categoryCol ? `${metricName} share by ${categoryCol.name}` : `${metricName} share`;
    case "pie": return categoryCol ? `${metricName} mix by ${categoryCol.name}` : `${metricName} mix`;
    case "waterfall": return categoryCol ? `${metricName} bridge by ${categoryCol.name}` : `${metricName} variance`;
    case "histogram": return valueCol ? `${valueCol.name} distribution` : "Value distribution";
    case "scatter": return seriesCol && valueCol ? `${valueCol.name} vs ${seriesCol.name}` : "Correlation analysis";
    case "gauge": return valueCol ? `${valueCol.name} target attainment` : "Record target";
    case "kpi_sparkline": return valueCol ? `${aggLabel(op)} ${valueCol.name}` : "Total records";
  }
}

function resolveAutoSubtitle(visual: ReportVisual, categoryCol?: Column, valueCol?: Column, seriesCol?: Column): string {
  if (visual.subtitle?.trim()) return visual.subtitle.trim();
  const op = visual.operation ?? "sum";
  const metric = op === "count" || !valueCol ? "Record count" : `${aggLabel(op)} of ${valueCol.name}`;
  if (visual.type === "scatter" && seriesCol && valueCol) return `${seriesCol.name} (X) vs ${valueCol.name} (Y)`;
  if (visual.type === "histogram" && valueCol) return `Frequency distribution of ${valueCol.name}`;
  if (visual.type === "grouped_bar" && categoryCol && seriesCol) return `${metric} · split by ${seriesCol.name}`;
  if (categoryCol && visual.type !== "gauge") return `${metric} · grouped by ${categoryCol.name}`;
  return metric;
}

function isNonMeasureNumericColumn(col: Column, rows: readonly DataRow[]): boolean {
  if (/(\bdate\b|\.date|\bdt\b|\bdob\b|\byear\b|\bmonth\b|\bday\b|\btime\b|\bid\b|\bno\b|\bsr\.?no\b|\bcode\b|\bsku\b|\bzip\b|\bpin\b|\bpostal\b|\bphone\b|\bmobile\b|\btel\b|\bserial\b|\bref\b)/i.test(col.name)) {
    return true;
  }
  const sample = rows
    .slice(0, 40)
    .map((r) => toNumeric(r.cells[col.id] ?? null))
    .filter((v): v is number => v !== null);
  if (sample.length >= 2) {
    // Detect YYYYMMDD integer dates (e.g. 20250315 -> 20.3M)
    if (sample.every((v) => Number.isInteger(v) && v >= 19000101 && v <= 21001231)) return true;
  }
  return false;
}

export function resolveVisualData(
  visual: ReportVisual,
  rows: readonly DataRow[],
  columns: readonly Column[],
  brandColor?: string,
): ResolvedVisualData {
  const paletteHex = resolveVisualPaletteHex(visual.palette, brandColor);
  const paletteRgb = resolveVisualPaletteRgb(visual.palette, brandColor);
  const numericCols = columns.filter((c) => c.type === "number");
  const measureNumericCols = numericCols.filter((c) => !isNonMeasureNumericColumn(c, rows));
  const dateCols = columns.filter((c) => c.type === "date");
  const categoryCols = columns.filter((c) => c.type === "text" || c.type === "boolean" || c.type === "date");

  const categoryCol = columns.find((c) => c.id === visual.categoryColumnId)
    ?? (visual.type === "line" || visual.type === "area" ? dateCols[0] ?? categoryCols[0] : categoryCols[0])
    ?? columns[0];
  const explicitValueCol = columns.find((c) => c.id === visual.valueColumnId);
  const fallbackValueCol = (visual.type === "histogram" || visual.type === "scatter")
    ? (measureNumericCols[0] ?? numericCols[0])
    : measureNumericCols[0];
  const valueCol = explicitValueCol ?? (visual.operation === "count" ? undefined : fallbackValueCol);
  const seriesCol = columns.find((c) => c.id === visual.seriesColumnId)
    ?? (visual.type === "scatter"
      ? (measureNumericCols.find((c) => c.id !== valueCol?.id) ?? numericCols.find((c) => c.id !== valueCol?.id))
      : categoryCols.find((c) => c.id !== categoryCol?.id));

  const title = resolveDefaultTitle(visual, categoryCol, valueCol, seriesCol);
  const subtitle = resolveAutoSubtitle(visual, categoryCol, valueCol, seriesCol);

  if (!rows.length || !columns.length) {
    return { kind: "empty", title, subtitle, reason: "No matching rows in the current dataset." };
  }

  const op: ReportVisualAgg = visual.operation ?? (valueCol ? "sum" : "count");
  const isCount = op === "count" || !valueCol;
  const format = isCount ? { ...defaultFormat(), decimals: 0, thousands: true } : (valueCol?.format ?? defaultFormat());
  const limit = Math.max(2, Math.min(20, visual.limit ?? (visual.type === "donut" || visual.type === "pie" ? 6 : 8)));

  if (visual.type === "bar" || visual.type === "horizontal_bar" || visual.type === "donut" || visual.type === "pie" || visual.type === "waterfall") {
    if (!categoryCol) return { kind: "empty", title, subtitle, reason: "Select a category column to group values." };
    const needsRawValues = !isCount && op === "median";
    const buckets = new Map<string, FastBucket>();
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]!;
      const raw = row.cells[categoryCol.id] ?? null;
      const key = groupIdentity(raw);
      let entry = buckets.get(key);
      if (!entry) {
        entry = createFastBucket(groupDisplayLabel(raw, categoryCol) || "(Blank)", needsRawValues);
        buckets.set(key, entry);
      }
      if (valueCol && !isCount) pushToBucket(entry, row.cells[valueCol.id] ?? null);
      else entry.count += 1;
    }

    let entries = [...buckets.values()].map((entry) => ({
      label: entry.label,
      count: entry.count,
      value: resolveBucketMetric(entry, op, isCount),
    })).filter((entry): entry is { label: string; count: number; value: number } => entry.value !== null && Number.isFinite(entry.value));

    if (!entries.length) {
      return { kind: "empty", title, subtitle, reason: `No valid values found for ${valueCol?.name ?? categoryCol.name}.` };
    }

    const sortMode = visual.sort ?? (visual.type === "waterfall" ? "natural" : "desc");
    if (sortMode === "desc") entries.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
    else if (sortMode === "asc") entries.sort((a, b) => a.value - b.value || a.label.localeCompare(b.label));

    if (entries.length > limit) {
      const head = entries.slice(0, (visual.type === "donut" || visual.type === "pie") ? limit - 1 : limit);
      const tail = entries.slice(head.length);
      if ((visual.type === "donut" || visual.type === "pie") && (op === "sum" || isCount) && tail.length > 0) {
        const otherVal = tail.reduce((s, e) => s + e.value, 0);
        const otherCount = tail.reduce((s, e) => s + e.count, 0);
        head.push({ label: "Other", value: otherVal, count: otherCount });
      }
      entries = head;
    }

    const absTotal = entries.reduce((sum, e) => sum + Math.abs(e.value), 0);
    const total = entries.reduce((sum, e) => sum + e.value, 0);
    const items: VisualCategoryPoint[] = entries.map((e) => ({
      label: e.label,
      value: e.value,
      formattedValue: formatCompactMetric(e.value, format, isCount),
      count: e.count,
      sharePct: absTotal > 0 ? (Math.abs(e.value) / absTotal) * 100 : 0,
    }));

    return {
      kind: "category",
      type: visual.type,
      title,
      subtitle,
      items,
      total,
      formattedTotal: formatCompactMetric(total, format, isCount),
      maxValue: Math.max(...items.map((i) => i.value), 0),
      minValue: Math.min(...items.map((i) => i.value), 0),
      format,
      isCount,
      paletteHex,
      paletteRgb,
    };
  }

  if (visual.type === "grouped_bar") {
    if (!categoryCol || !seriesCol || categoryCol.id === seriesCol.id) {
      return { kind: "empty", title, subtitle, reason: "Select distinct category and series columns." };
    }
    const catTotals = new Map<string, { label: string; total: number }>();
    const seriesTotals = new Map<string, { label: string; total: number }>();
    const cellBuckets = new Map<string, Cell[]>();
    const cellCounts = new Map<string, number>();

    for (const row of rows) {
      const cRaw = row.cells[categoryCol.id] ?? null;
      const sRaw = row.cells[seriesCol.id] ?? null;
      const cKey = groupIdentity(cRaw);
      const sKey = groupIdentity(sRaw);
      const cLabel = groupDisplayLabel(cRaw, categoryCol) || "(Blank)";
      const sLabel = groupDisplayLabel(sRaw, seriesCol) || "(Blank)";
      const v = isCount ? 1 : (toNumeric(row.cells[valueCol!.id] ?? null) ?? 0);
      const cEntry = catTotals.get(cKey) ?? { label: cLabel, total: 0 };
      cEntry.total += Math.abs(v);
      catTotals.set(cKey, cEntry);
      const sEntry = seriesTotals.get(sKey) ?? { label: sLabel, total: 0 };
      sEntry.total += Math.abs(v);
      seriesTotals.set(sKey, sEntry);

      const pair = `${cKey}\u0000${sKey}`;
      cellCounts.set(pair, (cellCounts.get(pair) ?? 0) + 1);
      if (!isCount && valueCol) {
        const list = cellBuckets.get(pair) ?? [];
        list.push(row.cells[valueCol.id] ?? null);
        cellBuckets.set(pair, list);
      }
    }

    const topCats = [...catTotals.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, Math.min(limit, 12));
    const topSeries = [...seriesTotals.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 4);
    if (!topCats.length || !topSeries.length) {
      return { kind: "empty", title, subtitle, reason: "Not enough grouped values to compare series." };
    }

    const matrix = topSeries.map(([sKey]) =>
      topCats.map(([cKey]) => {
        const pair = `${cKey}\u0000${sKey}`;
        if (isCount) return cellCounts.get(pair) ?? 0;
        const vals = cellBuckets.get(pair);
        if (!vals?.length) return 0;
        return aggregateOp(vals, op) ?? 0;
      }),
    );

    const maxValue = Math.max(1, ...matrix.flat());
    return {
      kind: "grouped_bar",
      title,
      subtitle,
      series: {
        categories: topCats.map(([, v]) => v.label),
        seriesNames: topSeries.map(([, v]) => v.label),
        matrix,
        maxValue,
      },
      format,
      isCount,
      paletteHex,
      paletteRgb,
    };
  }

  if (visual.type === "line" || visual.type === "area") {
    const xCol = categoryCol;
    const isDateCol = xCol?.type === "date" || (xCol && rows.slice(0, 20).some((r) => Boolean(parseDate(String(r.cells[xCol.id] ?? "")))));
    let points: { label: string; value: number; formattedValue: string }[] = [];

    if (xCol && isDateCol) {
      const parsedDates = rows.map((r) => parseDate(String(r.cells[xCol.id] ?? ""))).filter((d): d is string => Boolean(d));
      const gran: PeriodGranularity = !visual.dateGranularity || visual.dateGranularity === "auto"
        ? pickAutoGranularity(parsedDates)
        : visual.dateGranularity;
      const buckets = new Map<string, Cell[]>();
      const counts = new Map<string, number>();
      for (const row of rows) {
        const period = derivePeriod(row.cells[xCol.id] ?? null, gran);
        if (!period) continue;
        counts.set(period, (counts.get(period) ?? 0) + 1);
        if (!isCount && valueCol) {
          const list = buckets.get(period) ?? [];
          list.push(row.cells[valueCol.id] ?? null);
          buckets.set(period, list);
        }
      }
      const keys = [...counts.keys()].sort((a, b) => a.localeCompare(b));
      points = keys.map((key) => {
        const val = isCount ? (counts.get(key) ?? 0) : (aggregateOp(buckets.get(key) ?? [], op) ?? 0);
        return { label: key, value: val, formattedValue: formatCompactMetric(val, format, isCount) };
      });
    } else if (xCol) {
      const buckets = new Map<string, { label: string; values: Cell[]; count: number }>();
      for (const row of rows) {
        const raw = row.cells[xCol.id] ?? null;
        const key = groupIdentity(raw);
        const label = groupDisplayLabel(raw, xCol) || "(Blank)";
        const entry = buckets.get(key) ?? { label, values: [], count: 0 };
        entry.count += 1;
        if (!isCount && valueCol) entry.values.push(row.cells[valueCol.id] ?? null);
        buckets.set(key, entry);
      }
      const rawPoints = [...buckets.values()].slice(0, 24).map((entry) => {
        const val = isCount ? entry.count : aggregateOp(entry.values, op);
        return val === null ? null : { label: entry.label, value: val, formattedValue: formatCompactMetric(val, format, isCount) };
      }).filter((p): p is { label: string; value: number; formattedValue: string } => p !== null);
      points = rawPoints;
    } else if (valueCol) {
      const slice = rows.slice(0, 30);
      points = slice.map((r, i) => {
        const val = toNumeric(r.cells[valueCol.id] ?? null);
        return val === null ? null : { label: `#${i + 1}`, value: val, formattedValue: formatCompactMetric(val, format, false) };
      }).filter((p): p is { label: string; value: number; formattedValue: string } => p !== null);
    }

    if (points.length < 2) {
      return { kind: "empty", title, subtitle, reason: "Need at least 2 data points to render a trend chart." };
    }

    const vals = points.map((p) => p.value);
    const minValue = Math.min(...vals);
    const maxValue = Math.max(...vals);
    const avgValue = vals.reduce((s, v) => s + v, 0) / vals.length;
    const first = vals[0]!;
    const last = vals[vals.length - 1]!;
    const deltaPct = first !== 0 ? ((last - first) / Math.abs(first)) * 100 : null;

    return {
      kind: "trend",
      type: visual.type,
      title,
      subtitle,
      points,
      minValue,
      maxValue,
      avgValue,
      deltaPct,
      format,
      isCount,
      paletteHex,
      paletteRgb,
    };
  }

  if (visual.type === "scatter") {
    const xCol = seriesCol;
    const yCol = valueCol;
    if (!xCol || !yCol) {
      return { kind: "empty", title, subtitle, reason: "Select numeric X and Y columns for scatter correlation." };
    }
    const allPts: VisualScatterPoint[] = [];
    let sumX = 0;
    let sumY = 0;
    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]!;
      const xv = toNumeric(row.cells[xCol.id] ?? null);
      const yv = toNumeric(row.cells[yCol.id] ?? null);
      if (xv !== null && yv !== null) {
        allPts.push({ x: xv, y: yv });
        sumX += xv;
        sumY += yv;
        if (xv < xMin) xMin = xv;
        if (xv > xMax) xMax = xv;
        if (yv < yMin) yMin = yv;
        if (yv > yMax) yMax = yv;
      }
    }
    if (allPts.length < 2) {
      return { kind: "empty", title, subtitle, reason: "Need at least 2 numeric coordinate pairs." };
    }
    const n = allPts.length;
    const meanX = sumX / n;
    const meanY = sumY / n;
    let sxx = 0, syy = 0, sxy = 0;
    for (let i = 0; i < n; i++) {
      const p = allPts[i]!;
      const dx = p.x - meanX;
      const dy = p.y - meanY;
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }
    let regression: { slope: number; intercept: number; r: number; r2: number } | null = null;
    if (sxx > 0 && syy > 0) {
      const slope = sxy / sxx;
      const intercept = meanY - slope * meanX;
      const r = sxy / Math.sqrt(sxx * syy);
      regression = { slope, intercept, r, r2: r * r };
    }
    const maxPts = 140;
    const points = allPts.length <= maxPts
      ? allPts
      : Array.from({ length: maxPts }, (_, i) => allPts[Math.floor((i * (allPts.length - 1)) / (maxPts - 1))]!);

    return {
      kind: "scatter",
      title,
      subtitle,
      xLabel: xCol.name,
      yLabel: yCol.name,
      points,
      xMin,
      xMax,
      yMin,
      yMax,
      xFormat: xCol.type === "number" ? xCol.format : defaultFormat(),
      yFormat: yCol.type === "number" ? yCol.format : defaultFormat(),
      regression,
      paletteHex,
      paletteRgb,
    };
  }

  if (visual.type === "histogram") {
    if (!valueCol) return { kind: "empty", title, subtitle, reason: "Select a numeric column for distribution binning." };
    const nums: number[] = [];
    let sum = 0;
    for (let i = 0; i < rows.length; i++) {
      const v = toNumeric(rows[i]!.cells[valueCol.id] ?? null);
      if (v !== null) {
        nums.push(v);
        sum += v;
      }
    }
    if (nums.length < 2) return { kind: "empty", title, subtitle, reason: "Need at least 2 numeric values for a histogram." };

    const sorted = [...nums].sort((a, b) => a - b);
    const min = sorted[0]!;
    const max = sorted[sorted.length - 1]!;
    const mean = sum / nums.length;
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;

    if (min === max) {
      return {
        kind: "histogram",
        title,
        subtitle,
        bins: [{ from: min, to: max, label: formatCompactMetric(min, valueCol.format), count: nums.length }],
        count: nums.length,
        mean,
        median,
        min,
        max,
        maxBinCount: nums.length,
        format: valueCol.format,
        paletteHex,
        paletteRgb,
      };
    }

    const desiredBins = Math.min(9, Math.max(5, Math.ceil(Math.log2(nums.length) + 1)));
    const step = niceStep(max - min, desiredBins);
    const start = Math.floor(min / step) * step;
    const end = Math.ceil(max / step) * step;
    const binCount = Math.max(2, Math.min(12, Math.round((end - start) / step)));
    const compactPrecision = Math.abs(max - min) / Math.max(1, Math.abs(mean)) < 0.08 ? 2 : 1;
    const bins: VisualHistogramBin[] = Array.from({ length: binCount }, (_, i) => {
      const from = start + i * step;
      const to = from + step;
      return { from, to, label: `${formatCompactMetric(from, valueCol.format, false, compactPrecision)}`, count: 0 };
    });
    for (const val of nums) {
      const idx = Math.min(binCount - 1, Math.max(0, Math.floor((val - start) / step)));
      bins[idx]!.count += 1;
    }

    return {
      kind: "histogram",
      title,
      subtitle,
      bins,
      count: nums.length,
      mean,
      median,
      min,
      max,
      maxBinCount: Math.max(...bins.map((b) => b.count), 1),
      format: valueCol.format,
      paletteHex,
      paletteRgb,
    };
  }

  if (visual.type === "gauge") {
    const actual = isCount
      ? rows.length
      : aggregateColumnValues(rows, valueCol!.id, op);
    if (actual === null) return { kind: "empty", title, subtitle, reason: "No valid numeric values for gauge metric." };
    let target = typeof visual.targetValue === "number" && visual.targetValue > 0 ? visual.targetValue : null;
    if (!target) {
      if (format.percent === "suffix") target = 100;
      else if (op === "average" && valueCol) {
        const mx = aggregateColumnValues(rows, valueCol.id, "maximum");
        target = mx && mx > actual ? mx : Math.max(1, actual * 1.25);
      } else {
        target = Math.max(1, Math.ceil((actual * 1.2) / niceStep(actual * 1.2, 5)) * niceStep(actual * 1.2, 5));
      }
    }
    const attainmentPct = target > 0 ? (actual / target) * 100 : 0;
    return {
      kind: "gauge",
      title,
      subtitle,
      actual,
      target,
      attainmentPct,
      formattedActual: formatCompactMetric(actual, format, isCount),
      formattedTarget: formatCompactMetric(target, format, isCount),
      format,
      isCount,
      paletteHex,
      paletteRgb,
    };
  }

  // kpi_sparkline
  const mainVal = isCount
    ? rows.length
    : aggregateColumnValues(rows, valueCol!.id, op);
  if (mainVal === null) return { kind: "empty", title, subtitle, reason: "No valid values for KPI card." };

  let sparkline: number[] = [];
  let sparklineLabels: string[] = [];
  const xDateCol = categoryCol?.type === "date" ? categoryCol : dateCols[0];
  if (xDateCol) {
    const needsRaw = !isCount && op === "median";
    const buckets = new Map<string, FastBucket>();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]!;
      const p = derivePeriod(r.cells[xDateCol.id] ?? null, "day");
      if (!p) continue;
      let entry = buckets.get(p);
      if (!entry) {
        entry = createFastBucket(p, needsRaw);
        buckets.set(p, entry);
      }
      if (!isCount && valueCol) pushToBucket(entry, r.cells[valueCol.id] ?? null);
      else entry.count += 1;
    }
    const keys = [...buckets.keys()].sort();
    sparklineLabels = keys;
    sparkline = keys.map((k) => resolveBucketMetric(buckets.get(k)!, op, isCount) ?? 0);
  }

  let minVal = Infinity;
  let maxVal = -Infinity;
  let sumVal = 0;
  let countVal = 0;
  let valsForSpark: number[] | null = sparkline.length < 3 && valueCol ? [] : null;
  if (valueCol) {
    for (let i = 0; i < rows.length; i++) {
      const v = toNumeric(rows[i]!.cells[valueCol.id] ?? null);
      if (v === null) continue;
      countVal += 1;
      sumVal += v;
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
      if (valsForSpark !== null) valsForSpark.push(v);
    }
  }
  if (valsForSpark !== null && valsForSpark.length >= 3) {
    const chunkCount = Math.min(14, Math.max(4, Math.floor(valsForSpark.length / 2) || valsForSpark.length));
    const chunkSize = valsForSpark.length / chunkCount;
    sparkline = Array.from({ length: chunkCount }, (_, i) => {
      const lo = Math.floor(i * chunkSize);
      const hi = Math.max(lo + 1, Math.floor((i + 1) * chunkSize));
      let s = 0;
      for (let j = lo; j < hi; j++) s += valsForSpark[j]!;
      return s / (hi - lo);
    });
    sparklineLabels = sparkline.map((_, i) => `#${i + 1}`);
  }
  if (countVal === 0) {
    minVal = mainVal;
    maxVal = mainVal;
  }
  const avgVal = countVal > 0 ? sumVal / countVal : mainVal;
  const deltaPct = sparkline.length >= 2 && sparkline[0] !== 0
    ? ((sparkline[sparkline.length - 1]! - sparkline[0]!) / Math.abs(sparkline[0]!)) * 100
    : null;

  return {
    kind: "kpi_sparkline",
    title,
    subtitle,
    headline: formatCompactMetric(mainVal, format, isCount),
    operationLabel: isCount ? "Records" : aggLabel(op),
    sparkline,
    sparklineLabels,
    minLabel: formatCompactMetric(minVal, format, isCount),
    avgLabel: formatCompactMetric(avgVal, format, isCount),
    maxLabel: formatCompactMetric(maxVal, format, isCount),
    deltaPct,
    note: visual.note?.trim() ?? "",
    paletteHex,
    paletteRgb,
  };
}

export function createVisual(type: ReportVisualType, columns: readonly Column[], index = 0): ReportVisual {
  const catalog = PDF_VISUAL_CATALOG.find((item) => item.type === type) ?? PDF_VISUAL_CATALOG[0]!;
  const numericCols = columns.filter((c) => c.type === "number" && !isNonMeasureNumericColumn(c, []));
  const allNumericCols = columns.filter((c) => c.type === "number");
  const dateCols = columns.filter((c) => c.type === "date" || /\bdate\b|\.date/i.test(c.name));
  const textCols = columns.filter((c) => c.type === "text" || c.type === "boolean");
  const catCol = textCols[0] ?? dateCols[0] ?? columns[0] ?? null;
  const altCatCol = textCols[1] ?? textCols[0] ?? dateCols[0] ?? null;
  const valCol = numericCols[0] ?? (type === "histogram" || type === "scatter" ? allNumericCols[0] ?? null : null);
  const altValCol = numericCols[1] ?? allNumericCols.find((c) => c.id !== valCol?.id) ?? null;

  const paletteKeys: ReportVisualPalette[] = ["brand", "ocean", "emerald", "executive", "amber", "editorial"];
  const palette = paletteKeys[index % paletteKeys.length] ?? "brand";

  return {
    id: `vis-${type}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${index}`}`,
    type,
    title: "",
    subtitle: "",
    enabled: true,
    span: catalog.defaultSpan,
    palette,
    categoryColumnId: (type === "line" || type === "area") ? (dateCols[0]?.id ?? catCol?.id ?? null) : (catCol?.id ?? null),
    valueColumnId: valCol?.id ?? null,
    seriesColumnId: type === "scatter" ? (altValCol?.id ?? valCol?.id ?? null) : (altCatCol && altCatCol.id !== catCol?.id ? altCatCol.id : null),
    operation: valCol ? "sum" : "count",
    sort: type === "waterfall" ? "natural" : "desc",
    limit: type === "donut" || type === "pie" ? 6 : 8,
    dateGranularity: "auto",
    showValues: true,
    showTrendline: type === "scatter",
  };
}

/**
 * Generates a cohesive 10–12 visual executive suite tailored to the dataset's
 * columns (categorical, numeric, and temporal dimensions).
 */
export function suggestReportVisuals(columns: readonly Column[], rows: readonly DataRow[]): ReportVisual[] {
  if (!columns.length || !rows.length) return [];
  const allNumericCols = columns.filter((c) => c.type === "number");
  const numericCols = allNumericCols.filter((c) => !isNonMeasureNumericColumn(c, rows));
  const dateCols = columns.filter((c) => c.type === "date" || (c.type !== "number" && /\bdate\b|\.date/i.test(c.name)));
  const textCols = columns.filter((c) => c.type === "text" || c.type === "boolean");

  // Prefer non-ID categorical columns with moderate cardinality (2–30 unique values)
  const rankedCats = [...textCols].map((col) => {
    const uniq = new Set(rows.slice(0, 200).map((r) => String(r.cells[col.id] ?? ""))).size;
    const isLikelyId = /id|sku|code|url|phone|email|sr\.?no/i.test(col.name);
    const score = (uniq >= 2 && uniq <= 25 ? 10 : 2) - (isLikelyId ? 6 : 0);
    return { col, score };
  }).sort((a, b) => b.score - a.score).map((item) => item.col);

  const primaryCat = rankedCats[0] ?? dateCols[0] ?? columns[0] ?? null;
  const secondaryCat = rankedCats[1] ?? primaryCat;
  const tertiaryCat = rankedCats[2] ?? secondaryCat ?? primaryCat;
  const primaryNum = numericCols[0] ?? null;
  const secondaryNum = numericCols[1] ?? primaryNum;
  const dateCol = dateCols[0] ?? columns.find((c) => /\bdate\b|\.date/i.test(c.name)) ?? primaryCat;

  const specs: Array<{
    type: ReportVisualType;
    title: string;
    span: ReportVisualSpan;
    palette: ReportVisualPalette;
    cat?: Column | null;
    val?: Column | null;
    series?: Column | null;
    op?: ReportVisualAgg;
    limit?: number;
  }> = [
    {
      type: "kpi_sparkline",
      title: primaryNum ? `Total ${primaryNum.name}` : "Total records",
      span: "half",
      palette: "brand",
      cat: dateCol,
      val: primaryNum,
      op: primaryNum ? "sum" : "count",
    },
    {
      type: "gauge",
      title: primaryNum ? `${primaryNum.name} target progress` : "Dataset coverage target",
      span: "half",
      palette: "emerald",
      val: primaryNum,
      op: primaryNum ? "sum" : "count",
    },
    {
      type: "bar",
      title: primaryCat && primaryNum ? `${primaryNum.name} by ${primaryCat.name}` : "Category comparison",
      span: "half",
      palette: "brand",
      cat: primaryCat,
      val: primaryNum,
      op: primaryNum ? "sum" : "count",
      limit: 8,
    },
    {
      type: "donut",
      title: secondaryCat && primaryNum ? `${primaryNum.name} share by ${secondaryCat.name}` : "Proportional share",
      span: "half",
      palette: "ocean",
      cat: secondaryCat,
      val: primaryNum,
      op: primaryNum ? "sum" : "count",
      limit: 6,
    },
    {
      type: "line",
      title: dateCol && primaryNum ? `${primaryNum.name} trend` : "Trend progression",
      span: "full",
      palette: "brand",
      cat: dateCol,
      val: primaryNum,
      op: primaryNum ? "sum" : "count",
    },
    {
      type: "horizontal_bar",
      title: tertiaryCat && primaryNum ? `Top ${tertiaryCat.name} ranking` : "Top performers",
      span: "half",
      palette: "executive",
      cat: tertiaryCat,
      val: primaryNum,
      op: primaryNum ? "sum" : "count",
      limit: 7,
    },
    {
      type: "pie",
      title: primaryCat ? `Record mix by ${primaryCat.name}` : "Record distribution",
      span: "half",
      palette: "amber",
      cat: primaryCat,
      val: secondaryNum,
      op: "count",
      limit: 6,
    },
    {
      type: "area",
      title: dateCol && secondaryNum ? `Cumulative ${secondaryNum.name} volume` : "Volume trajectory",
      span: "full",
      palette: "emerald",
      cat: dateCol,
      val: secondaryNum,
      op: secondaryNum ? "average" : "count",
    },
    {
      type: "histogram",
      title: primaryNum ? `${primaryNum.name} distribution` : "Numeric distribution",
      span: "half",
      palette: "ocean",
      val: primaryNum,
      op: "count",
    },
    {
      type: "scatter",
      title: primaryNum && secondaryNum && primaryNum.id !== secondaryNum.id
        ? `${primaryNum.name} vs ${secondaryNum.name}`
        : "Correlation scatter",
      span: "half",
      palette: "editorial",
      val: primaryNum,
      series: secondaryNum,
    },
    {
      type: "grouped_bar",
      title: primaryCat && secondaryCat && primaryCat.id !== secondaryCat.id
        ? `${primaryNum?.name ?? "Records"} by ${primaryCat.name} & ${secondaryCat.name}`
        : "Multi-series breakdown",
      span: "full",
      palette: "executive",
      cat: primaryCat,
      val: primaryNum,
      series: secondaryCat,
      op: primaryNum ? "sum" : "count",
      limit: 6,
    },
    {
      type: "waterfall",
      title: primaryCat && primaryNum ? `${primaryNum.name} contribution bridge` : "Category bridge",
      span: "full",
      palette: "emerald",
      cat: primaryCat,
      val: primaryNum,
      op: primaryNum ? "sum" : "count",
      limit: 7,
    },
  ];

  const built: ReportVisual[] = [];
  for (let i = 0; i < specs.length; i += 1) {
    const spec = specs[i]!;
    // Skip scatter/grouped_bar/histogram only if dataset literally lacks compatible columns
    if (spec.type === "histogram" && !primaryNum) continue;
    if (spec.type === "scatter" && (!primaryNum || !secondaryNum || primaryNum.id === secondaryNum.id)) continue;
    if (spec.type === "grouped_bar" && (!primaryCat || !secondaryCat || primaryCat.id === secondaryCat.id)) continue;

    const candidate: ReportVisual = {
      id: `vis-auto-${spec.type}-${i + 1}`,
      type: spec.type,
      title: spec.title,
      subtitle: "",
      enabled: true,
      span: spec.span,
      palette: spec.palette,
      categoryColumnId: spec.cat?.id ?? null,
      valueColumnId: spec.val?.id ?? null,
      seriesColumnId: spec.series?.id ?? null,
      operation: spec.op ?? "sum",
      sort: spec.type === "waterfall" ? "natural" : "desc",
      limit: spec.limit ?? 8,
      dateGranularity: "auto",
      showValues: true,
      showTrendline: spec.type === "scatter",
    };

    const resolved = resolveVisualData(candidate, rows, columns);
    if (resolved.kind !== "empty") built.push(candidate);
  }

  // Ensure at least 10 visuals if a dataset had fewer numeric/secondary columns by adding distinct count/avg variations
  if (built.length < 10 && primaryCat) {
    const fallbacks: Array<{ type: ReportVisualType; op: ReportVisualAgg; title: string; cat: Column; span: ReportVisualSpan; palette: ReportVisualPalette }> = [
      {
        type: "bar",
        op: primaryNum ? "average" : "count",
        cat: secondaryCat ?? primaryCat,
        title: primaryNum ? `Average ${primaryNum.name} by ${(secondaryCat ?? primaryCat).name}` : `Records by ${(secondaryCat ?? primaryCat).name}`,
        span: "half",
        palette: "ocean",
      },
      {
        type: "horizontal_bar",
        op: "count",
        cat: primaryCat,
        title: `Record count by ${primaryCat.name}`,
        span: "half",
        palette: "editorial",
      },
      {
        type: "kpi_sparkline",
        op: primaryNum ? "average" : "count",
        cat: dateCol ?? primaryCat,
        title: primaryNum ? `Average ${primaryNum.name}` : "Activity cadence",
        span: "half",
        palette: "amber",
      },
      {
        type: "donut",
        op: "count",
        cat: tertiaryCat ?? secondaryCat ?? primaryCat,
        title: `Share by ${(tertiaryCat ?? secondaryCat ?? primaryCat).name}`,
        span: "half",
        palette: "emerald",
      },
    ];
    for (const fb of fallbacks) {
      if (built.length >= 10) break;
      const candidate: ReportVisual = {
        id: `vis-auto-fb-${built.length + 1}`,
        type: fb.type,
        title: fb.title,
        enabled: true,
        span: fb.span,
        palette: fb.palette,
        categoryColumnId: fb.cat.id,
        valueColumnId: primaryNum?.id ?? null,
        operation: primaryNum ? fb.op : "count",
        sort: "desc",
        limit: 7,
        showValues: true,
      };
      if (resolveVisualData(candidate, rows, columns).kind !== "empty") built.push(candidate);
    }
  }

  return built.slice(0, MAX_REPORT_VISUALS);
}
