import assert from "node:assert/strict";
import test from "node:test";
import { buildDatasetFromMatrix } from "./table.ts";
import { moveDatasetCell, relativeRowInsertionIndex } from "./dataset-editing.ts";

function fixture() {
  return buildDatasetFromMatrix(
    [["Amount", "Note"], ["10", "A"], ["20", "B"], ["30", "C"]],
    { fileName: "fixture.csv", format: "csv", size: 0, headerIndex: 0 },
  );
}

test("new numeric columns default to left alignment", () => {
  const dataset = fixture();
  const amount = dataset.columns.find((column) => column.name === "Amount");
  assert.equal(amount?.type, "number");
  assert.equal(amount?.align, "left");
});

test("shift move inserts a row and preserves displaced values in the destination column", () => {
  const dataset = fixture();
  const amount = dataset.columns[0]!.id;
  const source = dataset.rows[2]!;
  const target = dataset.rows[0]!;
  const result = moveDatasetCell(dataset, { rowId: source.id, columnId: amount }, { rowId: target.id, columnId: amount }, "shift", "dmy", () => "inserted");
  assert.ok(result.dataset);
  assert.deepEqual(result.dataset.rows.map((row) => row.cells[amount]), [30, 10, 20, null]);
  assert.equal(result.dataset.rows.length, 4);
  assert.deepEqual(dataset.rows.map((row) => row.cells[amount]), [10, 20, 30]);
});

test("replace move overwrites only the destination and clears the source", () => {
  const dataset = fixture();
  const amount = dataset.columns[0]!.id;
  const source = dataset.rows[2]!;
  const target = dataset.rows[0]!;
  const result = moveDatasetCell(dataset, { rowId: source.id, columnId: amount }, { rowId: target.id, columnId: amount }, "replace", "dmy", () => "unused");
  assert.ok(result.dataset);
  assert.deepEqual(result.dataset.rows.map((row) => row.cells[amount]), [30, 20, null]);
  assert.equal(result.dataset.rows.length, 3);
});

test("move rejects incompatible destination values without changing the source", () => {
  const dataset = fixture();
  const amount = dataset.columns[0]!;
  const note = dataset.columns[1]!;
  const source = dataset.rows[0]!;
  const target = dataset.rows[1]!;
  const result = moveDatasetCell(dataset, { rowId: source.id, columnId: note.id }, { rowId: target.id, columnId: amount.id }, "replace", "dmy", () => "unused");
  assert.match(result.error ?? "", /incompatible/i);
  assert.equal(dataset.rows[0]!.cells[note.id], "A");
});

test("copy paste shift inserts a row and preserves destination-column values", async () => {
  const { pasteDatasetCellValue } = await import("./dataset-editing.ts");
  const dataset = fixture();
  const amount = dataset.columns[0]!.id;
  const target = dataset.rows[1]!;
  const result = pasteDatasetCellValue(dataset, 99, { rowId: target.id, columnId: amount }, "shift", "dmy", () => "pasted-row");
  assert.ok(result.dataset);
  assert.deepEqual(result.dataset.rows.map((row) => row.cells[amount]), [10, 99, 20, 30]);
  assert.deepEqual(dataset.rows.map((row) => row.cells[amount]), [10, 20, 30]);
});

test("copy paste replace overwrites only the destination cell", async () => {
  const { pasteDatasetCellValue } = await import("./dataset-editing.ts");
  const dataset = fixture();
  const amount = dataset.columns[0]!.id;
  const target = dataset.rows[1]!;
  const result = pasteDatasetCellValue(dataset, 99, { rowId: target.id, columnId: amount }, "replace", "dmy", () => "unused");
  assert.ok(result.dataset);
  assert.deepEqual(result.dataset.rows.map((row) => row.cells[amount]), [10, 99, 30]);
  assert.deepEqual(dataset.rows.map((row) => row.cells[amount]), [10, 20, 30]);
});

test("row insertion resolves above and below a stable selected row ID", () => {
  const rows = [{ id: "r1" }, { id: "r2" }, { id: "r3" }];
  assert.equal(relativeRowInsertionIndex(rows, "r2", "above"), 1);
  assert.equal(relativeRowInsertionIndex(rows, "r2", "below"), 2);
  assert.equal(relativeRowInsertionIndex(rows, "missing", "above"), null);
});
