import assert from "node:assert/strict";
import test from "node:test";
import { buildDatasetFromMatrix } from "./table.ts";
import { processDataset } from "./process.ts";
import { defaultGroups, defaultTotals, emptyFilters } from "./types.ts";

test("expanded aggregations are available in the existing grouped processing pipeline", () => {
  const dataset = buildDatasetFromMatrix(
    [["Department", "Employee", "Score"], ["A", "Ali", 10], ["A", "Sara", 20], ["A", "Ali", 30], ["B", "Mina", 8]],
    { fileName: "analytics.csv", format: "csv", size: 128, headerIndex: 0 },
  );
  const department = dataset.columns.find((column) => column.name === "Department")!;
  const score = dataset.columns.find((column) => column.name === "Score")!;
  const groups = { ...defaultGroups(), columnIds: [department.id, ""] };
  const totals = {
    ...defaultTotals(),
    showSubtotals: true,
    showGrandTotal: true,
    aggs: [
      { id: "distinct", columnId: score.id, op: "distinct_count" as const },
      { id: "count-values", columnId: score.id, op: "count_values" as const },
      { id: "median", columnId: score.id, op: "median" as const },
      { id: "range", columnId: score.id, op: "range" as const },
      { id: "stddev", columnId: score.id, op: "stddev" as const },
    ],
  };
  const result = processDataset(dataset, {
    filters: emptyFilters(), sorts: [], replacements: [], groups, totals, search: "", includeStructural: false,
  });
  const groupA = result.summaries.find((summary) => summary.label === "A")!;
  assert.equal(groupA.metrics.find((metric) => metric.op === "distinct_count")?.value, 3);
  assert.equal(groupA.metrics.find((metric) => metric.op === "count_values")?.value, 3);
  assert.equal(groupA.metrics.find((metric) => metric.op === "median")?.value, 20);
  assert.equal(groupA.metrics.find((metric) => metric.op === "range")?.value, 20);
  assert.ok(Math.abs((groupA.metrics.find((metric) => metric.op === "stddev")?.value ?? 0) - Math.sqrt(200 / 3)) < 1e-10);
});
