import assert from "node:assert/strict";
import test from "node:test";
import { formatPageNumber } from "./footer.ts";

test("PDF page counter shows current page over total pages", () => {
  assert.equal(formatPageNumber(3, 13), "3/13");
  assert.equal(formatPageNumber(1, 1), "1/1");
});

test("PDF page counter normalizes invalid and fractional values", () => {
  assert.equal(formatPageNumber(0, 0), "1/1");
  assert.equal(formatPageNumber(2.8, 13.9), "2/13");
  assert.equal(formatPageNumber(Number.NaN, Number.NaN), "1/1");
});
