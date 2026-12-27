import assert from "node:assert/strict";
import test from "node:test";
import { createBlankDataset } from "./blank-dataset.ts";

test("blank dataset starts with three editable columns and two empty rows", () => {
  const dataset = createBlankDataset();
  assert.equal(dataset.meta.fileName, "Untitled dataset");
  assert.equal(dataset.meta.size, 0);
  assert.equal(dataset.rows.length, 2);
  for (const row of dataset.rows) assert.deepEqual(Object.values(row.cells), [null, null, null]);
  assert.deepEqual(dataset.columns.map((column) => column.name), ["Column A", "Column B", "Column C"]);
  assert.equal(new Set(dataset.columns.map((column) => column.id)).size, 3);
  assert.match(dataset.meta.notes.join(" "), /three columns and two empty rows/);
});
