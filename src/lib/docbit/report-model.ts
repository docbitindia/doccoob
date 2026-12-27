import { defaultFormat, formatCell, formatNumber } from "./format.ts";
import { getReportTemplate, type ReportTemplateId } from "./templates.ts";
import type { ProcessResult, ReportConfig, ViewItem } from "./types.ts";
import { evaluateReportDefinition, getReportDefinition, validateDefinitionMappings, type ReportMetricOperation } from "./report-definitions.ts";

export type ReportModel = {
  schemaVersion: 2;
  templateId: ReportTemplateId;
  metadata: { title: string; subtitle: string; sourceFile: string; importedAt: string; generatedAt: string; recordCount: number; columnCount: number };
  sections: Array<{ id: string; kind: "header" | "summary" | "kpis" | "table" | "findings"; title: string; enabled: boolean }>;
  columns: Array<{ id: string; name: string; type: string; format: string }>;
  rows: Array<{ id: string; cells: Record<string, string> }>;
  kpis: Array<{ id: string; label: string; columnId: string | null; operation: "count" | "sum" | "average" | "minimum" | "maximum" | ReportMetricOperation; rawValue: number | null; displayValue: string }>;
  groupSummaries: ProcessResult["summaries"];
  view: ViewItem[];
  totals: Array<{ columnId: string | null; operation: string; value: number | null }>;
  warnings: string[];
  definition: { id: string; name: string } | null;
};

export function buildReportModel(
  result: ProcessResult,
  report: ReportConfig,
  templateId: ReportTemplateId = "custom",
  source?: { fileName?: string; importedAt?: string; generatedAt?: string },
  definitionConfig?: { id: string; mappings: Record<string, string> },
): ReportModel {
  const template = getReportTemplate(templateId);
  const sectionTitles = { header: "Report header", summary: "Executive summary", kpis: "Key indicators", table: "Detailed data", findings: "Data observations" } as const;
  const sectionKinds = ["header", "kpis", "table"] as const;
  const sections = sectionKinds.map((kind) => ({
    id: `${templateId}-${kind}`,
    kind,
    title: sectionTitles[kind],
    enabled: kind === "header" ? report.includeHeader : kind === "kpis" ? report.includeKpis : true,
  }));
  const warnings: string[] = [];
  if (result.rows.length === 0) warnings.push("The current processing settings produce no records.");
  if (result.included.length === 0) warnings.push("The current report has no included columns.");
  if (result.formulaErrors && Object.keys(result.formulaErrors).length) warnings.push(`${Object.keys(result.formulaErrors).length} calculated field errors need review.`);

  const kpis: ReportModel["kpis"] = [{
    id: "records", label: "RECORDS", columnId: null, operation: "count",
    rawValue: result.rows.length, displayValue: result.rows.length.toLocaleString(),
  }];
  for (const column of (definitionConfig ? [] : result.included.filter((item) => item.type === "number"))) {
    const values = result.rows.map((row) => row.cells[column.id]).filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    const sum = values.reduce((total, value) => total + value, 0);
    const avg = values.length ? sum / values.length : null;
    const min = values.length ? values.reduce((current, value) => Math.min(current, value), Number.POSITIVE_INFINITY) : null;
    const max = values.length ? values.reduce((current, value) => Math.max(current, value), Number.NEGATIVE_INFINITY) : null;
    for (const [operation, rawValue] of [["sum", sum], ["average", avg], ["minimum", min], ["maximum", max]] as const) {
      kpis.push({
        id: `${column.id}-${operation}`,
        label: `${operation.toUpperCase()} · ${column.name}`,
        columnId: column.id, operation, rawValue,
        displayValue: rawValue === null ? "—" : formatNumber(rawValue, column.format),
      });
    }
  }

  const definition = definitionConfig ? getReportDefinition(definitionConfig.id) : undefined;
  if (definitionConfig && !definition) warnings.push(`Unknown report definition: ${definitionConfig.id}.`);
  const definitionValidation = definition ? validateDefinitionMappings(definition, result.included, definitionConfig!.mappings) : null;
  if (definitionValidation && !definitionValidation.compatible) {
    if (definitionValidation.missingRequired.length) warnings.push(`Report definition is missing required mappings: ${definitionValidation.missingRequired.map((item) => item.label).join(", ")}.`);
    if (definitionValidation.missingColumns.length) warnings.push("Report definition references columns that are not included in the current report.");
    if (definitionValidation.incompatible.length) warnings.push("Report definition contains incompatible column types.");
    if (definitionValidation.unknownFields.length) warnings.push("Report definition contains unknown field mappings.");
  }
  const defined = definition && definitionValidation?.compatible ? evaluateReportDefinition(definition, result.rows, definitionConfig!.mappings) : null;
  if (defined) {
    for (const item of defined.metrics) {
      kpis.push({ id: `defined-${item.id}`, label: item.label, columnId: null, operation: item.operation, rawValue: item.value, displayValue: item.value === null ? "—" : formatNumber(item.value, { ...defaultFormat(), currency: "", decimals: 2, thousands: true, decimal: "dot", percent: item.operation === "variance_percent" ? "suffix" : "none", negative: "minus" }) });
    }
    warnings.push(...defined.warnings);
  }

  return {
    schemaVersion: 2,
    templateId,
    metadata: { title: report.title, subtitle: report.subtitle, sourceFile: source?.fileName ?? "", importedAt: source?.importedAt ?? "", generatedAt: source?.generatedAt ?? new Date().toISOString(), recordCount: result.rows.length, columnCount: result.included.length },
    sections,
    columns: result.included.map((column) => ({ id: column.id, name: column.name, type: column.type, format: column.type === "number" ? `${column.format.currency}${column.format.decimals} decimals` : column.type === "date" ? column.format.datePattern : "default" })),
    rows: result.rows.map((row) => ({ id: row.id, cells: Object.fromEntries(result.included.map((column) => [column.id, formatCell(row.cells[column.id] ?? null, column)])) })),
    kpis, groupSummaries: result.summaries, view: result.view,
    totals: result.grand.map((metric) => ({ columnId: metric.columnId, operation: metric.op, value: metric.value })),
    warnings,
    definition: definition ? { id: definition.id, name: definition.name } : null,
  };
}
