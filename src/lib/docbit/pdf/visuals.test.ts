import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildSample, buildShowcaseSamplePreset, presetFor } from "../samples.ts";
import { processDataset } from "../process.ts";
import { defaultGroups, defaultReport, emptyFilters } from "../types.ts";
import { buildReportModel } from "../report-model.ts";
import { resolveReportSummaryCards } from "../report-summary.ts";
import {
  PDF_VISUAL_CATALOG,
  createVisual,
  resolveVisualData,
  suggestReportVisuals,
} from "../pdf-visuals.ts";
import { renderPdfDocument } from "./renderer.ts";

describe("PDF visuals engine and vector rendering", () => {
  const baseDataset = buildSample("sales");
  const preset = presetFor("sales", baseDataset);
  const dataset = preset?.dataset ?? baseDataset;
  const processed = processDataset(dataset, {
    filters: emptyFilters(),
    sorts: [],
    replacements: [],
    groups: defaultGroups(),
    search: "",
    includeStructural: false,
  });

  it("provides at least 10 distinct visual types in the catalog", () => {
    assert.ok(PDF_VISUAL_CATALOG.length >= 10, `Expected >= 10 visual types, got ${PDF_VISUAL_CATALOG.length}`);
  });

  it("auto-suggests at least 10 non-empty visuals for the sales dataset", () => {
    const suggested = suggestReportVisuals(processed.included, processed.rows);
    assert.ok(suggested.length >= 10, `Expected >= 10 suggested visuals, got ${suggested.length}`);
    for (const visual of suggested) {
      const resolved = resolveVisualData(visual, processed.rows, processed.included, "#0062D0");
      assert.notEqual(resolved.kind, "empty", `Visual ${visual.type} should resolve cleanly`);
    }
  });

  it("renders a valid multi-visual PDF containing all 12 visual types", async () => {
    const allTwelve = PDF_VISUAL_CATALOG.map((item, index) => createVisual(item.type, processed.included, index));
    const report = {
      ...defaultReport("Sales analytics"),
      title: "Executive Sales Visual Report",
      visuals: allTwelve,
      visualsPosition: "before_table" as const,
    };
    const model = buildReportModel(processed, report, "sales", { fileName: "sales.csv" });
    const output = await renderPdfDocument(processed, report, model);
    assert.equal(output.blob.type, "application/pdf");
    assert.ok(output.pages >= 2, `Expected multiple pages for 12 visuals + table, got ${output.pages}`);
    assert.ok(output.blob.size > 12_000, `Expected rich vector PDF > 12KB, got ${output.blob.size}`);
    const bytes = new Uint8Array(await output.blob.arrayBuffer());
    assert.ok(new TextDecoder().decode(bytes.slice(0, 5)).startsWith("%PDF-"));
  });

  it("supports after_table placement cleanly", async () => {
    const suggested = suggestReportVisuals(processed.included, processed.rows).slice(0, 4);
    const report = {
      ...defaultReport("Sales post-table"),
      visuals: suggested,
      visualsPosition: "after_table" as const,
    };
    const output = await renderPdfDocument(processed, report);
    assert.equal(output.blob.type, "application/pdf");
    assert.ok(output.pages >= 2);
  });

  it("avoids picking numeric date or ID columns like Reg.Date as summable metrics", () => {
    const baseCol = processed.included[0]!;
    const regCols = [
      { ...baseCol, id: "c_date", sourceName: "Reg.Date", name: "Reg.Date", type: "number" as const },
      { ...baseCol, id: "c_dept", sourceName: "Department", name: "Department", type: "text" as const },
      { ...baseCol, id: "c_status", sourceName: "Status", name: "Status", type: "text" as const },
    ];
    const regRows = [
      { id: "r1", structural: false, cells: { c_date: 20260312, c_dept: "Pathology", c_status: "Completed" } },
      { id: "r2", structural: false, cells: { c_date: 20260314, c_dept: "Radiology", c_status: "Pending" } },
      { id: "r3", structural: false, cells: { c_date: 20260315, c_dept: "Pathology", c_status: "Completed" } },
      { id: "r4", structural: false, cells: { c_date: 20260316, c_dept: "Microbiology", c_status: "Completed" } },
    ];
    const suggested = suggestReportVisuals(regCols, regRows);
    assert.ok(suggested.length >= 10, `Expected >= 10 count/category visuals, got ${suggested.length}`);
    assert.ok(!suggested.some((v) => v.type === "histogram" && v.valueColumnId === "c_date"));
    assert.ok(suggested.every((v) => v.operation === "count"));
  });

  it("builds a complete pre-prepared showcase sample with groups, formulas, summary cards, and PDF visuals", async () => {
    const preset = buildShowcaseSamplePreset();
    assert.equal(preset.groups.columnIds.filter(Boolean).length, 2);
    assert.ok(preset.totals.showSubtotals && preset.totals.showGrandTotal);
    assert.ok((preset.report.visuals?.length ?? 0) >= 6);
    assert.ok((preset.report.summaryCards?.length ?? 0) >= 4);

    const processed = processDataset(preset.dataset, {
      filters: preset.filters,
      sorts: preset.sorts,
      replacements: preset.replacements,
      groups: preset.groups,
      totals: preset.totals,
      preparation: preset.preparation,
      search: "",
      includeStructural: false,
    });
    assert.equal(Object.keys(processed.formulaErrors).length, 0);
    assert.ok(processed.view.some((item) => item.kind === "group"));
    assert.ok(processed.view.some((item) => item.kind === "total" && item.variant === "sub"));
    assert.ok(processed.view.some((item) => item.kind === "total" && item.variant === "grand"));

    for (const visual of preset.report.visuals ?? []) {
      const resolved = resolveVisualData(visual, processed.rows, processed.included, preset.report.brandColor);
      assert.notEqual(resolved.kind, "empty", `Expected showcase visual ${visual.type} to resolve`);
    }

    const reportForPdf = {
      ...preset.report,
      summaryCards: resolveReportSummaryCards(preset.report.summaryCards, processed.rows, processed.included),
    };
    const model = buildReportModel(processed, reportForPdf, "data", { fileName: preset.dataset.meta.fileName });
    const output = await renderPdfDocument(processed, reportForPdf, model);
    assert.equal(output.blob.type, "application/pdf");
    assert.ok(output.pages >= 2);
  });

  it("omits visual insights header text and places record count below visuals before the data table", async () => {
    const { inflateSync } = await import("node:zlib");
    const firstVisual = suggestReportVisuals(processed.included, processed.rows).slice(0, 1);
    const report = {
      ...defaultReport("Sales Compact"),
      title: "Compact Visual Order Report",
      showRecordCount: true,
      visuals: firstVisual,
      visualsPosition: "before_table" as const,
      orientation: "portrait" as const,
    };
    const model = buildReportModel(processed, report, "sales", { fileName: "sales.csv" });
    const output = await renderPdfDocument(processed, report, model);
    const bytes = Buffer.from(await output.blob.arrayBuffer());
    const rawPdf = bytes.toString("latin1");

    const streamTexts: string[] = [];
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    for (const match of rawPdf.matchAll(streamRegex)) {
      const chunk = Buffer.from(match[1]!, "latin1");
      try {
        streamTexts.push(inflateSync(chunk).toString("latin1"));
      } catch {
        streamTexts.push(match[1]!);
      }
    }
    const allContent = streamTexts.join("\n");
    assert.ok(!allContent.includes("VISUAL INSIGHTS"), "Expected VISUAL INSIGHTS header to be removed");
    assert.ok(!/\b1 visuals?\b/i.test(allContent), "Expected visual count label to be removed");

    const visualTitle = firstVisual[0]!.title;
    const visualPos = allContent.indexOf(visualTitle);
    const recordsPos = allContent.indexOf("records");
    const firstColHeader = processed.included[0]!.name;
    const tableHeadPos = allContent.indexOf(firstColHeader, Math.max(0, recordsPos));
    assert.ok(visualPos !== -1, `Expected visual card title "${visualTitle}" in PDF stream`);
    assert.ok(recordsPos > visualPos, "Expected record count to render after visuals");
    assert.ok(tableHeadPos > recordsPos, "Expected data table to render after record count");
  });

  it("honors the configured max-categories limit for category visuals", () => {
    const cols = [
      { ...processed.included[0]!, id: "c_region", sourceName: "Region", name: "Region", type: "text" as const },
      { ...processed.included[0]!, id: "c_amt", sourceName: "Amount", name: "Amount", type: "number" as const },
    ];
    const rows = Array.from({ length: 40 }, (_, i) => ({
      id: `r${i}`,
      structural: false,
      cells: { c_region: `Region ${String(i + 1).padStart(2, "0")}`, c_amt: (i + 1) * 10 },
    }));
    for (const type of ["horizontal_bar", "bar", "donut", "pie", "waterfall"] as const) {
      for (const limit of [10, 12]) {
        const visual = { ...createVisual(type, cols), categoryColumnId: "c_region", valueColumnId: "c_amt", limit };
        const resolved = resolveVisualData(visual, rows, cols, "#0062D0");
        assert.equal(resolved.kind, "category", `${type} should resolve`);
        assert.equal(
          resolved.items.length, limit,
          `${type} with limit ${limit} should show exactly ${limit} categories, got ${resolved.items.length}`,
        );
      }
    }
  });

  it("honors the configured max-categories limit for grouped bar charts", () => {
    const cols = [
      { ...processed.included[0]!, id: "c_cat", sourceName: "Category", name: "Category", type: "text" as const },
      { ...processed.included[0]!, id: "c_seg", sourceName: "Segment", name: "Segment", type: "text" as const },
      { ...processed.included[0]!, id: "c_val", sourceName: "Value", name: "Value", type: "number" as const },
    ];
    const rows = Array.from({ length: 120 }, (_, i) => ({
      id: `r${i}`,
      structural: false,
      cells: {
        c_cat: `Category ${String(Math.floor(i / 10) + 1).padStart(2, "0")}`,
        c_seg: `Segment ${["A", "B", "C"][i % 3]!}`,
        c_val: i + 1,
      },
    }));
    const visual = { ...createVisual("grouped_bar", cols), categoryColumnId: "c_cat", seriesColumnId: "c_seg", valueColumnId: "c_val", limit: 12 };
    const resolved = resolveVisualData(visual, rows, cols, "#0062D0");
    assert.equal(resolved.kind, "grouped_bar");
    assert.equal(resolved.series.categories.length, 12, `Expected 12 categories, got ${resolved.series.categories.length}`);
  });
});
