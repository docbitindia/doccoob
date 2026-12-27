import assert from "node:assert/strict";
import test from "node:test";
import { resolveReportSummaryCards } from "./report-summary.ts";
import type { Column, DataRow, ReportSummaryCard } from "./types.ts";

const format = { decimals: 0, thousands: true, decimal: "dot" as const, currency: "$", percent: "none" as const, negative: "minus" as const, datePattern: "iso" as const, dateCustom: "", textCase: "none" as const, textTrim: true, boolStyle: "text" as const, boolTrue: "Yes", boolFalse: "No", urlStyle: "full" as const };
const columns: Column[] = [
  { id: "rep", sourceName: "Rep", name: "Salesman", type: "text", typeLocked: false, included: true, align: "left", width: 120, emptyDisplay: "—", format },
  { id: "sales", sourceName: "Sales", name: "Sales", type: "number", typeLocked: false, included: true, align: "right", width: 100, emptyDisplay: "—", format },
];
const rows: DataRow[] = [
  { id: "1", structural: false, cells: { rep: "Amina", sales: 100 } },
  { id: "2", structural: false, cells: { rep: "Amina", sales: "50" } },
  { id: "3", structural: false, cells: { rep: "Bilal", sales: null } },
];

test("automatic summary cards aggregate prepared values and exclude invalid numbers", () => {
  const cards: ReportSummaryCard[] = [
    { id: "total", label: "Revenue", value: "", mode: "automatic", operation: "sum", columnId: "sales" },
    { id: "count", label: "Records", value: "", mode: "automatic", operation: "row_count" },
    { id: "top", label: "Top seller", value: "", mode: "automatic", operation: "top_group", groupByColumnId: "rep", columnId: "sales" },
  ];
  const resolved = resolveReportSummaryCards(cards, rows, columns);
  assert.equal(resolved[0]?.value, "$150");
  assert.equal(resolved[1]?.value, "3");
  assert.equal(resolved[2]?.value, "Amina · $150");
});

test("custom summary cards remain unchanged and output is capped at six", () => {
  const cards = Array.from({ length: 8 }, (_, index) => ({ id: String(index), label: `Label ${index}`, value: `Value ${index}`, mode: "custom" as const }));
  const resolved = resolveReportSummaryCards(cards, rows, columns);
  assert.equal(resolved.length, 6);
  assert.equal(resolved[0]?.value, "Value 0");
});

test("one shared bar mixes custom details and automatic insights in any order", () => {
  const cards: ReportSummaryCard[] = [
    { id: "period", label: "Reporting period", value: "Jan – Jun 2026", mode: "custom" },
    { id: "total", label: "Revenue", value: "", mode: "automatic", operation: "sum", columnId: "sales" },
    { id: "prepared", label: "Prepared by", value: "Inayat", mode: "custom" },
    { id: "count", label: "Records", value: "", mode: "automatic", operation: "row_count" },
  ];
  const resolved = resolveReportSummaryCards(cards, rows, columns);
  assert.deepEqual(resolved.map((card) => card.value), ["Jan – Jun 2026", "$150", "Inayat", "3"]);
  assert.equal(resolved.every((card) => card.mode === cards.find((source) => source.id === card.id)?.mode), true, "each card keeps its own mode");
});
