import assert from "node:assert/strict";
import test from "node:test";

import { pdfDownloadFilename } from "./filename.ts";

test("PDF download filename", async (t) => {
  await t.test("adds one PDF extension", () => {
    assert.equal(pdfDownloadFilename("Quarterly report"), "Quarterly report.pdf");
    assert.equal(pdfDownloadFilename("Quarterly report.PDF"), "Quarterly report.pdf");
  });

  await t.test("replaces path and control characters", () => {
    assert.equal(pdfDownloadFilename("../finance:Q4?.pdf"), "-finance-Q4-.pdf");
  });

  await t.test("uses a safe fallback for blank names", () => {
    assert.equal(pdfDownloadFilename("   "), "docbit-report.pdf");
    assert.equal(pdfDownloadFilename("..."), "docbit-report.pdf");
  });

  await t.test("limits the base name length", () => {
    assert.equal(pdfDownloadFilename("x".repeat(140)).length, 124);
  });

  await t.test("keeps exactly one extension and removes control and bidi characters", () => {
    assert.equal(pdfDownloadFilename("a.pdf.pdf"), "a.pdf");
    assert.equal(pdfDownloadFilename("a\u0000b\u202Ec.PDF"), "a-b-c.pdf");
    assert.equal(pdfDownloadFilename("dir\\sub/report"), "dir-sub-report.pdf");
  });

  await t.test("neutralises reserved device names", () => {
    assert.equal(pdfDownloadFilename("CON"), "CON-file.pdf");
  });
});
