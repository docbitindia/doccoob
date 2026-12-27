import test from "node:test";
import assert from "node:assert/strict";
import { shouldAddPlannedPdfPage, shouldPaintAutoTablePageBackground, splitPdfLinesIntoPageChunks, planPdfImageCaptionPlacement, parseDocumentTableText } from "./page-coordinator.ts";

test("planned page break advances when renderer is still on the last planned page", () => {
  assert.equal(shouldAddPlannedPdfPage(2, 2), true);
});

test("planned page break reuses a page already opened by AutoTable", () => {
  assert.equal(shouldAddPlannedPdfPage(3, 2), false);
});

test("planned page break advances again after the renderer-created page is consumed", () => {
  assert.equal(shouldAddPlannedPdfPage(3, 3), true);
});

test("invalid page counters are safely normalized", () => {
  assert.equal(shouldAddPlannedPdfPage(Number.NaN, 2), true);
  assert.equal(shouldAddPlannedPdfPage(4, Number.POSITIVE_INFINITY), false);
  assert.equal(shouldAddPlannedPdfPage(0, -2), true);
});

test("AutoTable continuation pages receive layout backgrounds once", () => {
  const painted = new Set<number>();
  assert.equal(shouldPaintAutoTablePageBackground(4, 3, painted), true);
  painted.add(4);
  assert.equal(shouldPaintAutoTablePageBackground(4, 3, painted), false);
  assert.equal(shouldPaintAutoTablePageBackground(5, 3, painted), true);
});

test("AutoTable does not repaint its starting page or invalid page numbers", () => {
  assert.equal(shouldPaintAutoTablePageBackground(3, 3, new Set()), false);
  assert.equal(shouldPaintAutoTablePageBackground(Number.NaN, 3, new Set()), false);
  assert.equal(shouldPaintAutoTablePageBackground(0, 1, new Set()), false);
});


test("AutoTable continuation decoration rejects infinite page counters", () => {
  const painted = new Set<number>();
  assert.equal(shouldPaintAutoTablePageBackground(Number.POSITIVE_INFINITY, 3, painted), false);
  assert.equal(shouldPaintAutoTablePageBackground(Number.NEGATIVE_INFINITY, 3, painted), false);
  assert.equal(shouldPaintAutoTablePageBackground(4, Number.POSITIVE_INFINITY, painted), false);
  assert.equal(shouldPaintAutoTablePageBackground(4, Number.NEGATIVE_INFINITY, painted), false);
});

test("AutoTable continuation decoration normalizes fractional physical page numbers", () => {
  const painted = new Set<number>();
  assert.equal(shouldPaintAutoTablePageBackground(4.9, 3.8, painted), true);
  painted.add(4);
  assert.equal(shouldPaintAutoTablePageBackground(4.1, 3, painted), false);
});

test("multiple AutoTable overflow pages do not trigger duplicate planned breaks", () => {
  let physicalPage = 2;
  let lastPlannedPage = physicalPage;
  // A table that begins on page 2 and internally advances to page 5.
  physicalPage = 5;
  assert.equal(shouldAddPlannedPdfPage(physicalPage, lastPlannedPage), false);
  lastPlannedPage = physicalPage;
  // The next editor-planned page starts on page 5; only the following
  // planned transition should create a new physical page.
  assert.equal(shouldAddPlannedPdfPage(physicalPage, lastPlannedPage), true);
});


test("oversized text is split into ordered page-sized line chunks", () => {
  const lines = Array.from({ length: 11 }, (_, index) => `line-${index + 1}`);
  const chunks = splitPdfLinesIntoPageChunks(lines, 4);
  assert.deepEqual(chunks.map((chunk) => chunk.length), [4, 4, 3]);
  assert.deepEqual(chunks.flat(), lines);
});

test("text chunking handles empty input and invalid page capacity safely", () => {
  assert.deepEqual(splitPdfLinesIntoPageChunks([], 4), []);
  assert.deepEqual(splitPdfLinesIntoPageChunks(["one", "two"], Number.NaN), [["one"], ["two"]]);
  assert.deepEqual(splitPdfLinesIntoPageChunks(["one", "two", "three"], 0), [["one"], ["two"], ["three"]]);
});


test("image and caption move together when they fit on a fresh page", () => {
  assert.deepEqual(planPdfImageCaptionPlacement(100, 4, 80, 240, true), {
    moveToNextPage: true,
    imageHeight: 100,
  });
});

test("image stays on the current page when the complete caption group fits", () => {
  assert.deepEqual(planPdfImageCaptionPlacement(80, 3, 110, 240, true), {
    moveToNextPage: false,
    imageHeight: 80,
  });
});

test("oversized image is scaled to reserve space for its caption", () => {
  const placement = planPdfImageCaptionPlacement(300, 20, 240, 240, false);
  assert.equal(placement.moveToNextPage, false);
  assert.ok(placement.imageHeight < 300);
  assert.ok(placement.imageHeight + 4 + 20 * 4.5 + 8 > 240);
  assert.ok(placement.imageHeight + 4 + Math.min(20 * 4.5, 240 * 0.35) + 8 <= 240.0001);
});

test("image caption placement handles invalid dimensions safely", () => {
  assert.deepEqual(planPdfImageCaptionPlacement(Number.NaN, Number.NaN, Number.NaN, Number.NaN, true), {
    moveToNextPage: true,
    imageHeight: 0,
  });
});


test("ordinary document tables parse into rectangular rows with a stable header", () => {
  assert.deepEqual(parseDocumentTableText("Name | Amount\nApples | 12\nPears"), [
    ["Name", "Amount"], ["Apples", "12"], ["Pears", ""],
  ]);
});

test("ordinary document table parser handles CRLF, blank input and trailing lines", () => {
  assert.deepEqual(parseDocumentTableText("A|B\r\n1|2\r\n\r\n"), [["A", "B"], ["1", "2"]]);
  assert.deepEqual(parseDocumentTableText("  \nA|B\n1|2\n"), [["A", "B"], ["1", "2"]]);
  assert.deepEqual(parseDocumentTableText("  \n"), []);
});
