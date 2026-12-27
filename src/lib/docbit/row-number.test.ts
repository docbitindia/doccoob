import assert from "node:assert/strict";
import test from "node:test";
import { formatRowNumber, pdfRowNumberColumnWidth } from "./row-number.ts";

test("row numbers remain on one line at every supported size", () => {
  assert.equal(formatRowNumber(1), "1");
  assert.equal(formatRowNumber(29999), "29999");
  assert.equal(formatRowNumber(299999), "299999");
  assert.equal(formatRowNumber(2999999998), "2999999998");
});

test("the PDF row-number column starts compact and grows with the largest row number", () => {
  const padding = 4.8;
  // One digit stays at the compact floor.
  const oneDigit = pdfRowNumberColumnWidth(1, 9, padding);
  assert.equal(oneDigit, 20);
  assert.equal(pdfRowNumberColumnWidth(9, 9, padding), oneDigit);
  // Width follows digit count: small to large with the dataset size.
  const threeDigits = pdfRowNumberColumnWidth(999, 9, padding);
  const fourDigits = pdfRowNumberColumnWidth(1000, 9, padding);
  const fiveDigits = pdfRowNumberColumnWidth(99999, 9, padding);
  assert.ok(threeDigits > oneDigit, "3-digit datasets need a wider index column than 1-digit ones");
  assert.ok(fourDigits > threeDigits, "width grows with each extra digit");
  assert.ok(fiveDigits > fourDigits);
  // The growth is bounded so wide datasets keep their page space.
  assert.equal(pdfRowNumberColumnWidth(999999999, 9, padding), 48);
});

test("the PDF row-number column width scales with the table font size", () => {
  const small = pdfRowNumberColumnWidth(100, 6, 3.1);
  const large = pdfRowNumberColumnWidth(100, 16, 4.8);
  assert.ok(large > small, "larger table fonts need wider numeral columns");
});

test("invalid inputs fall back to the compact floor", () => {
  assert.equal(pdfRowNumberColumnWidth(0, 9, 4.8), 20);
  assert.equal(pdfRowNumberColumnWidth(Number.NaN, 9, 4.8), 20);
  assert.equal(pdfRowNumberColumnWidth(-5, Number.NaN, 4.8), 20);
});
