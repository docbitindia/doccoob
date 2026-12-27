import test from "node:test";
import assert from "node:assert/strict";
import { cellTypeError } from "./format.ts";

test("validates strict column types without changing source values", () => {
  assert.equal(cellTypeError("12.50", "number"), null);
  assert.match(cellTypeError("twelve", "number") ?? "", /valid number/);
  assert.equal(cellTypeError("28/11/2026", "date"), null);
  assert.match(cellTypeError("not a date", "date") ?? "", /valid date/);
  assert.equal(cellTypeError("Yes", "boolean"), null);
  assert.match(cellTypeError("maybe", "boolean") ?? "", /Yes\/No/);
});

test("surfaces spreadsheet error tokens even for mixed columns", () => {
  assert.match(cellTypeError("#DIV/0!", "mixed") ?? "", /Spreadsheet error/);
  assert.match(cellTypeError("#N/A", "text") ?? "", /Spreadsheet error/);
  assert.equal(cellTypeError("ordinary text", "mixed"), null);
});
