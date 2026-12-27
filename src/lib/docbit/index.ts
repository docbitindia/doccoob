/**
 * Local document engine. Runs entirely in the browser; nothing is uploaded.
 * `parse.ts` and `transfer.ts` are imported lazily so they stay out of the first load.
 */
export { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL } from "./limits.ts";
export { processDataset, collectIssues, opsFor, formatMetric } from "./process.ts";
export type { ProcessConfig } from "./process.ts";
export { buildSample, presetFor, SAMPLE_CARDS } from "./samples.ts";
export type { PresetPatch } from "./samples.ts";

export { REPORT_TEMPLATES, getReportTemplate, suggestTemplateMappings, validateTemplate } from "./templates.ts";
export type { ReportTemplate, ReportTemplateId, TemplateField } from "./templates.ts";
export { buildReportModel } from "./report-model.ts";
export type { ReportModel } from "./report-model.ts";

export { aggregateValues, aggregateColumn, derivePeriod, groupByPeriod, calculateRatio, calculateVariance, calculatePercentageChange, compareActualToTarget, rankRecords } from "./analytics.ts";
export type { AnalyticsAggregation, PeriodGranularity, NumericDirection, NumericMetricResult, RankedRecord, PeriodGroup, NumericComparison } from "./analytics.ts";

export { REPORT_DEFINITIONS, getReportDefinition, suggestDefinitionMappings, validateDefinitionMappings, evaluateReportDefinition } from "./report-definitions.ts";
export type { ReportDefinition, ReportFieldDefinition, ReportMetricDefinition, DefinedMetricResult } from "./report-definitions.ts";
export { renderDataTablePdf } from "./pdf/data-table.ts";
export type { DataTablePdfOptions } from "./pdf/data-table.ts";
