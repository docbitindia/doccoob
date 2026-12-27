import assert from "node:assert/strict";
import test from "node:test";

import { buildDatasetFromMatrix } from "./table.ts";
import { processDataset } from "./process.ts";
import { analyzeQuality } from "./quality.ts";
import { defaultPreparation } from "./cleaning.ts";
import { defaultFormat } from "./format.ts";
import { buildCsv } from "./transfer.ts";
import { resolveVisualData } from "./pdf-visuals.ts";
import {
  defaultGroups,
  defaultTotals,
  emptyFilters,
  type Column,
  type DataRow,
  type ReportVisual,
} from "./types.ts";

function buildLargeMatrix(rowCount: number): string[][] {
  const matrix: string[][] = [["Region", "Category", "Date", "Quantity", "Unit Price", "Notes"]];
  const regions = ["North", "South", "East", "West"];
  const cats = ["Hardware", "Software", "Services", "Support"];
  for (let i = 0; i < rowCount; i += 1) {
    matrix.push([
      regions[i % regions.length]!,
      cats[(i * 3) % cats.length]!,
      `2025-0${(i % 9) + 1}-${String((i % 28) + 1).padStart(2, "0")}`,
      String((i % 50) + 1),
      String(((i % 200) + 10) * 1.25),
      i % 20 === 0 ? "  urgent item  " : "standard",
    ]);
  }
  return matrix;
}

test("large dataset matrix import, processing, quality scan, and CSV export complete cleanly", () => {
  const t0 = performance.now();
  const matrix = buildLargeMatrix(55_000);
  const dataset = buildDatasetFromMatrix(matrix, {
    fileName: "large-scale.csv",
    format: "csv",
    size: 2_500_000,
  });
  assert.equal(dataset.rows.length, 55_000);

  const qtyCol = dataset.columns[3]!;
  const priceCol = dataset.columns[4]!;
  const notesCol = dataset.columns[5]!;
  const totalCol: Column = {
    id: "col_calc_total",
    name: "Line Total",
    sourceName: "Line Total",
    type: "number",
    typeLocked: true,
    included: true,
    width: 140,
    align: "right",
    emptyDisplay: "",
    calculated: { formula: `[${qtyCol.name}] * [${priceCol.name}]` },
    format: { ...priceCol.format },
  };
  const augmented = { ...dataset, columns: [...dataset.columns, totalCol] };

  const processed = processDataset(augmented, {
    filters: {
      logic: "and",
      conditions: [{ id: "f1", columnId: qtyCol.id, op: "gte", value: "10", value2: "" }],
    },
    sorts: [{ id: "s1", columnId: totalCol.id, direction: "desc" }],
    replacements: [{
      id: "r1",
      columnId: notesCol.id,
      find: "urgent",
      replace: "priority",
      caseSensitive: false,
      wholeCell: false,
      matchMode: "contains",
      enabled: true,
    }],
    groups: { ...defaultGroups(), columnIds: [dataset.columns[0]!.id] },
    totals: {
      ...defaultTotals(),
      showGrandTotal: true,
      showSubtotals: true,
      aggs: [
        { id: "a1", columnId: totalCol.id, op: "sum" },
        { id: "a2", columnId: qtyCol.id, op: "avg" },
      ],
    },
    search: "",
    includeStructural: false,
  });

  assert.ok(processed.rows.length > 40_000);
  assert.ok(processed.grand.length >= 2);
  assert.ok(processed.rows[0]!.cells[totalCol.id] !== null);

  const prep = defaultPreparation();
  const quality = analyzeQuality(augmented, prep, {
    detection: prep.missing.detection,
  });
  assert.equal(quality.scannedRows, 55_000);

  const csvBlob = buildCsv(processed, "raw");
  assert.ok(csvBlob.size > 1_000_000);

  const elapsedMs = performance.now() - t0;
  assert.ok(elapsedMs < 15_000, `Expected 55k pipeline to finish well under 15s, took ${Math.round(elapsedMs)}ms`);
});

test("resolveVisualData scatter and kpi_sparkline handle >100k rows without stack overflow", () => {
  const rowCount = 110_000;
  const cols: Column[] = [
    {
      id: "c_x",
      name: "Units",
      sourceName: "Units",
      type: "number",
      typeLocked: true,
      included: true,
      width: 120,
      align: "right",
      emptyDisplay: "",
      format: { ...defaultFormat(), decimals: 0 },
    },
    {
      id: "c_y",
      name: "Revenue",
      sourceName: "Revenue",
      type: "number",
      typeLocked: true,
      included: true,
      width: 120,
      align: "right",
      emptyDisplay: "",
      format: { ...defaultFormat(), decimals: 2, currency: "$" },
    },
  ];
  const rows: DataRow[] = new Array(rowCount);
  for (let i = 0; i < rowCount; i += 1) {
    rows[i] = { id: `r_${i}`, cells: { c_x: (i % 500) + 1, c_y: (i % 1000) * 1.5 }, structural: false };
  }

  const scatterCfg: ReportVisual = {
    id: "v_scatter",
    type: "scatter",
    title: "Revenue vs Units",
    enabled: true,
    span: "full",
    palette: "brand",
    categoryColumnId: null,
    valueColumnId: "c_y",
    seriesColumnId: "c_x",
    operation: "sum",
    showValues: true,
    showTrendline: true,
  };
  const scatter = resolveVisualData(scatterCfg, rows, cols);
  assert.equal(scatter.kind, "scatter");
  assert.equal(scatter.xMin, 1);
  assert.equal(scatter.xMax, 500);

  const kpiCfg: ReportVisual = {
    id: "v_kpi",
    type: "kpi_sparkline",
    title: "Total Revenue",
    enabled: true,
    span: "half",
    palette: "brand",
    categoryColumnId: null,
    valueColumnId: "c_y",
    seriesColumnId: null,
    operation: "sum",
    showValues: true,
  };
  const kpi = resolveVisualData(kpiCfg, rows, cols);
  assert.equal(kpi.kind, "kpi_sparkline");
  assert.ok(kpi.sparkline.length >= 3);

  assert.ok(emptyFilters);
});
