import assert from "node:assert/strict";
import test from "node:test";
import { buildDatasetFromMatrix } from "./table.ts";
import { collapseView, processDataset } from "./process.ts";
import { groupIdentity } from "./group-keys.ts";
import { formatCell, parseDate } from "./format.ts";
import { buildReportModel } from "./report-model.ts";
import { defaultReport } from "./types.ts";
import { resolveReportSummaryCards } from "./report-summary.ts";
import { defaultTotals, emptyFilters } from "./types.ts";
import type { Dataset, ViewItem } from "./types.ts";

const base = { filters: emptyFilters(), sorts: [], replacements: [], search: "", includeStructural: false };
const meta = { fileName: "t.csv", format: "csv" as const, size: 10, headerIndex: 0 };
const col = (d: Dataset, name: string) => d.columns.find((c) => c.name === name)!;
const kinds = (view: ViewItem[]) => view.map((i) => i.kind);

test("date groups and PDF rows support day or timestamp without losing seconds", () => {
  const d = buildDatasetFromMatrix([["Date", "Value"], ["01-12-2026  12:03:32", 1], ["01-12-2026 12:04:01", 2], ["02-12-2026 00:00:00", 3]], meta);
  const date = col(d, "Date");
  assert.equal(date.type, "date");
  assert.equal(parseDate("01-12-2026  12:03:32"), "2026-12-01T12:03:32");
  assert.equal(parseDate("01-12-2026 24:03:32"), null);
  const run = (mode: "day" | "timestamp") => processDataset(d, { ...base, groups: { columnIds: [date.id], dateModes: { [date.id]: mode } } });
  const day = run("day");
  assert.deepEqual(day.view.flatMap((item) => item.kind === "group" ? [[item.label, item.count]] : []), [["Date: 01/12/2026", 2], ["Date: 02/12/2026", 1]]);
  const timestamp = run("timestamp");
  assert.equal(timestamp.view.filter((item) => item.kind === "group").length, 3);
  assert.equal(formatCell(d.rows[0]!.cells[date.id]!, date), "01/12/2026");
  date.format = { ...date.format, datePattern: "datetime" };
  assert.equal(formatCell(d.rows[0]!.cells[date.id]!, date), "01/12/2026 12:03:32");
  const model = buildReportModel(run("timestamp"), defaultReport("dates.csv"), "custom", { fileName: "dates.csv", importedAt: "", generatedAt: "" });
  assert.equal(model.rows[0]?.cells[date.id], "01/12/2026 12:03:32");
  assert.equal(d.rows[0]?.cells[date.id], "2026-12-01T12:03:32");
});

test("blank cells and the literal text (Blank) are different groups", () => {
  const d = buildDatasetFromMatrix([["Tag", "V"], [null, 1], ["(Blank)", 2], [null, 3]], meta);
  const r = processDataset(d, { ...base, groups: { columnIds: [col(d, "Tag").id] }, totals: defaultTotals() });
  const groups = r.view.filter((i) => i.kind === "group");
  assert.equal(groups.length, 2);
  assert.equal(new Set(groups.map((g) => g.key)).size, 2);
  assert.deepEqual(groups.map((g) => g.kind === "group" && g.count).sort(), [1, 2]);
});

test("numbers that format identically stay separate groups; 1 and '1' differ", () => {
  assert.notEqual(groupIdentity(1), groupIdentity("1"));
  const d = buildDatasetFromMatrix([["N"], [1.001], [1.002], [1.001]], meta);
  const n = col(d, "N");
  n.format = { ...n.format, decimals: 2 };
  const r = processDataset(d, { ...base, groups: { columnIds: [n.id] }, totals: defaultTotals() });
  const groups = r.view.filter((i) => i.kind === "group");
  assert.equal(groups.length, 2);
});

test("explicit descending direction on a group column is respected", () => {
  const d = buildDatasetFromMatrix([["R", "V"], ["A", 1], ["B", 2], ["C", 3]], meta);
  const R = col(d, "R");
  const order = (dir?: "asc" | "desc") => processDataset(d, {
    ...base, groups: { columnIds: [R.id] }, totals: defaultTotals(),
    sorts: dir ? [{ id: "s", columnId: R.id, direction: dir }] : [],
  }).view.filter((i) => i.kind === "group").map((g) => (g.kind === "group" ? g.label : ""));
  assert.deepEqual(order(), ["R: A", "R: B", "R: C"]);
  assert.deepEqual(order("desc"), ["R: C", "R: B", "R: A"]);
});

test("grouping preserves source order and respects explicit sort priority", () => {
  const d = buildDatasetFromMatrix([["R", "V"], ["B", 1], ["A", 3], ["B", 2]], meta);
  const region = col(d, "R").id;
  const value = col(d, "V").id;
  const config = { ...base, groups: { columnIds: [region] } };
  const labels = (result: ReturnType<typeof processDataset>) => result.view.flatMap((item) => item.kind === "group" ? [item.label] : []);
  assert.deepEqual(labels(processDataset(d, config)), ["R: B", "R: A"]);
  const sorted = processDataset(d, { ...config, sorts: [{ id: "s", columnId: value, direction: "desc" }] });
  assert.deepEqual(labels(sorted), ["R: A", "R: B"]);
  assert.deepEqual(sorted.rows.map((row) => row.cells[value]), [3, 2, 1]);
});

test("supports more than two grouping levels", () => {
  const d = buildDatasetFromMatrix([["D", "T", "C", "B"], ["x", "p", "k", "b1"], ["x", "p", "k", "b2"], ["x", "q", "k", "b3"], ["y", "p", "k", "b4"]], meta);
  const ids = ["D", "T", "C"].map((n) => col(d, n).id);
  const r = processDataset(d, { ...base, groups: { columnIds: ids }, totals: defaultTotals() });
  const depths = r.view.filter((i) => i.kind === "group").map((g) => (g.kind === "group" ? g.depth : -1));
  assert.deepEqual(depths, [0, 1, 2, 1, 2, 0, 1, 2]);
  assert.equal(r.view.filter((i) => i.kind === "row").length, 4);
});

test("separators sit between sibling groups, never after the last one, never counted as rows", () => {
  const d = buildDatasetFromMatrix([["R", "V"], ["A", 1], ["B", 2], ["C", 3]], meta);
  const totals = { ...defaultTotals(), showSubtotals: true, showGrandTotal: true, aggs: [{ id: "s", columnId: col(d, "V").id, op: "sum" as const }] };
  const r = processDataset(d, { ...base, groups: { columnIds: [col(d, "R").id] }, totals });
  assert.deepEqual(kinds(r.view), ["group", "row", "total", "separator", "group", "row", "total", "separator", "group", "row", "total", "total"]);
  const rows = r.view.filter((i) => i.kind === "row");
  assert.deepEqual(rows.map((i) => (i.kind === "row" ? i.n : 0)), [1, 2, 3]);
  assert.equal(r.rows.length, 3);
});

test("nested separators apply at every level without a trailing gap before the parent's subtotal", () => {
  const d = buildDatasetFromMatrix([["D", "T", "V"], ["x", "p", 1], ["x", "q", 2], ["y", "p", 3]], meta);
  const totals = { ...defaultTotals(), showSubtotals: true, aggs: [{ id: "s", columnId: col(d, "V").id, op: "sum" as const }] };
  const r = processDataset(d, { ...base, groups: { columnIds: [col(d, "D").id, col(d, "T").id] }, totals });
  assert.deepEqual(kinds(r.view), [
    "group", "group", "row", "total", "separator", "group", "row", "total", "total", "separator",
    "group", "group", "row", "total", "total",
  ]);
});

test("collapsing hides children but keeps headings, subtotals and spacing; data is untouched", () => {
  const d = buildDatasetFromMatrix([["D", "T", "V"], ["x", "p", 1], ["x", "q", 2], ["y", "p", 3]], meta);
  const totals = { ...defaultTotals(), showSubtotals: true, showGrandTotal: true, aggs: [{ id: "s", columnId: col(d, "V").id, op: "sum" as const }] };
  const r = processDataset(d, { ...base, groups: { columnIds: [col(d, "D").id, col(d, "T").id] }, totals });
  const firstTop = r.view.find((i) => i.kind === "group" && i.depth === 0)!;
  const collapsed = collapseView(r.view, [firstTop.key]);
  assert.equal(collapsed.filter((i) => i.kind === "row").length, 1);
  assert.equal(collapsed.filter((i) => i.kind === "group").length, 3);
  assert.ok(collapsed.some((i) => i.kind === "total" && i.variant === "grand"));
  assert.equal(r.rows.length, 3);
  const all = collapseView(r.view, r.groupKeys);
  assert.equal(all.filter((i) => i.kind === "row").length, 0);
  assert.equal(all.filter((i) => i.kind === "group").length, 2);
  assert.equal(collapseView(r.view, []).length, r.view.length);
});

test("top-group summary supports numeric group-by columns and keeps blank apart from literal text", () => {
  const d = buildDatasetFromMatrix([["Year", "Sales"], [2023, 10], [2024, 30], [2024, 5], [2023, 1]], meta);
  const cards = resolveReportSummaryCards([{ id: "c", label: "Top year", value: "", mode: "automatic", operation: "top_group", columnId: col(d, "Sales").id, groupByColumnId: col(d, "Year").id, direction: "desc" }], d.rows, d.columns);
  assert.match(cards[0]!.value, /^2,?024 · 35$/);
});
