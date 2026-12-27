import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createPdfLayout, proportionalColumnWidths, balanceItemsIntoColumns, measuredContainerHeight, canRenderColumnsOnSinglePage, estimatePdfTableWidth, resolvePdfOrientation, resolvePdfPageWidth, planColumnBands, resolvePdfMargin, assessPdfPageWidth, WIDE_PAGE_WARNING_PT } from "./layout.ts";
import { defaultReport, REPORT_PRESETS } from "../types.ts";

function luminance(hex: string): number {
  const rgb = hex.slice(1).match(/.{2}/g)!.map((part) => parseInt(part, 16) / 255).map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
}

function contrastRatio(foreground: string, background: string): number {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0]! + 0.05) / (values[1]! + 0.05);
}

describe("PDF layout", () => {
  it("keeps the content area inside the page margins", () => {
    const report = defaultReport("quarterly.csv");
    const layout = createPdfLayout(595.28, 841.89, report, 112);
    assert.equal(layout.contentWidth, layout.pageWidth - layout.marginX * 2);
    assert.ok(layout.top > 0);
    assert.ok(layout.bottom > 0);
  });

  it("applies narrow, standard and wide margins to the PDF content area", () => {
    const base = defaultReport("quarterly.csv");
    const narrow = createPdfLayout(595.28, 841.89, { ...base, pageMargin: "narrow" }, 112);
    const standard = createPdfLayout(595.28, 841.89, { ...base, pageMargin: "standard" }, 112);
    const wide = createPdfLayout(595.28, 841.89, { ...base, pageMargin: "wide" }, 112);
    assert.ok(narrow.marginX < standard.marginX);
    assert.ok(standard.marginX < wide.marginX);
    assert.ok(narrow.contentWidth > standard.contentWidth);
    assert.ok(standard.contentWidth > wide.contentWidth);
  });

  it("keeps legacy reports on standard margins when the setting is absent", () => {
    const report = defaultReport("quarterly.csv");
    const current = createPdfLayout(595.28, 841.89, report, 112);
    const legacy = createPdfLayout(595.28, 841.89, { ...report, pageMargin: undefined }, 112);
    assert.equal(legacy.marginX, current.marginX);
    assert.equal(legacy.contentWidth, current.contentWidth);
  });

  it("scales column widths proportionally to the available page width", () => {
    const widths = proportionalColumnWidths([1, 2, 3], 600);
    assert.equal(widths.length, 3);
    assert.ok(Math.abs(widths.reduce((sum, width) => sum + width, 0) - 600) < 0.0001);
    assert.ok(widths[1]! > widths[0]!);
    assert.ok(widths[2]! > widths[1]!);
  });

  it("handles invalid and empty width weights safely", () => {
    assert.deepEqual(proportionalColumnWidths([], 500), []);
    const widths = proportionalColumnWidths([0, -2, Number.NaN], 300);
    assert.equal(widths.length, 3);
    assert.ok(widths.every((width) => Number.isFinite(width) && width > 0));
  });


  it("keeps compact tables portrait and switches wide tables to landscape in auto mode", () => {
    const compact = [{ name: "Name", values: ["A", "B"] }, { name: "Amount", values: ["120.00", "450.00"] }];
    const wide = Array.from({ length: 12 }, (_, index) => ({ name: `Financial metric ${index + 1}`, values: ["123456.78"] }));
    assert.equal(resolvePdfOrientation("auto", compact), "portrait");
    assert.equal(resolvePdfOrientation("auto", wide), "landscape");
    assert.equal(resolvePdfOrientation("portrait", wide), "portrait", "manual orientation must be respected");
    assert.ok(estimatePdfTableWidth(wide) > estimatePdfTableWidth(compact));
  });

  it("expands a landscape page to fit all columns without creating horizontal bands", () => {
    const wide = Array.from({ length: 18 }, (_, index) => ({ name: `Long business field ${index + 1}`, values: ["Representative value"] }));
    const width = resolvePdfPageWidth(wide, "a4", "landscape", 9, 38);
    assert.ok(width > 841.89);
    assert.ok(width <= 10000);
    assert.equal(resolvePdfPageWidth(wide, "a4", "portrait", 9, 38), 595.28);
  });

  it("splits very wide tables into readable column bands and repeats the identifier column", () => {
    const columns = Array.from({ length: 30 }, (_, index) => `Column ${index + 1}`);
    const bands = planColumnBands(columns, 760, 60);
    assert.ok(bands.length > 1);
    assert.ok(bands.every((band) => band[0] === columns[0]));
    assert.equal(bands.flatMap((band) => band.slice(1)).length, columns.length - 1);
    assert.deepEqual(planColumnBands(columns.slice(0, 5), 760, 60), [columns.slice(0, 5)]);
  });

  it("provides all V6 report themes", () => {
    const expected = ["ink", "slate", "forest", "executive", "editorial", "minimal", "academic", "elegant"];
    assert.deepEqual(Object.keys(REPORT_PRESETS).sort(), expected.sort());
    for (const preset of Object.values(REPORT_PRESETS)) {
      assert.match(preset.headerBg, /^#[0-9A-F]{6}$/i);
      assert.match(preset.headerFg, /^#[0-9A-F]{6}$/i);
      assert.ok(contrastRatio(preset.headerFg, preset.headerBg) >= 4.5, "table header text should meet WCAG AA contrast for normal text");
    }
  });

  it("uses a lean data-report composition by default", () => {
    const report = defaultReport("quarterly.csv");
    assert.equal(report.orientation, "auto");
    assert.equal(report.includeHeader, true);
    assert.equal(report.headerPages, "first");
    assert.equal(report.includeExecutiveSummary, false);
    assert.equal(report.includeKpis, false);
    assert.equal(report.includeFindings, false);
    assert.equal(report.organizationName, "DocBit");
    assert.equal(report.brandingDescription, "Generate PDFs from Excel, CSV & JSON");
    assert.equal(report.showReportingPeriod, true);
    assert.equal(report.showRecordCount, true);
    assert.equal(report.showReference, true);
    assert.equal(report.footerText, "");
  });
});


describe("measured document layouts", () => {
  it("balances uneven blocks by estimated height while retaining each column's item order", () => {
    const items = [{ id: "a", h: 60 }, { id: "b", h: 10 }, { id: "c", h: 10 }, { id: "d", h: 10 }];
    const columns = balanceItemsIntoColumns(items, 2, (item) => item.h, 4);
    assert.deepEqual(columns.map((column) => column.items.map((item) => item.id)), [["a"], ["b", "c", "d"]]);
    assert.equal(Math.max(...columns.map((column) => column.estimatedHeight)), 60);
  });

  it("clamps invalid column counts and handles empty content", () => {
    assert.equal(balanceItemsIntoColumns([1, 2], 0, () => 10).length, 1);
    assert.equal(balanceItemsIntoColumns([1, 2], 99, () => 10).length, 4);
    assert.deepEqual(balanceItemsIntoColumns([], 3, () => 10).map((column) => column.estimatedHeight), [0, 0, 0]);
  });

  it("sizes a container to the tallest column plus vertical padding", () => {
    assert.equal(measuredContainerHeight([40, 75, 30], 12, 20), 99);
    assert.equal(measuredContainerHeight([], 12, 20), 24);
    assert.equal(measuredContainerHeight([Number.NaN, -5], 8), 16);
  });
});


describe("page-aware column layout", () => {
  it("keeps parallel columns only when the measured group fits the usable page height", () => {
    assert.equal(canRenderColumnsOnSinglePage(500, 700), true);
    assert.equal(canRenderColumnsOnSinglePage(700, 700), true);
    assert.equal(canRenderColumnsOnSinglePage(701, 700), false);
  });

  it("rejects invalid measurements rather than enabling unsafe parallel pagination", () => {
    assert.equal(canRenderColumnsOnSinglePage(Number.NaN, 700), false);
    assert.equal(canRenderColumnsOnSinglePage(200, Number.POSITIVE_INFINITY), false);
    assert.equal(canRenderColumnsOnSinglePage(0, 700), false);
  });
});

import { coordinateColumnPageBreaks, containerPageSegment } from "./layout.ts";

describe("page break coordination", () => {
  it("continues each column independently without resetting another column", () => {
    const pages = coordinateColumnPageBreaks(
      [[{ value: "a1", height: 60 }, { value: "a2", height: 60 }, { value: "a3", height: 20 }],
       [{ value: "b1", height: 30 }, { value: "b2", height: 30 }]],
      100,
      5,
    );
    assert.equal(pages.length, 2);
    assert.deepEqual(pages.map((page) => page[0]!.items.map((item) => item.value)), [["a1"], ["a2", "a3"]]);
    assert.deepEqual(pages.map((page) => page[1]!.items.map((item) => item.value)), [["b1", "b2"], []]);
    assert.equal(pages[1]![1]!.usedHeight, 0);
  });

  it("places oversized indivisible blocks alone and marks them for type-specific handling", () => {
    const pages = coordinateColumnPageBreaks([[{ value: "large-table", height: 140 }, { value: "next", height: 20 }]], 100);
    assert.equal(pages.length, 2);
    assert.equal(pages[0]![0]!.items[0]!.overflow, true);
    assert.equal(pages[1]![0]!.items[0]!.value, "next");
  });

  it("normalizes invalid heights and gaps to safe positive geometry", () => {
    const pages = coordinateColumnPageBreaks([[{ value: "invalid", height: Number.NaN }]], 100, Number.NaN);
    assert.deepEqual(pages[0]![0]!.items.map((item) => item.height), [1]);
    assert.equal(pages[0]![0]!.items[0]!.y, 0);
  });

  it("clips continued container paint segments to the printable page region", () => {
    assert.deepEqual(containerPageSegment(80, 100, 10, 10), { y: 0, height: 100, continues: false });
    assert.deepEqual(containerPageSegment(120, 100, 10, 10), { y: 0, height: 100, continues: true });
  });
});

describe("shared page margins and wide-page assessment", () => {
  it("resolves margins to 19/27/38 pt and the layout uses the same values", () => {
    assert.equal(resolvePdfMargin("narrow"), 19);
    assert.equal(resolvePdfMargin("standard"), 27);
    assert.equal(resolvePdfMargin("wide"), 38);
    for (const pageMargin of ["narrow", "standard", "wide"] as const) {
      const layout = createPdfLayout(595.28, 841.89, { ...defaultReport(), pageMargin }, 0);
      assert.equal(layout.marginX, resolvePdfMargin(pageMargin, 595.28));
      assert.equal(layout.contentWidth, 595.28 - layout.marginX * 2);
    }
  });

  it("flags exceptionally wide single-page tables", () => {
    const columns = Array.from({ length: 60 }, (_, index) => ({ name: `Column number ${index}`, values: ["a fairly long value here"] }));
    const wide = assessPdfPageWidth(columns, "a4", "auto", 9, "standard");
    assert.equal(wide.exceptionallyWide, true);
    assert.ok(wide.pageWidth > WIDE_PAGE_WARNING_PT);
    assert.equal(assessPdfPageWidth(columns.slice(0, 3), "a4", "auto", 9, "standard").exceptionallyWide, false);
  });
});
