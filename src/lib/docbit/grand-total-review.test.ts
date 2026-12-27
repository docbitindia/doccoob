import assert from "node:assert/strict";
import test from "node:test";
import { buildDatasetFromMatrix } from "./table.ts";
import { processDataset } from "./process.ts";
import { defaultGroups, defaultReport, defaultTotals, emptyFilters } from "./types.ts";

const base = {
  filters: emptyFilters(),
  sorts: [],
  replacements: [],
  search: "",
  includeStructural: false,
};

test("grand totals aggregate the filtered rows rather than summing displayed subtotals", () => {
  const dataset = buildDatasetFromMatrix(
    [["Region", "Amount"], ["North", 10], ["North", 20], ["South", 30], ["South", null]],
    { fileName: "grand-total-review.csv", format: "csv", size: 128, headerIndex: 0 },
  );
  const region = dataset.columns.find((column) => column.name === "Region")!;
  const amount = dataset.columns.find((column) => column.name === "Amount")!;
  const groups = { ...defaultGroups(), columnIds: [region.id, ""] };
  const totals = {
    ...defaultTotals(), showSubtotals: true, showGrandTotal: true,
    aggs: [
      { id: "sum", columnId: amount.id, op: "sum" as const },
      { id: "distinct", columnId: amount.id, op: "distinct_count" as const },
    ],
  };
  const result = processDataset(dataset, { ...base, groups, totals });
  assert.deepEqual(result.grand.map((metric) => metric.value), [60, 3]);
  const grandRow = result.view.find((item) => item.kind === "total" && item.variant === "grand");
  assert.ok(grandRow && grandRow.kind === "total");
  assert.equal(grandRow.label, "Grand total");
  assert.equal(result.view.filter((item) => item.kind === "total" && item.variant === "sub").length, 2);
  assert.deepEqual(result.summaries.map((summary) => summary.count), [2, 2]);
});

test("grand totals recalculate from filtered rows and preserve non-additive aggregation semantics", () => {
  const dataset = buildDatasetFromMatrix(
    [["Region", "Amount"], ["North", 10], ["North", 20], ["South", 30], ["South", null]],
    { fileName: "grand-total-filter-review.csv", format: "csv", size: 128, headerIndex: 0 },
  );
  const amount = dataset.columns.find((column) => column.name === "Amount")!;
  const groups = defaultGroups();
  const totals = {
    ...defaultTotals(), showGrandTotal: true,
    aggs: [
      { id: "sum", columnId: amount.id, op: "sum" as const },
      { id: "average", columnId: amount.id, op: "avg" as const },
      { id: "distinct", columnId: amount.id, op: "distinct_count" as const },
    ],
  };
  const result = processDataset(dataset, {
    ...base,
    groups,
    totals,
    filters: { logic: "and", conditions: [{ id: "f1", columnId: amount.id, op: "gt", value: "10", value2: "" }] },
  });
  assert.equal(result.rows.length, 2);
  assert.deepEqual(result.grand.map((metric) => metric.value), [50, 25, 2]);
});


test("new report defaults keep the summary bar empty until the user adds cards", () => {
  const report = defaultReport("Sample.csv");
  assert.equal(report.createdByLabel, "Created by");
  assert.equal(report.createdBy, "Inayat");
  assert.equal(report.referenceLabel, "Enquiry");
  assert.equal(report.documentReference, "+91 0123456789");
  assert.equal(report.showRecordCount, true);
  assert.deepEqual(report.summaryCards, [], "summary bar starts empty; cards are added explicitly by the user");
});


test("summary totals only accept strictly numeric columns", () => {
  const dataset = buildDatasetFromMatrix(
    [["Date", "Amount", "Mixed", "Label"], ["2026-11-01", 12, "12x", "Order 12"], ["2026-11-02", 18, 22, "Order 13"]],
    { fileName: "strict-numeric.csv", format: "csv", size: 128, headerIndex: 0 },
  );
  const totals = {
    ...defaultTotals(),
    showGrandTotal: true,
    aggs: dataset.columns.filter((column) => column.name !== "Amount").map((column) => ({ id: column.id, columnId: column.id, op: "sum" as const })),
  };
  const result = processDataset(dataset, { ...base, groups: defaultGroups(), totals });
  assert.deepEqual(result.grand, []);
});


test("record counts appear in subtotal and grand-total labels without occupying a numeric column", () => {
  const dataset = buildDatasetFromMatrix(
    [["Region", "Team", "Amount"], ["North", "A", 10], ["North", "A", 15], ["North", "B", 5], ["South", "C", 20]],
    { fileName: "counted-totals.csv", format: "csv", size: 128, headerIndex: 0 },
  );
  const region = dataset.columns.find((column) => column.name === "Region")!;
  const team = dataset.columns.find((column) => column.name === "Team")!;
  const amount = dataset.columns.find((column) => column.name === "Amount")!;
  const result = processDataset(dataset, {
    ...base,
    groups: { ...defaultGroups(), columnIds: [region.id, team.id] },
    totals: {
      ...defaultTotals(), showSubtotals: true, showGrandTotal: true, includeRecordCount: true,
      aggs: [{ id: "sum", columnId: amount.id, op: "sum" }],
    },
  });
  const subtotalRows = result.view.filter((item) => item.kind === "total" && item.variant === "sub");
  assert.equal(subtotalRows.length, 5);
  assert.ok(subtotalRows.every((item) => item.kind === "total" && item.metrics.some((metric) => metric.columnId === null && metric.op === "count")));
  const grandRow = result.view.find((item) => item.kind === "total" && item.variant === "grand");
  assert.ok(grandRow && grandRow.kind === "total");
  assert.equal(grandRow.label, "Grand total · 4 records");
  assert.equal(grandRow.metrics.find((metric) => metric.columnId === null)?.value, 4);
  assert.equal(grandRow.metrics.find((metric) => metric.columnId === amount.id)?.value, 50);
});


test("grand total can be displayed with no numeric columns selected", () => {
  const dataset = buildDatasetFromMatrix(
    [["Name", "Status"], ["A", "Open"], ["B", "Closed"]],
    { fileName: "label-only-grand-total.csv", format: "csv", size: 64, headerIndex: 0 },
  );
  const result = processDataset(dataset, {
    ...base,
    groups: defaultGroups(),
    totals: { ...defaultTotals(), showGrandTotal: true },
  });
  assert.deepEqual(result.grand, []);
  const grandRow = result.view.find((item) => item.kind === "total" && item.variant === "grand");
  assert.ok(grandRow && grandRow.kind === "total");
  assert.equal(grandRow.label, "Grand total");
  assert.deepEqual(grandRow.metrics, []);
});
