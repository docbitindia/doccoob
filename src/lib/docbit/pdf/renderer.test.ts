import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildSample } from "../samples.ts";
import { processDataset } from "../process.ts";
import { defaultGroups, defaultReport, emptyFilters } from "../types.ts";
import { buildReportModel } from "../report-model.ts";
import { renderPdf, detectSafePdfLink } from "./renderer.ts";

const config = {
  filters: emptyFilters(),
  sorts: [],
  replacements: [],
  groups: defaultGroups(),
  search: "",
  includeStructural: false,
};

describe("V8 rendered PDF regression", () => {
  it("renders a valid PDF blob from a realistic sales report", async () => {
    const dataset = buildSample("sales");
    const result = processDataset(dataset, config);
    const report = { ...defaultReport(), title: "Quarterly sales report" };
    const model = buildReportModel(result, report, "sales", { fileName: "sales-fixture.csv" });
    const blob = await renderPdf(result, report, model);
    assert.equal(blob.type, "application/pdf");
    assert.ok(blob.size > 2_000, `Expected a substantive PDF, received ${blob.size} bytes`);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const signature = new TextDecoder().decode(bytes.slice(0, 8));
    assert.ok(signature.startsWith("%PDF-"), `Invalid PDF signature: ${signature}`);
  });

  it("renders long wrapped dataset cells across pages without losing the PDF", async () => {
    const { buildDatasetFromMatrix } = await import("../table.ts");
    const longText = Array.from({ length: 180 }, (_, index) => `Detail ${index + 1}: a long explanatory sentence that must remain readable in the exported report.`).join(" ");
    const dataset = buildDatasetFromMatrix([
      ["Record", "Description", "Amount"],
      ["A-001", longText, 125],
      ["A-002", "A short follow-up row", 250],
    ], { fileName: "long-cell.csv", format: "csv", size: longText.length, headerIndex: 0 });
    const result = processDataset(dataset, config);
    const report = { ...defaultReport(), wrap: true, repeatHeader: true };
    const model = buildReportModel(result, report, "custom", { fileName: dataset.meta.fileName });
    const blob = await renderPdf(result, report, model);
    assert.equal(blob.type, "application/pdf");
    assert.ok(blob.size > 2_000);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    assert.ok(new TextDecoder().decode(bytes.slice(0, 5)).startsWith("%PDF-"));
  });

  it("renders a wide, long-title report without throwing", async () => {
    const matrix: unknown[][] = [
      ["Record", ...Array.from({ length: 18 }, (_, index) => `Metric ${index + 1}`)],
      ...Array.from({ length: 90 }, (_, row) => [
        `Record ${row + 1}`,
        ...Array.from({ length: 18 }, (_, column) => (row + 1) * (column + 1)),
      ]),
    ];
    const { buildDatasetFromMatrix } = await import("../table.ts");
    const dataset = buildDatasetFromMatrix(matrix, {
      fileName: "wide-fixture.csv", format: "csv", size: 50000, headerIndex: 0,
    });
    const result = processDataset(dataset, config);
    const report = {
      ...defaultReport(),
      title: "A deliberately long report title used to exercise PDF title wrapping and page layout behavior across the document",
      orientation: "landscape" as const,
    };
    const model = buildReportModel(result, report, "custom", { fileName: dataset.meta.fileName });
    const blob = await renderPdf(result, report, model);
    assert.equal(blob.type, "application/pdf");
    assert.ok(blob.size > 2_000);
    assert.ok(new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer()).slice(0, 5)).startsWith("%PDF-"));
  });


  it("uses automatic orientation for a wide dataset and keeps the generated PDF valid", async () => {
    const { buildDatasetFromMatrix } = await import("../table.ts");
    const matrix: unknown[][] = [
      Array.from({ length: 16 }, (_, index) => `Metric ${index + 1}`),
      ...Array.from({ length: 12 }, (_, row) => Array.from({ length: 16 }, (_, column) => `Row ${row + 1} value ${column + 1}`)),
    ];
    const dataset = buildDatasetFromMatrix(matrix, { fileName: "wide-auto.csv", format: "csv", size: 20000, headerIndex: 0 });
    const result = processDataset(dataset, config);
    const report = { ...defaultReport(), orientation: "auto" as const, includeHeader: false, includeKpis: false };
    const blob = await renderPdf(result, report);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const pdf = new TextDecoder("latin1").decode(bytes);
    // jsPDF prints integer widths as "1447." with trailing zeros stripped, so the
    // MediaBox values are parsed numerically instead of matched against decimals.
    const mediaBox = pdf.match(/\/MediaBox\s*\[([^\]]+)\]/)?.[1] ?? "";
    const [, , width, height] = mediaBox.trim().split(/\s+/).map(Number);
    assert.ok(width >= 841, "wide datasets should use landscape-class pages in auto mode");
    assert.ok(Math.abs(height - 595.28) < 0.5, "landscape A4 height expected in auto mode");
    assert.ok(blob.size > 2_000);
  });

  it("renders a very wide table on one expanded landscape page instead of splitting remaining columns", async () => {
    const { buildDatasetFromMatrix } = await import("../table.ts");
    const matrix: unknown[][] = [
      Array.from({ length: 30 }, (_, index) => `Field ${index + 1}`),
      ...Array.from({ length: 8 }, (_, row) => Array.from({ length: 30 }, (_, column) => `R${row + 1}-${column + 1}`)),
    ];
    const dataset = buildDatasetFromMatrix(matrix, { fileName: "very-wide.csv", format: "csv", size: 30000, headerIndex: 0 });
    const result = processDataset(dataset, config);
    const blob = await renderPdf(result, { ...defaultReport(), orientation: "auto", includeHeader: false, includeKpis: false });
    const pdf = new TextDecoder("latin1").decode(new Uint8Array(await blob.arrayBuffer()));
    const pages = (pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    assert.equal(pages, 1, `Expected all 30 columns to fit on one expanded page, got ${pages}`);
    const mediaBox = pdf.match(/\/MediaBox\s*\[([^\]]+)\]/)?.[1] ?? "";
    const [, , width, height] = mediaBox.trim().split(/\s+/).map(Number);
    assert.ok(width > 842, "very wide tables should use an expanded landscape page width");
    assert.ok(Math.abs(height - 595.28) < 0.5, "landscape A4 height expected for the expanded page");
  });

  describe("document flow", () => {
    const small = buildSample("sales");
    const smallResult = processDataset({ ...small, rows: small.rows.slice(0, 5) }, config);
    const pageCount = async (patch: Record<string, unknown>) => {
      const report = { ...defaultReport(), title: "Flow test", ...patch } as ReturnType<typeof defaultReport>;
      const model = buildReportModel(smallResult, report, "executive", { fileName: "flow.csv" });
      const blob = await renderPdf(smallResult, report, model);
      const text = new TextDecoder("latin1").decode(new Uint8Array(await blob.arrayBuffer()));
      return (text.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    };

    it("starts report content on page one without a cover page", async () => {
      assert.equal(await pageCount({}), 1);
    });

    it("disabled sections consume no page: every optional block off leaves only the table", async () => {
      assert.equal(await pageCount({ includeHeader: false, includeKpis: false, includeExecutiveSummary: false, includeFindings: false }), 1);
    });

    it("the header switch is independent of report content", async () => {
      const report = { ...defaultReport(), includeHeader: false };
      const model = buildReportModel(smallResult, report, "executive", { fileName: "flow.csv" });
      assert.equal(model.sections.find((section) => section.kind === "header")?.enabled, false);
      assert.equal(model.sections.length, 3);
      assert.equal(await pageCount({ includeHeader: false }), 1);
    });
  });
});



describe("automatic PDF links", () => {
  it("recognizes safe websites, email addresses and phone numbers", () => {
    assert.deepEqual(detectSafePdfLink("https://example.com/path"), { kind: "url", href: "https://example.com/path" });
    assert.deepEqual(detectSafePdfLink("www.example.com"), { kind: "url", href: "https://www.example.com/" });
    assert.deepEqual(detectSafePdfLink("hello@example.com"), { kind: "email", href: "mailto:hello@example.com" });
    assert.deepEqual(detectSafePdfLink("+1 (415) 555-0198"), { kind: "phone", href: "tel:+14155550198" });
  });
  it("rejects numeric identifiers, unsafe protocols and malformed values", () => {
    assert.equal(detectSafePdfLink("123456789012"), null);
    assert.equal(detectSafePdfLink("123-456-7890"), null, "hyphenated numeric IDs should not be assumed to be phone numbers");
    assert.equal(detectSafePdfLink("javascript:alert(1)"), null);
    assert.equal(detectSafePdfLink("not-an-email"), null);
    assert.equal(detectSafePdfLink("12345"), null);
  });
});

describe("grouped and sectioned PDF output", () => {
  const build = async (fn: (m: unknown[][]) => void = () => undefined) => {
    const { buildDatasetFromMatrix } = await import("../table.ts");
    const matrix: unknown[][] = [["District", "Town", "Sales", ...Array.from({ length: 22 }, (_, i) => `Measure ${i + 1}`)]];
    for (let i = 0; i < 80; i += 1) matrix.push([["A", "B", "C"][i % 3], i % 2 ? "x" : "y", 100 + i, ...Array.from({ length: 22 }, (_, c) => i * c)]);
    fn(matrix);
    return buildDatasetFromMatrix(matrix, { fileName: "g.csv", format: "csv", size: 1, headerIndex: 0 });
  };
  const setup = async () => {
    const dataset = await build();
    const id = (name: string) => dataset.columns.find((column) => column.name === name)!.id;
    const { defaultTotals } = await import("../types.ts");
    const totals = { ...defaultTotals(), showSubtotals: true, showGrandTotal: true, includeRecordCount: true, aggs: [{ id: "s", columnId: id("Sales"), op: "sum" as const }] };
    const result = processDataset(dataset, { ...config, groups: { columnIds: [id("District"), id("Town")] }, totals });
    return { dataset, result };
  };

  it("renders nested groups with separators and indivisible totals", async () => {
    const { result } = await setup();
    const { renderPdfDocument } = await import("./renderer.ts");
    const report = { ...defaultReport("g"), orientation: "portrait" as const, rowNumbers: true };
    const out = await renderPdfDocument(result, report, buildReportModel(result, report, "custom", { fileName: "g.csv" }));
    assert.ok(out.pages >= 2);
    assert.equal(out.columnSections, 1);
    assert.ok(result.view.some((item) => item.kind === "separator"));
  });

  it("automatically uses a custom-width page for very wide tables", async () => {
    const { result } = await setup();
    const { renderPdfDocument } = await import("./renderer.ts");
    const report = { ...defaultReport("g"), orientation: "landscape" as const, wideLayout: "sections" as const };
    const output = await renderPdfDocument(result, report, buildReportModel(result, report, "custom", { fileName: "g.csv" }));
    assert.ok(output.pageWidth > 842, "wide tables use an expanded page regardless of legacy settings");
    assert.equal(output.columnSections, 1, "wide tables are not split into column sections");
  });

  it("uses the true generation timestamp, separate from the import timestamp", async () => {
    const { result } = await setup();
    const report = defaultReport("g");
    const model = buildReportModel(result, report, "custom", { fileName: "g.csv", importedAt: "2020-01-01T00:00:00.000Z", generatedAt: "2026-12-09T10:00:00.000Z" });
    assert.equal(model.metadata.importedAt, "2020-01-01T00:00:00.000Z");
    assert.equal(model.metadata.generatedAt, "2026-12-09T10:00:00.000Z");
    const fresh = buildReportModel(result, report, "custom", { fileName: "g.csv", importedAt: "2020-01-01T00:00:00.000Z" });
    assert.ok(new Date(fresh.metadata.generatedAt).getFullYear() >= 2026);
  });
});

describe("large dataset chunked rendering, progress & cancellation", () => {
  it("streams monotonic progress through 100% across chunked tables", async () => {
    const { buildDatasetFromMatrix } = await import("../table.ts");
    const { renderPdfBuffer } = await import("./renderer.ts");
    const matrix: unknown[][] = [["Code", "Customer", "Amount"]];
    for (let i = 0; i < 620; i += 1) {
      matrix.push([`R-${i + 1}`, `Customer ${i + 1}`, (i + 1) * 15]);
    }
    const dataset = buildDatasetFromMatrix(matrix, { fileName: "large.csv", format: "csv", size: 20_000, headerIndex: 0 });
    const result = processDataset(dataset, config);
    const report = { ...defaultReport(), repeatHeader: true, title: "Chunked Large Table" };
    const updates: number[] = [];
    const output = await renderPdfBuffer(result, report, undefined, {
      generatedAt: "2026-12-27T00:00:00.000Z",
      onProgress: (info) => updates.push(info.percent),
    });
    assert.ok(output.pages >= 10, `Expected multi-page PDF, got ${output.pages}`);
    assert.ok(updates.length >= 4, `Expected multiple chunked progress updates, got ${updates.length}`);
    assert.equal(updates[updates.length - 1], 100);
    for (let i = 1; i < updates.length; i += 1) {
      assert.ok(updates[i]! >= updates[i - 1]!, `Expected monotonic progress, saw ${updates[i - 1]} -> ${updates[i]}`);
    }
  });

  it("cancels cleanly via AbortSignal before or during rendering", async () => {
    const { renderPdfBuffer, isPdfAbortError } = await import("./renderer.ts");
    const dataset = buildSample("sales");
    const result = processDataset(dataset, config);
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(
      () => renderPdfBuffer(result, defaultReport(), undefined, { signal: controller.signal }),
      (error) => isPdfAbortError(error),
    );
  });
});
