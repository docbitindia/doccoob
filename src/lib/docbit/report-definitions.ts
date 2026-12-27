import type { Column, ColumnType, DataRow } from "./types.ts";
import { aggregateValues, calculateRatio, compareActualToTarget, type AnalyticsAggregation } from "./analytics.ts";

export type ReportFieldDefinition = {
  id: string;
  label: string;
  required: boolean;
  acceptedTypes: ColumnType[];
  suggestedNames: string[];
};

export type ReportMetricOperation = AnalyticsAggregation | "ratio" | "variance" | "variance_percent";
export type ReportMetricDefinition = {
  id: string;
  label: string;
  operation: ReportMetricOperation;
  fieldId?: string;
  numeratorFieldId?: string;
  denominatorFieldId?: string;
  actualFieldId?: string;
  targetFieldId?: string;
  scale?: number;
};

export type ReportDefinition = {
  id: string;
  name: string;
  family: string;
  description: string;
  fields: ReportFieldDefinition[];
  metrics: ReportMetricDefinition[];
  defaultSections: Array<"summary" | "kpis" | "table" | "findings">;
  limitations: string[];
};

const text: ColumnType[] = ["text", "mixed"];
const numeric: ColumnType[] = ["number", "mixed"];
const date: ColumnType[] = ["date", "text", "mixed"];
const sections = ["summary", "kpis", "table", "findings"] as const;
const field = (id: string, label: string, acceptedTypes: ColumnType[], suggestedNames: string[], required = true): ReportFieldDefinition => ({ id, label, acceptedTypes, suggestedNames, required });
const metric = (id: string, label: string, operation: ReportMetricOperation, fieldId?: string, extra: Partial<ReportMetricDefinition> = {}): ReportMetricDefinition => ({ id, label, operation, ...(fieldId ? { fieldId } : {}), ...extra });

/** Reusable report archetypes. These are executable definitions, not 1,000 hard-coded templates. */
export const REPORT_DEFINITIONS: ReportDefinition[] = [
  { id: "transaction-summary", name: "Transaction Summary", family: "Periodic and transactional", description: "Summarize transaction volume and value.", fields: [field("amount", "Transaction amount", numeric, ["amount", "total", "revenue", "sales", "value", "cost"])], metrics: [metric("records", "Records", "row_count"), metric("total", "Total value", "sum", "amount"), metric("average", "Average value", "average", "amount"), metric("transactions", "Non-empty amounts", "count_values", "amount")], defaultSections: [...sections], limitations: ["Does not infer whether an amount represents revenue, cost, tax or profit."] },
  { id: "category-performance", name: "Category Performance", family: "Performance and distribution", description: "Summarize a numeric measure across categories.", fields: [field("category", "Category", text, ["category", "product", "department", "branch", "region", "class"]), field("value", "Measure", numeric, ["amount", "revenue", "sales", "quantity", "units", "value", "score"])], metrics: [metric("records", "Records", "row_count"), metric("total", "Total", "sum", "value"), metric("average", "Average", "average", "value"), metric("categories", "Distinct categories", "distinct_count", "category")], defaultSections: [...sections], limitations: ["The selected category is a grouping dimension; aggregation is across the full filtered dataset until grouped output is configured."] },
  { id: "budget-vs-actual", name: "Budget vs Actual", family: "Financial comparison", description: "Compare actual amounts with budget or target amounts.", fields: [field("actual", "Actual amount", numeric, ["actual", "spent", "expense", "revenue", "achieved"]), field("target", "Budget or target", numeric, ["budget", "target", "planned", "forecast"])], metrics: [metric("actual_total", "Actual total", "sum", "actual"), metric("target_total", "Target total", "sum", "target"), metric("variance", "Variance", "variance", undefined, { actualFieldId: "actual", targetFieldId: "target" }), metric("variance_percent", "Variance %", "variance_percent", undefined, { actualFieldId: "actual", targetFieldId: "target" })], defaultSections: [...sections], limitations: ["Variance is calculated as actual minus target. The user must confirm whether a positive variance is favourable for the selected business metric."] },
  { id: "inventory-position", name: "Inventory Position", family: "Inventory and stock", description: "Summarize recorded stock quantities and distinct items.", fields: [field("item", "Item or SKU", text, ["item", "sku", "product", "material", "stock code"]), field("quantity", "Quantity", numeric, ["quantity", "qty", "units", "stock", "balance"])], metrics: [metric("records", "Stock records", "row_count"), metric("items", "Distinct items", "distinct_count", "item"), metric("units", "Total quantity", "sum", "quantity"), metric("average", "Average quantity per record", "average", "quantity")], defaultSections: [...sections], limitations: ["Does not calculate reorder quantities or stock valuation without explicit business rules and unit-cost fields."] },
  { id: "top-bottom-ranking", name: "Top and Bottom Ranking", family: "Ranking and exceptions", description: "Rank records by a numeric measure.", fields: [field("entity", "Entity", text, ["product", "employee", "customer", "supplier", "branch", "item", "name"]), field("value", "Ranking measure", numeric, ["amount", "revenue", "sales", "score", "quantity", "count", "value"])], metrics: [metric("records", "Records", "row_count"), metric("total", "Total measure", "sum", "value"), metric("average", "Average measure", "average", "value"), metric("distinct_entities", "Distinct entities", "distinct_count", "entity")], defaultSections: [...sections], limitations: ["This definition calculates summary metrics. Actual top/bottom row selection must use the ranking operation in the analytical engine and is not inferred by this KPI definition."] },
  { id: "attendance-summary", name: "Attendance Summary", family: "People and attendance", description: "Summarize attendance records and distinct people.", fields: [field("person", "Person", text, ["employee", "student", "staff", "member", "person", "name"]), field("status", "Attendance status", text, ["status", "attendance", "present", "absence"])], metrics: [metric("records", "Attendance records", "row_count"), metric("people", "Distinct people", "distinct_count", "person"), metric("status_values", "Non-empty statuses", "count_values", "status")], defaultSections: [...sections], limitations: ["Attendance rate requires a reliable denominator of scheduled attendance opportunities; this definition does not invent one."] },
  { id: "service-duration", name: "Service Duration Summary", family: "Time and service", description: "Summarize numeric duration measurements.", fields: [field("duration", "Duration", numeric, ["duration", "hours", "minutes", "resolution time", "lead time", "turnaround"])], metrics: [metric("records", "Records", "row_count"), metric("average_duration", "Average duration", "average", "duration"), metric("median_duration", "Median duration", "median", "duration"), metric("max_duration", "Maximum duration", "maximum", "duration")], defaultSections: [...sections], limitations: ["Duration must already be represented as a numeric value in a consistent unit."] },
  { id: "survey-summary", name: "Survey and Feedback Summary", family: "Research and feedback", description: "Summarize response counts and numeric scores.", fields: [field("response", "Response or respondent", text, ["response", "answer", "feedback", "respondent", "customer"]), field("score", "Optional numeric score", numeric, ["score", "rating", "satisfaction", "value"], false)], metrics: [metric("responses", "Responses", "row_count"), metric("unique_responses", "Distinct responses", "distinct_count", "response"), metric("average_score", "Average score", "average", "score")], defaultSections: [...sections], limitations: ["Text feedback sentiment is not inferred; no AI classification is performed."] },
  { id: "financial-register", name: "Financial Register", family: "Financial registers", description: "Summarize financial records by amount and distinct account or party.", fields: [field("amount", "Amount", numeric, ["amount", "balance", "payment", "cost", "expense", "revenue"]), field("party", "Account or party", text, ["account", "customer", "vendor", "supplier", "employee", "party"], false)], metrics: [metric("records", "Records", "row_count"), metric("amount_total", "Total amount", "sum", "amount"), metric("amount_average", "Average amount", "average", "amount"), metric("parties", "Distinct accounts or parties", "distinct_count", "party")], defaultSections: [...sections], limitations: ["A register total is not a reconciled balance or cash-flow statement without opening balances and transaction semantics."] },
  { id: "periodic-volume", name: "Periodic Volume Summary", family: "Time and periodic", description: "Summarize record volume and measure by an existing date-derived grouping.", fields: [field("date", "Date", date, ["date", "created", "transaction date", "period", "month"]), field("value", "Optional measure", numeric, ["amount", "quantity", "count", "value"], false)], metrics: [metric("records", "Records", "row_count"), metric("total", "Total measure", "sum", "value"), metric("average", "Average measure", "average", "value")], defaultSections: [...sections], limitations: ["Date-period bucketing must be explicitly configured; this definition does not silently reinterpret text dates."] },
  { id: "quality-control", name: "Quality and Exceptions", family: "Compliance and quality", description: "Summarize exception records and distinct issue types.", fields: [field("issue", "Issue or record identifier", text, ["issue", "defect", "complaint", "ticket", "case", "record"]), field("status", "Status", text, ["status", "result", "outcome", "compliance"], false)], metrics: [metric("records", "Records", "row_count"), metric("issues", "Distinct issues", "distinct_count", "issue"), metric("statuses", "Non-empty statuses", "count_values", "status")], defaultSections: [...sections], limitations: ["Compliance status and severity rules must be defined by the user or a domain-specific report definition."] },
  { id: "staff-productivity", name: "Staff Productivity", family: "People and performance", description: "Summarize numeric output by staff member.", fields: [field("person", "Staff member", text, ["employee", "staff", "agent", "technician", "teacher", "name"]), field("output", "Output measure", numeric, ["output", "sales", "tickets", "units", "hours", "revenue", "score"])], metrics: [metric("records", "Records", "row_count"), metric("staff", "Distinct staff", "distinct_count", "person"), metric("total_output", "Total output", "sum", "output"), metric("average_output", "Average output per record", "average", "output")], defaultSections: [...sections], limitations: ["Per-person productivity comparisons require grouping by staff member and may need normalization for hours worked or workload."] },
  { id: "supplier-performance", name: "Supplier Performance", family: "Procurement and supply", description: "Summarize supplier records and numeric procurement measures.", fields: [field("supplier", "Supplier", text, ["supplier", "vendor", "provider"]), field("measure", "Procurement measure", numeric, ["amount", "cost", "quantity", "lead time", "delivery days"])], metrics: [metric("records", "Records", "row_count"), metric("suppliers", "Distinct suppliers", "distinct_count", "supplier"), metric("total", "Total measure", "sum", "measure"), metric("average", "Average measure", "average", "measure")], defaultSections: [...sections], limitations: ["Supplier scorecards require explicit quality, delivery and cost weighting rules."] },
  { id: "ratio-analysis", name: "Ratio Analysis", family: "Financial and operational ratios", description: "Calculate a ratio from two aggregated numeric fields.", fields: [field("numerator", "Numerator", numeric, ["revenue", "profit", "completed", "present", "actual"]), field("denominator", "Denominator", numeric, ["cost", "total", "target", "eligible", "planned"])], metrics: [metric("numerator_total", "Numerator total", "sum", "numerator"), metric("denominator_total", "Denominator total", "sum", "denominator"), metric("ratio", "Ratio", "ratio", undefined, { numeratorFieldId: "numerator", denominatorFieldId: "denominator", scale: 100 })], defaultSections: [...sections], limitations: ["The ratio scale is 100 (percentage-style). Users must confirm that the chosen denominator is meaningful."] },
];

export function getReportDefinition(id: string): ReportDefinition | undefined {
  return REPORT_DEFINITIONS.find((definition) => definition.id === id);
}

export function suggestDefinitionMappings(definition: ReportDefinition, columns: Column[]): Record<string, string> {
  const mappings: Record<string, string> = {};
  for (const item of definition.fields) {
    const candidates = columns.filter((column) => item.acceptedTypes.includes(column.type));
    const match = candidates.find((column) => item.suggestedNames.some((name) => column.name.toLowerCase().includes(name)))
      ?? (item.required && candidates.length === 1 ? candidates[0] : undefined);
    if (match) mappings[item.id] = match.id;
  }
  return mappings;
}

export function validateDefinitionMappings(definition: ReportDefinition, columns: Column[], mappings: Record<string, string>) {
  const unknownFields = Object.keys(mappings).filter((id) => !definition.fields.some((item) => item.id === id));
  const missingRequired = definition.fields.filter((item) => item.required && !mappings[item.id]);
  const missingColumns = definition.fields.filter((item) => mappings[item.id] && !columns.some((column) => column.id === mappings[item.id]));
  const incompatible = definition.fields.filter((item) => {
    const column = columns.find((candidate) => candidate.id === mappings[item.id]);
    return Boolean(column && !item.acceptedTypes.includes(column.type));
  });
  return { unknownFields, missingRequired, missingColumns, incompatible, compatible: !unknownFields.length && !missingRequired.length && !missingColumns.length && !incompatible.length };
}

export type DefinedMetricResult = { id: string; label: string; operation: ReportMetricOperation; value: number | null; inputCount: number; validCount: number; excludedCount: number; warning?: string };
export function evaluateReportDefinition(definition: ReportDefinition, rows: readonly DataRow[], mappings: Record<string, string>): { metrics: DefinedMetricResult[]; warnings: string[] } {
  const metrics: DefinedMetricResult[] = [];
  const warnings: string[] = [];
  const valuesFor = (fieldId: string) => rows.map((row) => row.cells[mappings[fieldId] ?? ""] ?? null);
  const sumFor = (fieldId: string) => aggregateValues(valuesFor(fieldId), "sum");
  for (const spec of definition.metrics) {
    let result: DefinedMetricResult;
    if (spec.operation === "row_count") {
      result = { id: spec.id, label: spec.label, operation: spec.operation, value: rows.length, inputCount: rows.length, validCount: rows.length, excludedCount: 0 };
    } else if (spec.operation === "ratio") {
      const numerator = sumFor(spec.numeratorFieldId ?? "");
      const denominator = sumFor(spec.denominatorFieldId ?? "");
      const value = calculateRatio(numerator.value, denominator.value, spec.scale ?? 1);
      result = { id: spec.id, label: spec.label, operation: spec.operation, value, inputCount: rows.length * 2, validCount: numerator.validCount + denominator.validCount, excludedCount: numerator.excludedCount + denominator.excludedCount, ...(value === null ? { warning: "Ratio is undefined because a source total is unavailable or the denominator is zero." } : {}) };
    } else if (spec.operation === "variance" || spec.operation === "variance_percent") {
      const actual = sumFor(spec.actualFieldId ?? "");
      const target = sumFor(spec.targetFieldId ?? "");
      const comparison = compareActualToTarget(actual.value, target.value);
      const value = spec.operation === "variance" ? comparison.variance : comparison.variancePercent;
      result = { id: spec.id, label: spec.label, operation: spec.operation, value, inputCount: rows.length * 2, validCount: actual.validCount + target.validCount, excludedCount: actual.excludedCount + target.excludedCount, ...(value === null ? { warning: "Comparison is undefined because a source total is unavailable or the target total is zero." } : {}) };
    } else {
      const values = spec.fieldId ? valuesFor(spec.fieldId) : [];
      const aggregated = aggregateValues(values, spec.operation);
      result = { id: spec.id, label: spec.label, operation: spec.operation, value: aggregated.value, inputCount: aggregated.inputCount, validCount: aggregated.validCount, excludedCount: aggregated.excludedCount, ...(aggregated.warning ? { warning: aggregated.warning } : {}) };
    }
    if (result.warning) warnings.push(`${result.label}: ${result.warning}`);
    if (result.excludedCount > 0) warnings.push(`${result.label}: ${result.excludedCount} source value(s) were excluded.`);
    metrics.push(result);
  }
  return { metrics, warnings: [...new Set(warnings)] };
}
