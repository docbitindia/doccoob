import { formatCell, parseDate } from "./format.ts";
import type { Cell, Column, ColumnFormat, DataRow, FileMeta, ProcessResult, ReportConfig } from "./types.ts";

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Defer revocation so browsers have time to begin consuming the download URL.
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function safeFilename(name: string, ext: string): string {
  const cleaned = name.trim().replace(/[^\p{L}\p{N}_.\- ()]+/gu, "").replace(/\s+/g, " ").slice(0, 80);
  const base = cleaned || "DocBit report";
  return base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`;
}

function escapeCsvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function buildCsv(result: ProcessResult, mode: "raw" | "display" = "raw"): Blob {
  const included = result.included;
  const colCount = included.length;
  const rows = result.rows;
  const parts: string[] = ["\uFEFF"];

  const headerCells = new Array<string>(colCount);
  for (let c = 0; c < colCount; c += 1) {
    headerCells[c] = escapeCsvCell(protectCsvText(included[c]!.name));
  }
  parts.push(headerCells.join(","));

  const batchSize = 1024;
  let batch: string[] = [];
  const rowCells = new Array<string>(colCount);
  for (let r = 0; r < rows.length; r += 1) {
    const cells = rows[r]!.cells;
    for (let c = 0; c < colCount; c += 1) {
      const column = included[c]!;
      const raw = cells[column.id] ?? null;
      // Raw mode preserves machine-readable values for re-import. Display mode is
      // explicitly opt-in for human-facing exports.
      const value = mode === "display" ? formatCell(raw, column) : raw === null ? "" : String(raw);
      const safe = typeof raw === "string" ? protectCsvText(value) : value;
      rowCells[c] = escapeCsvCell(String(safe));
    }
    batch.push(rowCells.join(","));
    if (batch.length >= batchSize) {
      parts.push(`\r\n${batch.join("\r\n")}`);
      batch = [];
    }
  }
  if (batch.length) {
    parts.push(`\r\n${batch.join("\r\n")}`);
  }
  return new Blob(parts, { type: "text/csv;charset=utf-8" });
}

/** Prefix formula-like text with an apostrophe before it enters a CSV cell. */
export function protectCsvText(value: string): string {
  return /^[\u0000-\u0020]*[=+\-@]/.test(value) ? `'${value}` : value;
}

export async function buildXlsx(result: ProcessResult): Promise<Blob> {
  const XLSX = await import("xlsx");
  const headers = result.included.map((column) => column.name);
  const sheet = XLSX.utils.aoa_to_sheet([headers]);
  result.rows.forEach((row, rowIndex) => {
    result.included.forEach((column, columnIndex) => {
      const address = XLSX.utils.encode_cell({ r: rowIndex + 1, c: columnIndex });
      sheet[address] = excelCell(row.cells[column.id] ?? null, column);
    });
  });
  sheet["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: Math.max(result.rows.length, 1), c: Math.max(headers.length - 1, 0) },
  });
  sheet["!cols"] = result.included.map((column) => ({ wch: Math.round(column.width / 8) }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Report");
  if (result.summaries.length) {
    const metricNames = uniqueMetricHeaders(result);
    const summaryRows: (string | number)[][] = [["Group", "Level", "Records", ...metricNames]];
    for (const summary of result.summaries) {
      summaryRows.push([
        summary.label,
        summary.depth + 1,
        summary.count,
        ...metricNames.map((name) => summary.metrics.find((metric) => headerFor(metric) === name)?.value ?? ""),
      ]);
    }
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(summaryRows), "Summary");
  }
  const bytes = XLSX.write(book, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

function headerFor(metric: { columnName: string; op: string }): string {
  if (metric.op === "count") return "Count records";
  const labels: Record<string, string> = { count_values: "Count values", distinct_count: "Distinct count", avg: "Average", sum: "Sum", min: "Minimum", max: "Maximum", median: "Median", range: "Range", stddev: "Std. deviation" };
  return `${labels[metric.op] ?? metric.op} of ${metric.columnName}`;
}

function uniqueMetricHeaders(result: ProcessResult): string[] {
  const names: string[] = [];
  for (const summary of result.summaries) {
    for (const metric of summary.metrics) {
      if (metric.op === "count") continue;
      const name = headerFor(metric);
      if (!names.includes(name)) names.push(name);
    }
  }
  return names;
}

function excelCell(value: Cell, column: Column): { t: string; v: string | number | boolean; z?: string } {
  if (value === null || value === "") return { t: "s", v: "" };
  if ((column.type === "number" || typeof value === "number") && typeof value === "number") {
    return { t: "n", v: value, z: excelNumberFormat(column.format) };
  }
  if (column.type === "date" && typeof value === "string") {
    const serial = dateSerial(value);
    if (serial !== null) return { t: "n", v: serial, z: excelDateFormat(column.format) };
  }
  if (typeof value === "boolean") return { t: "b", v: value };
  return { t: "s", v: formatCell(value, column) };
}

function excelNumberFormat(fmt: ColumnFormat): string {
  const hash = fmt.thousands ? "#,##0" : "0";
  const body = fmt.decimals > 0 ? `${hash}.${"0".repeat(Math.min(fmt.decimals, 8))}` : hash;
  const withPercent = fmt.percent !== "none" ? `${body}%` : body;
  const withCurrency = fmt.currency ? `"${fmt.currency.replace(/"/g, "")}"${withPercent}` : withPercent;
  if (fmt.negative === "parens") return `${withCurrency};(${withCurrency})`;
  return withCurrency;
}

function excelDateFormat(fmt: ColumnFormat): string {
  if (fmt.datePattern === "mdy") return "mm/dd/yyyy";
  if (fmt.datePattern === "iso") return "yyyy-mm-dd";
  if (fmt.datePattern === "long") return "dd mmm yyyy";
  if (fmt.datePattern === "datetime") return "dd/mm/yyyy hh:mm:ss";
  return "dd/mm/yyyy";
}

function dateSerial(iso: string): number | null {
  const match = parseDate(iso)?.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!match) return null;
  const utc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const epoch = Date.UTC(1899, 11, 30);
  const seconds = Number(match[4] ?? 0) * 3600 + Number(match[5] ?? 0) * 60 + Number(match[6] ?? 0);
  return (utc - epoch) / 86400000 + seconds / 86400;
}

export function buildJson(result: ProcessResult, meta: FileMeta): Blob {
  const payload = {
    generator: "DocBit",
    sourceFile: meta.fileName,
    recordCount: result.rows.length,
    columns: result.included.map((column) => column.name),
    records: result.rows.map((row) => recordOf(row, result.included)),
    groups: result.summaries.map((summary) => ({
      label: summary.label,
      level: summary.depth + 1,
      count: summary.count,
      metrics: Object.fromEntries(summary.metrics.map((metric) => [headerFor(metric), metric.value])),
    })),
    grandTotal: Object.fromEntries(
      result.grand.map((metric) => {
        const column = result.columns.find((item) => item.id === metric.columnId);
        const name = metric.op === "count" ? "Count records" : `${metric.op} of ${column?.name ?? "value"}`;
        return [name, metric.value];
      }),
    ),
  };
  return new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
}

function recordOf(row: DataRow, columns: Column[]): Record<string, Cell> {
  // A null-prototype record preserves user headers such as "__proto__" as data
  // instead of invoking Object.prototype's legacy setter.
  const out = Object.create(null) as Record<string, Cell>;
  for (const column of columns) out[column.name] = row.cells[column.id] ?? null;
  return out;
}

export async function buildPdf(result: ProcessResult, report: ReportConfig, templateId: import("./templates.ts").ReportTemplateId = "custom", source?: { fileName?: string; importedAt?: string; generatedAt?: string }, definitionConfig?: { id: string; mappings: Record<string, string> }): Promise<Blob> {
  const [{ renderPdfDocumentInWorker }, { buildReportModel }] = await Promise.all([
    import("./pdf/client.ts"),
    import("./report-model.ts"),
  ]);
  // Build the canonical resolved model before rendering. This is the contract
  // used by the in-app preview and PDF renderer as the report architecture evolves.
  const model = buildReportModel(result, report, templateId, source, definitionConfig);
  return (await renderPdfDocumentInWorker(result, report, model)).blob;
}

export function saveBlob(blob: Blob, filename: string) {
  download(blob, filename);
}
