import type { Cell, DataRow } from "./types.ts";
import { parseDate, parseLooseNumber } from "./format.ts";

/** Shared, deterministic analytical primitives. Business definitions must choose the correct operation and denominator. */
export type AnalyticsAggregation =
  | "row_count"
  | "count_values"
  | "distinct_count"
  | "sum"
  | "average"
  | "minimum"
  | "maximum"
  | "median"
  | "range"
  | "population_variance"
  | "sample_variance"
  | "population_stddev"
  | "sample_stddev";

export type PeriodGranularity = "day" | "week" | "month" | "quarter" | "year";
export type NumericDirection = "asc" | "desc";

export type NumericMetricResult = {
  value: number | null;
  inputCount: number;
  validCount: number;
  excludedCount: number;
  warning?: string;
};

export type RankedRecord<T> = { record: T; value: number; rank: number; position: number };

function numeric(value: Cell): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = parseLooseNumber(value);
    return parsed !== null && Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function median(sorted: number[]): number {
  const middle = Math.floor(sorted.length / 2);
  // Halving before addition avoids overflowing when both middle values are large.
  return sorted.length % 2 ? sorted[middle]! : sorted[middle - 1]! / 2 + sorted[middle]! / 2;
}

function finiteResult(value: number, base: Omit<NumericMetricResult, "value">): NumericMetricResult {
  return Number.isFinite(value)
    ? { ...base, value }
    : { ...base, value: null, warning: "The result exceeds the supported numeric range." };
}

/** Null, booleans, blank strings and non-numeric strings are excluded from numeric metrics. */
export function aggregateValues(values: readonly Cell[], operation: AnalyticsAggregation): NumericMetricResult {
  const len = values.length;
  if (operation === "row_count") {
    return { value: len, inputCount: len, validCount: len, excludedCount: 0 };
  }
  if (operation === "count_values") {
    let count = 0;
    for (let i = 0; i < len; i += 1) {
      const value = values[i];
      if (value !== null && value !== undefined && value !== "") count += 1;
    }
    return { value: count, inputCount: len, validCount: count, excludedCount: len - count };
  }
  if (operation === "distinct_count") {
    const distinct = new Set<string>();
    let validCount = 0;
    for (let i = 0; i < len; i += 1) {
      const value = values[i];
      if (value !== null && value !== undefined && value !== "") {
        validCount += 1;
        distinct.add(`${typeof value}:${String(value)}`);
      }
    }
    return { value: distinct.size, inputCount: len, validCount, excludedCount: len - validCount };
  }

  const numbers: number[] = [];
  for (let i = 0; i < len; i += 1) {
    const n = numeric(values[i] ?? null);
    if (n !== null) numbers.push(n);
  }
  const validCount = numbers.length;
  const excludedCount = len - validCount;
  const base = { inputCount: len, validCount, excludedCount };
  if (validCount === 0) return { ...base, value: null, warning: "No valid numeric values were available." };

  let value: number;
  switch (operation) {
    case "sum": {
      let sum = 0;
      for (let i = 0; i < validCount; i += 1) sum += numbers[i]!;
      if (!Number.isFinite(sum)) return { ...base, value: null, warning: "The sum exceeds the supported numeric range." };
      value = sum;
      break;
    }
    case "average": {
      let mean = 0;
      for (let i = 0; i < validCount; i += 1) {
        mean = mean * (i / (i + 1)) + numbers[i]! / (i + 1);
      }
      value = mean;
      break;
    }
    case "minimum": {
      let min = numbers[0]!;
      for (let i = 1; i < validCount; i += 1) {
        const v = numbers[i]!;
        if (v < min) min = v;
      }
      value = min;
      break;
    }
    case "maximum": {
      let max = numbers[0]!;
      for (let i = 1; i < validCount; i += 1) {
        const v = numbers[i]!;
        if (v > max) max = v;
      }
      value = max;
      break;
    }
    case "range": {
      let min = numbers[0]!;
      let max = min;
      for (let i = 1; i < validCount; i += 1) {
        const v = numbers[i]!;
        if (v < min) min = v;
        if (v > max) max = v;
      }
      value = max - min;
      break;
    }
    case "median": {
      const sorted = numbers.sort((a, b) => a - b);
      value = median(sorted);
      break;
    }
    case "population_variance":
    case "sample_variance":
    case "population_stddev":
    case "sample_stddev": {
      const sample = operation === "sample_variance" || operation === "sample_stddev";
      if (sample && validCount < 2) {
        return { ...base, value: null, warning: "At least two valid numeric values are required for a sample statistic." };
      }
      let mean = 0;
      let scale = 0;
      for (let i = 0; i < validCount; i += 1) {
        const v = numbers[i]!;
        mean = mean * (i / (i + 1)) + v / (i + 1);
        const abs = Math.abs(v);
        if (abs > scale) scale = abs;
      }
      const normalizedMean = scale === 0 ? 0 : mean / scale;
      let normalizedSquaredDeviation = 0;
      if (scale !== 0) {
        for (let i = 0; i < validCount; i += 1) {
          const diff = numbers[i]! / scale - normalizedMean;
          normalizedSquaredDeviation += diff * diff;
        }
      }
      const denominator = sample ? validCount - 1 : validCount;
      const normalizedVariance = normalizedSquaredDeviation / denominator;
      value = operation === "population_stddev" || operation === "sample_stddev"
        ? Math.sqrt(normalizedVariance) * scale
        : normalizedVariance * scale * scale;
      break;
    }
    default:
      return { ...base, value: null, warning: "The requested aggregation is not supported." };
  }
  return finiteResult(value, base);
}

/** Converts a date value into a stable ISO period key. Week uses ISO-8601 Monday-based weeks. */
export function derivePeriod(value: Cell, granularity: PeriodGranularity, dateOrder: "dmy" | "mdy" = "dmy"): string | null {
  if (value === null || value === "" || typeof value === "boolean") return null;
  const iso = parseDate(String(value), dateOrder);
  if (!iso) return null;
  const [yearText, monthText, dayText] = iso.slice(0, 10).split("-");
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  if (granularity === "year") return String(year);
  if (granularity === "quarter") return `${year}-Q${Math.floor((month - 1) / 3) + 1}`;
  if (granularity === "month") return `${year}-${String(month).padStart(2, "0")}`;
  if (granularity === "day") return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const weekYear = date.getUTCFullYear();
  const yearStart = new Date(Date.UTC(weekYear, 0, 1));
  const week = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${weekYear}-W${String(week).padStart(2, "0")}`;
}

export type PeriodGroup<T> = { period: string; records: T[] };
export function groupByPeriod<T>(records: readonly T[], getDate: (record: T) => Cell, granularity: PeriodGranularity, dateOrder: "dmy" | "mdy" = "dmy"): { groups: PeriodGroup<T>[]; excluded: number } {
  const buckets = new Map<string, T[]>();
  let excluded = 0;
  for (const record of records) {
    const period = derivePeriod(getDate(record), granularity, dateOrder);
    if (!period) { excluded += 1; continue; }
    const bucket = buckets.get(period);
    if (bucket) bucket.push(record); else buckets.set(period, [record]);
  }
  return { groups: [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([period, items]) => ({ period, records: items })), excluded };
}

export function calculateRatio(numerator: number | null, denominator: number | null, scale = 1): number | null {
  if (numerator === null || denominator === null || !Number.isFinite(numerator) || !Number.isFinite(denominator) || !Number.isFinite(scale) || denominator === 0) return null;
  const result = (numerator / denominator) * scale;
  return Number.isFinite(result) ? result : null;
}

export function calculateVariance(actual: number | null, target: number | null): number | null {
  if (actual === null || target === null || !Number.isFinite(actual) || !Number.isFinite(target)) return null;
  return actual - target;
}

/** Percentage change is null when the baseline is zero; callers must explain that undefined case. */
export function calculatePercentageChange(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || !Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function rankRecords<T>(records: readonly T[], getValue: (record: T) => number | null, direction: NumericDirection = "desc", limit = Number.POSITIVE_INFINITY): RankedRecord<T>[] {
  if (!(limit > 0)) return [];
  const valid = records.map((record, index) => ({ record, index, value: getValue(record) })).filter((item): item is { record: T; index: number; value: number } => item.value !== null && Number.isFinite(item.value));
  valid.sort((a, b) => (direction === "desc" ? b.value - a.value : a.value - b.value) || a.index - b.index);
  const ranked: RankedRecord<T>[] = [];
  let rank = 0;
  let previous: number | undefined;
  for (let position = 0; position < valid.length && position < limit; position += 1) {
    const item = valid[position]!;
    if (previous === undefined || item.value !== previous) rank = position + 1;
    ranked.push({ record: item.record, value: item.value, rank, position: position + 1 });
    previous = item.value;
  }
  return ranked;
}

export type NumericComparison = { actual: number | null; target: number | null; variance: number | null; variancePercent: number | null };
export function compareActualToTarget(actual: number | null, target: number | null): NumericComparison {
  const variance = calculateVariance(actual, target);
  return { actual, target, variance, variancePercent: target === null || target === 0 || variance === null ? null : (variance / Math.abs(target)) * 100 };
}

/** Small adapter for dataset rows; keeps the engine independent of UI and report rendering. */
export function aggregateColumn(rows: readonly DataRow[], columnId: string | null, operation: AnalyticsAggregation): NumericMetricResult {
  if (operation === "row_count") return { value: rows.length, inputCount: rows.length, validCount: rows.length, excludedCount: 0 };
  if (!columnId) return { value: null, inputCount: rows.length, validCount: 0, excludedCount: rows.length, warning: "A source column is required for this aggregation." };
  const len = rows.length;
  const values: Cell[] = new Array(len);
  for (let i = 0; i < len; i += 1) values[i] = rows[i]!.cells[columnId] ?? null;
  return aggregateValues(values, operation);
}
