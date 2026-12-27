import assert from "node:assert/strict";
import test from "node:test";

import { areAllRowsSelected, clearRows, deleteCellShiftUp, resolveBulkRowsPasteAnchor, rowsToTsv, selectAllRowIds, selectedRowsInSourceOrder } from "./row-actions.ts";
import type { Column, DataRow } from "./types.ts";

const columns = [
  { id: "name", sourceName: "Name", name: "Name", type: "text", typeLocked: true, included: true, align: "left", width: 120, emptyDisplay: "", format: {} },
  { id: "note", sourceName: "Note", name: "Note", type: "text", typeLocked: true, included: true, align: "left", width: 120, emptyDisplay: "", format: {} },
] as unknown as Column[];

const rows: DataRow[] = [
  { id: "r1", cells: { name: "A", note: "first" }, structural: false },
  { id: "r2", cells: { name: "B", note: "second\tline" }, structural: false },
  { id: "r3", cells: { name: "C", note: null }, structural: false, viewAnchorId: "r1" },
];

test("row selection follows dataset order and ignores stale or duplicate IDs", () => {
  assert.deepEqual(selectedRowsInSourceOrder(rows, ["r3", "missing", "r1", "r3"]).map((row) => row.id), ["r1", "r3"]);
});

test("select all includes every source row and detects the complete selection", () => {
  const selected = selectAllRowIds(rows);
  assert.deepEqual(selected, ["r1", "r2", "r3"]);
  assert.equal(areAllRowsSelected(rows, selected), true);
  assert.equal(areAllRowsSelected(rows, ["r1"]), false);
  assert.equal(areAllRowsSelected([], []), false);
});

test("clearing selected rows preserves row identity and removes inherited row values", () => {
  const result = clearRows(rows, columns, ["r2", "r3"]);
  assert.equal(result.clearedCount, 2);
  assert.equal(result.rows[0], rows[0]);
  assert.deepEqual(result.rows[1]?.cells, { name: null, note: null });
  assert.deepEqual(result.rows[2]?.cells, { name: null, note: null });
  assert.equal(result.rows[2]?.viewAnchorId, undefined);
  assert.equal(result.rows[1]?.id, "r2");
});

test("clearing already-empty rows is a no-op", () => {
  const empty: DataRow[] = [{ id: "empty", cells: { name: null, note: null }, structural: false }];
  const result = clearRows(empty, columns, ["empty"]);
  assert.equal(result.clearedCount, 0);
  assert.equal(result.rows[0], empty[0]);
});

test("deleting a cell shifts only its column and preserves row identities", () => {
  const result = deleteCellShiftUp(rows, "r1", "name");
  assert.deepEqual(result?.map((row) => row.cells.name), ["B", "C", null]);
  assert.deepEqual(result?.map((row) => row.cells.note), ["first", "second\tline", null]);
  assert.deepEqual(result?.map((row) => row.id), ["r1", "r2", "r3"]);
  assert.equal(rows[0]?.cells.name, "A");
  assert.equal(deleteCellShiftUp(rows, "missing", "name"), null);
});

test("clearing rows preserves calculated columns", () => {
  const result = clearRows(rows, [...columns, { ...columns[0]!, id: "calc", calculated: { formula: "1" } } as Column], ["r1"]);
  assert.equal(result.rows[0]?.cells.name, null);
  const withCalculated = [{ ...rows[0]!, cells: { ...rows[0]!.cells, calc: 42 } }];
  assert.equal(clearRows(withCalculated, [...columns, { ...columns[0]!, id: "calc", calculated: {} } as Column], ["r1"]).rows[0]?.cells.calc, 42);
});

test("row clipboard text safely quotes tabs, newlines, and quotes", () => {
  assert.equal(rowsToTsv(rows.slice(0, 2), columns), 'A\tfirst\r\nB\t"second\tline"');
  const quoted: DataRow[] = [{ id: "q", cells: { name: 'A "quoted" value', note: "line 1\nline 2" }, structural: false }];
  assert.equal(rowsToTsv(quoted, columns), '"A ""quoted"" value"\t"line 1\nline 2"');
});

test("row paste prefers a newly chosen cell or checked-row destination over copied source rows", () => {
  assert.equal(resolveBulkRowsPasteAnchor(rows, ["r1", "r2"], "r3", ["r1", "r2"]), "r3");
  assert.equal(resolveBulkRowsPasteAnchor(rows, ["r1", "r2", "r3"], null, ["r1", "r2"]), "r3");
  assert.equal(resolveBulkRowsPasteAnchor(rows, [], "missing", []), null);
});

test("cut-and-paste without a new target moves selected rows after their source position", () => {
  assert.equal(resolveBulkRowsPasteAnchor(rows, ["r1", "r2"], "r1", ["r1", "r2"], ["r1", "r2"]), "r3");
  assert.equal(resolveBulkRowsPasteAnchor(rows, ["r3"], "r3", ["r3"], ["r3"]), null);
});

import { removeRowsPrompt, selectionScope, selectVisibleRowIds } from "./row-actions.ts";

test("selection scope distinguishes visible results from the whole dataset", () => {
  const mk = (id: string) => ({ id, cells: {}, structural: false });
  const source = Array.from({ length: 5 }, (_, i) => mk(`r${i}`));
  const visible = source.slice(0, 2);
  assert.deepEqual(selectVisibleRowIds(visible), ["r0", "r1"]);
  const scope = selectionScope(source, visible, ["r0", "r3", "r4"]);
  assert.deepEqual(scope, { total: 5, visible: 2, selected: 3, selectedVisible: 1, selectedHidden: 2, filtered: true });
  const prompt = removeRowsPrompt(scope);
  assert.match(prompt, /Remove 3 records from the dataset of 5 records/);
  assert.match(prompt, /2 records are currently hidden by a filter or search/);
  assert.equal(removeRowsPrompt(selectionScope(source, source, ["r1"])), "Remove the selected row? This can be undone.");
});
