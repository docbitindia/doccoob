import assert from "node:assert/strict";
import test from "node:test";
import { buildDatasetFromMatrix } from "./table.ts";
import { REPORT_DEFINITIONS, evaluateReportDefinition, suggestDefinitionMappings, validateDefinitionMappings } from "./report-definitions.ts";
import { processDataset } from "./process.ts";
import { buildReportModel } from "./report-model.ts";
import { defaultGroups, emptyFilters, defaultReport } from "./types.ts";

const definition = (id: string) => REPORT_DEFINITIONS.find((item) => item.id === id)!;

test("report definition catalogue has unique IDs and required structure", () => {
  const ids = REPORT_DEFINITIONS.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(REPORT_DEFINITIONS.length >= 10);
  for (const item of REPORT_DEFINITIONS) {
    assert.ok(item.name.length > 0);
    assert.ok(item.metrics.length > 0);
    assert.ok(item.fields.every((field) => field.acceptedTypes.length > 0));
  }
});

test("budget vs actual definition computes totals, absolute variance and percentage variance", () => {
  const dataset = buildDatasetFromMatrix([["Actual", "Budget"], [120, 100], [80, 100]], { fileName: "budget.csv", format: "csv", size: 20, headerIndex: 0 });
  const item = definition("budget-vs-actual");
  const mappings = { actual: dataset.columns[0]!.id, target: dataset.columns[1]!.id };
  assert.equal(validateDefinitionMappings(item, dataset.columns, mappings).compatible, true);
  const result = evaluateReportDefinition(item, dataset.rows, mappings);
  assert.equal(result.metrics.find((metric) => metric.id === "actual_total")?.value, 200);
  assert.equal(result.metrics.find((metric) => metric.id === "target_total")?.value, 200);
  assert.equal(result.metrics.find((metric) => metric.id === "variance")?.value, 0);
  assert.equal(result.metrics.find((metric) => metric.id === "variance_percent")?.value, 0);
});

test("ratio definition handles zero denominator without emitting Infinity", () => {
  const dataset = buildDatasetFromMatrix([["Revenue", "Cost"], [50, 0], [30, 0]], { fileName: "ratio.csv", format: "csv", size: 20, headerIndex: 0 });
  const item = definition("ratio-analysis");
  const result = evaluateReportDefinition(item, dataset.rows, { numerator: dataset.columns[0]!.id, denominator: dataset.columns[1]!.id });
  assert.equal(result.metrics.find((metric) => metric.id === "ratio")?.value, null);
  assert.ok(result.warnings.some((warning) => warning.includes("denominator is zero")));
});

test("explicit report definition metrics are integrated into the canonical report model", () => {
  const dataset = buildDatasetFromMatrix([["Actual", "Budget"], [125, 100], [75, 100]], { fileName: "budget.csv", format: "csv", size: 20, headerIndex: 0 });
  const result = processDataset(dataset, { filters: emptyFilters(), sorts: [], replacements: [], groups: defaultGroups(), search: "", includeStructural: false });
  const report = buildReportModel(result, defaultReport("Budget"), "financial", undefined, { id: "budget-vs-actual", mappings: { actual: dataset.columns[0]!.id, target: dataset.columns[1]!.id } });
  assert.equal(report.definition?.id, "budget-vs-actual");
  assert.equal(report.kpis.find((kpi) => kpi.id === "defined-variance")?.rawValue, 0);
  assert.equal(report.kpis.find((kpi) => kpi.id === "defined-variance")?.displayValue, "0.00");
  assert.equal(report.kpis.find((kpi) => kpi.id === "defined-variance_percent")?.displayValue, "0.00%");
});

test("mapping suggestions do not fabricate missing required columns", () => {
  const dataset = buildDatasetFromMatrix([["Description"], ["A"]], { fileName: "text.csv", format: "csv", size: 10, headerIndex: 0 });
  const item = definition("budget-vs-actual");
  const mappings = suggestDefinitionMappings(item, dataset.columns);
  assert.deepEqual(mappings, {});
  assert.equal(validateDefinitionMappings(item, dataset.columns, mappings).compatible, false);
});


test("report model blocks calculated metrics when required mappings are invalid", () => {
  const dataset = buildDatasetFromMatrix([["Actual"], [125]], { fileName: "incomplete.csv", format: "csv", size: 10, headerIndex: 0 });
  const result = processDataset(dataset, { filters: emptyFilters(), sorts: [], replacements: [], groups: defaultGroups(), search: "", includeStructural: false });
  const report = buildReportModel(result, defaultReport("Incomplete budget"), "financial", undefined, { id: "budget-vs-actual", mappings: { actual: dataset.columns[0]!.id } });
  assert.equal(report.kpis.some((kpi) => kpi.id.startsWith("defined-")), false);
  assert.ok(report.warnings.some((warning) => warning.includes("missing required mappings")));
});
