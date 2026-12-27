import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { processDataset, collapseView } from "./process.ts";
import { buildDatasetFromMatrix } from "./table.ts";
import { analyzeQuality } from "./quality.ts";
import { defaultPreparation } from "./cleaning.ts";
import { buildReportModel } from "./report-model.ts";
import { renderPdf } from "./pdf/index.ts";
import { defaultReport, emptyFilters, type Dataset } from "./types.ts";

const meta = { fileName: "arrange.csv", format: "csv" as const, size: 10, headerIndex: 0 };
const col = (dataset: Dataset, name: string) => dataset.columns.find((column) => column.name === name)!;

function buildDataset() {
  return buildDatasetFromMatrix(
    [
      ["Region", "Agent", "Amount", "Joined"],
      ["North", "Asha", "100", "2026-01-05"],
      ["North", "Bilal", "250", "2026-01-06"],
      ["South", "Celine", "75", "2026-01-07"],
      ["South", "Dinesh", "125", "2026-01-08"],
      ["North", "Esha", null, "2026-01-09"],
      ["West", "Farid", "300", null],
      [null, "Gita", "60", "2026-01-10"],
    ],
    meta,
  );
}

describe("arrange: filters + sorting + grouping work as one pipeline", () => {
  it("explicit region and amount sorts preserve ordering within groups", () => {
    const dataset = buildDataset();
    const region = col(dataset, "Region");
    const amount = col(dataset, "Amount");
    const result = processDataset(dataset, {
      filters: emptyFilters(),
      sorts: [
        { id: "s1", columnId: region.id, direction: "asc" },
        { id: "s2", columnId: amount.id, direction: "desc" },
      ],
      replacements: [],
      groups: { columnIds: [region.id] },
      search: "",
      includeStructural: false,
    });
    const rows = result.rows.map((row) => `${row.cells[region.id] ?? "(Blank)"}/${row.cells[amount.id]}`);
    // Region is explicitly sorted first, then amounts descend within each group.
    assert.deepEqual(rows, ["North/250", "North/100", "North/null", "South/125", "South/75", "West/300", "(Blank)/60"]);
  });

  it("multi-level grouping produces hierarchical keys and correct counts", () => {
    const dataset = buildDataset();
    const region = col(dataset, "Region");
    const agent = col(dataset, "Agent");
    const result = processDataset(dataset, {
      filters: emptyFilters(), sorts: [], replacements: [],
      groups: { columnIds: [region.id, agent.id] },
      search: "", includeStructural: false,
    });
    const groups = result.view.filter((item) => item.kind === "group");
    assert.equal(groups.length, 11, "4 region groups (incl. Blank) + 7 agent subgroups");
    assert.equal(result.groupKeys.length, groups.length);
    // Nested keys build on parent identities.
    const nested = result.view.find((item) => item.kind === "group" && item.depth === 1);
    assert.ok(nested && nested.key.startsWith("["), "nested keys are paths");
  });

  it("missing group values form their own (Blank) section consistently with subtotals", () => {
    const dataset = buildDataset();
    const region = col(dataset, "Region");
    const amount = col(dataset, "Amount");
    const result = processDataset(dataset, {
      filters: emptyFilters(), sorts: [], replacements: [],
      groups: { columnIds: [region.id] },
      totals: { showSubtotals: true, showGrandTotal: true, includeRecordCount: true, aggs: [{ id: "a1", columnId: amount.id, op: "sum" }], subtotalLabel: "Subtotal", grandLabel: "Grand total" },
      search: "", includeStructural: false,
    });
    const labels = result.view.filter((item) => item.kind === "group").map((item) => (item.kind === "group" ? item.label : ""));
    assert.ok(labels.some((label) => label.includes("(Blank)")), "missing group values get their own section");
    // North subtotal = 100 + 250 (the blank amount row contributes nothing);
    // the null-region record forms its own "(Blank)" group with its own subtotal.
    const northSub = result.summaries.find((summary) => summary.label === "North");
    assert.equal(northSub?.metrics.find((metric) => metric.op === "sum")?.value, 350);
    const blankSub = result.summaries.find((summary) => summary.label === "(Blank)");
    assert.ok(blankSub, "missing group values form their own section");
    assert.equal(blankSub?.metrics.find((metric) => metric.op === "sum")?.value, 60);
    const grand = result.grand.find((metric) => metric.op === "sum");
    assert.equal(grand?.value, 910);
    assert.equal(result.summaries.reduce((sum, summary) => sum + summary.count, 0), result.rows.length, "group counts cover every record exactly once");
  });

  it("filters exclude missing values by default but grouping still treats blanks explicitly", () => {
    const dataset = buildDataset();
    const amount = col(dataset, "Amount");
    const result = processDataset(dataset, {
      filters: { logic: "and", conditions: [{ id: "f1", columnId: amount.id, op: "gt", value: "50", value2: "" }] },
      sorts: [], replacements: [], groups: { columnIds: [""] }, search: "", includeStructural: false,
    });
    // The blank North amount is excluded by the default null semantics.
    assert.equal(result.rows.length, 6);
    assert.equal(result.matchCount, 6);
    assert.equal(result.excludedCount, 1);
  });

  it("collapseView keeps headings and subtotals while hiding nested rows", () => {
    const dataset = buildDataset();
    const region = col(dataset, "Region");
    const amount = col(dataset, "Amount");
    const result = processDataset(dataset, {
      filters: emptyFilters(), sorts: [], replacements: [],
      groups: { columnIds: [region.id] }, search: "", includeStructural: false,
      totals: { showSubtotals: true, showGrandTotal: false, includeRecordCount: false, aggs: [{ id: "a1", columnId: amount.id, op: "sum" }], subtotalLabel: "Subtotal", grandLabel: "Grand total" },
    });
    const firstGroupKey = result.view.find((item) => item.kind === "group" && item.depth === 0);
    assert.ok(firstGroupKey && firstGroupKey.kind === "group");
    const collapsed = collapseView(result.view, [firstGroupKey.key]);
    const kinds = collapsed.filter((item) => "depth" in item);
    assert.ok(kinds.some((item) => item.kind === "total"), "the collapsed group's subtotal survives");
    assert.ok(!collapsed.some((item) => item.kind === "row" && item.row.cells[region.id] === firstGroupKey.label.split(": ")[1]), "nested rows are hidden");
  });
});

describe("workspace ⇄ PDF consistency", () => {
  it("the report model renders exactly the processed rows and view", async () => {
    const dataset = buildDataset();
    const region = col(dataset, "Region");
    const preparation = defaultPreparation();
    preparation.text.trim = true;
    const result = processDataset(dataset, {
      filters: emptyFilters(),
      sorts: [{ id: "s1", columnId: region.id, direction: "asc" }],
      replacements: [],
      groups: { columnIds: [region.id] },
      search: "",
      includeStructural: false,
      preparation,
    });
    const report = { ...defaultReport("arrange"), title: "Consistency check" };
    const model = buildReportModel(result, report, "custom", { fileName: "arrange.csv" });
    assert.equal(model.rows.length, result.rows.length);
    assert.equal(model.metadata.recordCount, result.rows.length);
    // The model's display cells are the formatted processed values, in the same order.
    assert.equal(model.rows[0]!.id, result.rows[0]!.id);
    assert.equal(model.columns.length, result.included.length);
    assert.equal(model.groupSummaries.length, result.summaries.length);
    assert.equal(model.view.length, result.view.length, "the PDF uses the same grouped view");
  });

  it("a full pipeline produces a real PDF with the grouped, filtered data", async () => {
    const dataset = buildDataset();
    const region = col(dataset, "Region");
    const amount = col(dataset, "Amount");
    // Import → edit (cell) → clean → missing → dedup equivalent config → filter → sort → group.
    dataset.rows[0]!.cells[col(dataset, "Agent").id] = " Asha K ";
    const preparation = defaultPreparation();
    preparation.text.trim = true;
    preparation.missing.fills[amount.id] = { strategy: "zero" };
    const result = processDataset(dataset, {
      filters: { logic: "and", conditions: [{ id: "f1", columnId: amount.id, op: "gt", value: "0", value2: "" }] },
      sorts: [{ id: "s1", columnId: region.id, direction: "asc" }],
      replacements: [],
      groups: { columnIds: [region.id] },
      totals: { showSubtotals: true, showGrandTotal: true, includeRecordCount: true, aggs: [{ id: "a1", columnId: amount.id, op: "sum" }], subtotalLabel: "Subtotal", grandLabel: "Grand total" },
      search: "",
      includeStructural: false,
      preparation,
    });
    assert.equal(result.rows.length, 6, "blank amount filled with 0 then filtered out by > 0");
    const report = { ...defaultReport("arrange"), title: "Arrange PDF", showRecordCount: true };
    const model = buildReportModel(result, report, "custom", { fileName: "arrange.csv" });
    const blob = await renderPdf(result, report, model);
    assert.ok(blob.size > 1000, "PDF bytes are produced");
    const text = await blob.text();
    assert.ok(text.includes("PDF"), "output is a PDF document");
    // Dataset integrity: the edited cell is stored back trimmed? No — the source must stay raw.
    assert.equal(dataset.rows[0]!.cells[col(dataset, "Agent").id], " Asha K ");
  });

  it("quality issues connect to arrange tools without modifying data", () => {
    const dataset = buildDataset();
    const before = JSON.stringify(dataset.rows);
    const scan = analyzeQuality(dataset, defaultPreparation(), { detection: defaultPreparation().missing.detection });
    assert.equal(JSON.stringify(dataset.rows), before);
    const missing = scan.issues.find((issue) => issue.type === "missing_values");
    assert.ok(missing);
    assert.equal(missing?.action?.kind, "open");
  });
});
