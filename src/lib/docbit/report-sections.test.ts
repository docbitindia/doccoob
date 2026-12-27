import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FREE_SECTIONS, TOGGLEABLE_SECTIONS, isSectionOn, moveContentBlock, normalizeContentOrder, sectionPatch } from "./report-sections.ts";
import { defaultReport } from "./types.ts";

describe("PDF section switches", () => {
  it("every toggleable section can be switched off and back on from config alone", () => {
    for (const id of TOGGLEABLE_SECTIONS) {
      const off = { ...defaultReport(), ...sectionPatch(id, false) };
      assert.equal(isSectionOn(off, id), false, `${id} should be off`);
      const on = { ...off, ...sectionPatch(id, true) };
      assert.equal(isSectionOn(on, id), true, `${id} should be back on without any other state`);
    }
  });

  it("highlights controls both findings and the executive summary", () => {
    const off = { ...defaultReport(), ...sectionPatch("highlights", false) };
    assert.equal(off.includeFindings, false);
    assert.equal(off.includeExecutiveSummary, false);
    // Turning only the summary back on (e.g. from older state) still counts as on.
    assert.equal(isSectionOn({ ...off, includeExecutiveSummary: true }, "highlights"), true);
  });

  it("always-on sections cannot be switched off and Free output only has Dataset and Page", () => {
    for (const id of ["details", "dataset", "page"] as const) {
      assert.equal(isSectionOn(defaultReport(), id), true);
      assert.deepEqual(sectionPatch(id, false), {});
    }
    assert.deepEqual(FREE_SECTIONS, ["dataset", "page"]);
  });

  it("defaults to a header and compact KPI-free dataset report", () => {
    const report = defaultReport();
    assert.equal(isSectionOn(report, "header"), true);
    assert.equal(isSectionOn(report, "kpis"), false);
    assert.equal(isSectionOn(report, "highlights"), false);
  });
});


describe("PDF content ordering", () => {
  it("uses the independently editable default order when no order is saved", () => {
    assert.deepEqual(normalizeContentOrder(undefined), ["summary", "kpis", "findings", "dataset"]);
  });
  it("expands the legacy combined overview block without losing its position", () => {
    assert.deepEqual(normalizeContentOrder(["overview", "dataset"]), ["summary", "kpis", "findings", "dataset"]);
  });
  it("normalizes duplicates, unknown values and missing blocks", () => {
    assert.deepEqual(normalizeContentOrder(["dataset", "unknown"]), ["dataset", "summary", "kpis", "findings"]);
  });
  it("drops removed blocks such as the retired chart block from saved orders", () => {
    assert.deepEqual(normalizeContentOrder(["dataset", "chart", "chart", "unknown"]), ["dataset", "summary", "kpis", "findings"]);
    assert.deepEqual(normalizeContentOrder(["chart", "overview", "dataset"]), ["summary", "kpis", "findings", "dataset"]);
  });
  it("moves individual blocks in both directions without losing or duplicating blocks", () => {
    const moved = moveContentBlock(["summary", "kpis", "findings", "dataset"], "dataset", -1);
    assert.deepEqual(moved, ["summary", "kpis", "dataset", "findings"]);
    assert.deepEqual(moveContentBlock(moved, "summary", 1), ["kpis", "summary", "dataset", "findings"]);
    assert.deepEqual(moveContentBlock(moved, "summary", -1), moved);
  });
});
