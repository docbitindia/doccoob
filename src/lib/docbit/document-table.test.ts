import test from "node:test";
import assert from "node:assert/strict";
import { parseDocumentTableText, serializeDocumentTableRows, normalizeDocumentTableColumnWidths, getDocumentTableColumnPercentages, getDocumentTablePdfColumnWidths } from "./document-table.ts";

test("document table parser preserves escaped pipe delimiters and backslashes", () => {
  assert.deepEqual(parseDocumentTableText("Product | Notes\nTea\\|coffee | C:\\\\data"), [
    ["Product", "Notes"], ["Tea|coffee", "C:\\data"],
  ]);
});

test("document table serialization round-trips literal delimiters", () => {
  const rows = [["Name", "Details"], ["A|B", "folder\\name"], ["C", "plain"]];
  assert.deepEqual(parseDocumentTableText(serializeDocumentTableRows(rows)), rows);
});

test("document table parser keeps ragged rows rectangular and preserves empty cells", () => {
  assert.deepEqual(parseDocumentTableText("A|B|C\n1||3\n2"), [
    ["A", "B", "C"], ["1", "", "3"], ["2", "", ""],
  ]);
});

test("document table parser handles line endings and blank input", () => {
  assert.deepEqual(parseDocumentTableText("\r\nA|B\r\n1|2\r\n"), [["A", "B"], ["1", "2"]]);
  assert.deepEqual(parseDocumentTableText("  \n  "), []);
});


test("table column width weights are bounded and default missing columns evenly", () => {
  assert.deepEqual(normalizeDocumentTableColumnWidths([2, -5, Number.NaN], 4), [2, 0.25, 1, 1]);
});

test("table column percentages preserve relative proportions and sum to 100", () => {
  const widths = getDocumentTableColumnPercentages([3, 1], 2);
  assert.equal(widths[0], 75);
  assert.equal(widths[1], 25);
  assert.equal(widths.reduce((sum, value) => sum + value, 0), 100);
});


test("wide PDF table widths retain a readable minimum and preserve the legacy equal-width baseline", () => {
  assert.deepEqual(getDocumentTablePdfColumnWidths([1, 0.25, 4], 3), [26, 20, 50]);
});

test("wide PDF table width helper bounds malformed weights and minimum width", () => {
  assert.deepEqual(getDocumentTablePdfColumnWidths([-10, 99], 2, 100), [40, 50]);
});


test("wide PDF tables cap a single column at the printable width", () => {
  assert.deepEqual(getDocumentTablePdfColumnWidths([4, 2, 1], 3, 20, 34), [34, 34, 26]);
});

test("wide PDF table maximum width is bounded and never falls below its minimum", () => {
  assert.deepEqual(getDocumentTablePdfColumnWidths([4, 1], 2, 30, 10), [30, 30]);
  assert.deepEqual(getDocumentTablePdfColumnWidths([4], 1, 20, 999), [50]);
});
