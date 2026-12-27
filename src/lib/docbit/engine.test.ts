import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { evalFormula, lintFormula } from "./formula.ts";
import { buildCsv, protectCsvText } from "./transfer.ts";
import { processDataset } from "./process.ts";
import { buildSample, presetFor } from "./samples.ts";
import { buildDatasetFromMatrix } from "./table.ts";
import { parseFile } from "./parse.ts";
import { workbookImportNotes } from "./workbook.ts";
import { parseDate, inferColumnType, formatCell } from "./format.ts";
import { REPORT_TEMPLATES, validateTemplate } from "./templates.ts";
import { buildReportModel } from "./report-model.ts";
import { defaultGroups, defaultReport, emptyFilters, type Column } from "./types.ts";

const base = {
  filters: emptyFilters(),
  sorts: [],
  replacements: [],
  groups: defaultGroups(),
  search: "",
  includeStructural: false,
};

describe("formulas", () => {
  it("multiplies columns and branches with IF", () => {
    assert.equal(
      evalFormula("[Quantity] * [Unit Price]", (name) => (name === "Quantity" ? 4 : 250)),
      1000,
    );
    assert.equal(
      evalFormula('IF([Amount] > 1000, "High", "Normal")', () => 1500),
      "High",
    );
    assert.equal(
      evalFormula('IF([Amount] > 1000, "High", "Normal")', () => 1000),
      "Normal",
    );
  });

  it("rounds, trims, and refuses division by zero", () => {
    assert.equal(evalFormula("ROUND(10 / 3, 2)", () => null), 3.33);
    assert.equal(evalFormula('LOWER(TRIM("  Ab  C "))', () => null), "ab c");
    assert.equal(evalFormula("[A] / [B]", (name) => (name === "A" ? 5 : 0)), null);
    assert.equal(evalFormula("NOT [Amount] > 1000", () => 100), true);
    assert.equal(evalFormula('[Status] = "closed"', () => "Closed"), true);
  });

  it("rejects unknown columns and out-of-order calculations", () => {
    const columns = [
      { id: "a", name: "Amount", sourceName: "Amount" },
      { id: "b", name: "Profit", sourceName: "Profit", calculated: { formula: "[Margin] * 2" } },
      { id: "c", name: "Margin", sourceName: "Margin", calculated: { formula: "1" } },
    ];
    assert.match(lintFormula("[Missing] + 1", columns, "a") ?? "", /No column/);
    assert.match(lintFormula("[Margin] * 2", columns, "b") ?? "", /calculated later/);
  });
});

describe("tables", () => {
  it("finds the header, renames duplicates, and types values", () => {
    const dataset = buildDatasetFromMatrix(
      [
        ["Quarterly sales", null, null],
        ["Region", "Amount", "Amount"],
        ["Kashmir", "10", "2"],
        ["Delhi", "5", "1"],
      ],
      { fileName: "messy.csv", format: "csv", size: 800 },
    );
    assert.equal(dataset.meta.headerRow, 2);
    assert.equal(dataset.columns[1]?.name, "Amount");
    assert.equal(dataset.columns[2]?.name, "Amount (2)");
    assert.equal(dataset.columns[0]?.type, "text");
    assert.equal(dataset.columns[1]?.type, "number");
    assert.equal(dataset.rows.length, 2);
    assert.equal(dataset.rows[0]?.cells[dataset.columns[1]?.id ?? ""], 10);
  });

  it("flags a heading row without dropping real records", () => {
    const dataset = buildDatasetFromMatrix(
      [
        ["Department", "Name", "Score"],
        ["Science", null, null],
        ["Science", "Ana", 10],
        ["Science", "Bo", 12],
        ["Arts", "Chen", 9],
        ["Arts", "Diya", 14],
      ],
      { fileName: "groups.csv", format: "csv", size: 800, headerIndex: 0 },
    );
    assert.equal(dataset.meta.structuralCount, 1);
    assert.equal(dataset.rows.length, 5);
  });
});

describe("pipeline", () => {
  it("runs the Kashmir example end to end", () => {
    const dataset = buildSample("sales");
    const preset = presetFor("sales", dataset);
    assert.ok(preset);
    const result = processDataset(preset.dataset, {
      ...base,
      filters: preset.filters,
      sorts: preset.sorts,
      replacements: preset.replacements,
      groups: preset.groups,
      totals: preset.totals,
    });
    const region = preset.dataset.columns.find((column) => column.name === "Region") as Column;
    const status = preset.dataset.columns.find((column) => column.name === "Status") as Column;
    assert.ok(result.rows.length > 0);
    for (const row of result.rows) {
      assert.equal(String(row.cells[region.id]).toLowerCase(), "kashmir");
      const revenue = row.cells.calc_revenue;
      assert.equal(typeof revenue, "number");
      assert.ok((revenue as number) > 1000);
      assert.notEqual(String(row.cells[status.id]).toLowerCase(), "pending");
    }
    assert.ok(result.view.some((item) => item.kind === "group"));
    assert.ok(result.view.some((item) => item.kind === "total" && item.variant === "grand"));
    assert.equal(Object.keys(result.formulaErrors).length, 0);
  });

  it("replaces before it calculates", () => {
    const dataset = buildDatasetFromMatrix(
      [
        ["Status", "Quantity"],
        ["Pending", 2],
        ["Closed", 3],
      ],
      { fileName: "tiny.csv", format: "csv", size: 800, headerIndex: 0 },
    );
    const result = processDataset(dataset, {
      ...base,
      replacements: [
        { id: "p", find: "pending", replace: "In Progress", columnId: dataset.columns[0]?.id ?? "", caseSensitive: false, wholeCell: true },
      ],
    });
    assert.equal(result.rows[0]?.cells[dataset.columns[0]?.id ?? ""], "In Progress");
    assert.equal(result.replacementHits, 1);
  });
});

void defaultReport;


describe("CSV export safety", () => {
  it("neutralizes formula-like text after leading whitespace or control characters", () => {
    for (const value of ["=1+1", " +SUM(A1:A2)", "\t@SUM(1,2)", "\r-CMD|' /C calc'", "\n=HYPERLINK(\"https://example.com\")"]) {
      assert.equal(protectCsvText(value), `'${value}`);
    }
  });

  it("leaves ordinary text and numeric-looking negative values unchanged when passed as text only by type", () => {
    assert.equal(protectCsvText("Kashmir"), "Kashmir");
    assert.equal(protectCsvText("2026-11-16"), "2026-11-16");
  });

  it("protects CSV headers and text cells while preserving numeric cells", async () => {
    const dataset = buildDatasetFromMatrix(
      [
        ["=HYPERLINK(\"https://example.com\")", "Amount"],
        ["=1+1", -3],
      ],
      { fileName: "unsafe.csv", format: "csv", size: 128, headerIndex: 0 },
    );
    const result = processDataset(dataset, base);
    const csv = await buildCsv(result).text();
    assert.match(csv, /'=HYPERLINK/);
    assert.match(csv, /'=1\+1/);
    assert.match(csv, /,-3(?:\r?\n|$)/);
    assert.doesNotMatch(csv, /,'-3/);
  });
});


describe("file import validation", () => {
  it("detects semicolon-delimited CSV without being confused by quoted commas", async () => {
    const file = new File(['Name;Note;Amount\nAsha;"North, Kashmir";12\nBilal;"South; district";9'], "records.csv", { type: "text/csv" });
    const dataset = await parseFile(file);
    assert.equal(dataset.meta.delimiter, ";");
    assert.equal(dataset.rows.length, 2);
    assert.equal(dataset.rows[0]?.cells[dataset.columns[1]?.id ?? ""], "North, Kashmir");
  });

  it("ignores empty physical lines without treating them as malformed records", async () => {
    const file = new File(["Name,Amount\nAsha,10\n\nBilal,9\n"], "blank-lines.csv", { type: "text/csv" });
    const dataset = await parseFile(file);
    // Two real records; the blank line becomes a structural separator row.
    assert.equal(dataset.rows.filter((row) => !row.structural).length, 2);
    assert.equal(dataset.rows.filter((row) => row.structural).length, 1);
    assert.equal(dataset.columns.length, 2);
  });

  it("imports small comma CSVs whose trailing newline defeats papaparse delimiter detection", async () => {
    // papaparse guesses the delimiter from at most 10 rows and requires an
    // average field count above 1.99; the phantom empty row produced by a
    // trailing newline drags files with few records below that threshold and
    // emits a benign UndetectableDelimiter error. The import must still succeed.
    const file = new File(["Name,Amount\nAsha,10\nBilal,9\nRohan,8\n"], "small.csv", { type: "text/csv" });
    const dataset = await parseFile(file);
    assert.equal(dataset.rows.length, 3);
    assert.equal(dataset.columns.length, 2);
  });

  it("rejects malformed quoted CSV instead of silently importing shifted data", async () => {
    const file = new File(['Name,Note\nAsha,"unfinished note'], "broken.csv", { type: "text/csv" });
    await assert.rejects(() => parseFile(file), /malformed CSV\/TSV quoting/);
  });

  it("rejects inconsistent CSV field counts to avoid ambiguous column alignment", async () => {
    const file = new File(["Name,Amount\nAsha,10,unexpected"], "ragged.csv", { type: "text/csv" });
    await assert.rejects(() => parseFile(file), /contains 3 fields; expected 2/);
  });

  it("rejects mixed object and primitive JSON records instead of silently dropping values", async () => {
    const file = new File(['[{"name":"Asha"},null,{"name":"Bilal"}]'], "mixed.json", { type: "application/json" });
    await assert.rejects(() => parseFile(file), /records must all be objects/);
  });

  it("imports homogeneous JSON records with missing optional fields", async () => {
    const file = new File(['[{"name":"Asha","score":10},{"name":"Bilal"}]'], "records.json", { type: "application/json" });
    const dataset = await parseFile(file);
    assert.equal(dataset.rows.length, 2);
    assert.equal(dataset.columns.length, 2);
    assert.equal(dataset.rows[1]?.cells[dataset.columns[1]?.id ?? ""], null);
  });

  it("imports more than 200,000 CSV data rows when the file is within the 5 MB size limit", async () => {
    const dataRows = 200_001;
    const csv = `Name\n${Array.from({ length: dataRows }, (_, index) => `Record ${index + 1}`).join("\n")}`;
    const file = new File([csv], "large-records.csv", { type: "text/csv" });
    assert.ok(file.size <= 5 * 1024 * 1024);
    const dataset = await parseFile(file);
    assert.equal(dataset.rows.length, dataRows);
    assert.equal(dataset.rows.at(-1)?.cells[dataset.columns[0]?.id ?? ""], `Record ${dataRows}`);
  });

  it("imports TSV and preserves quoted tabs inside fields", async () => {
    const file = new File(["Name\tNote\tAmount\nAsha\t\"North\t district\"\t12"], "records.tsv", { type: "text/tab-separated-values" });
    const dataset = await parseFile(file);
    assert.equal(dataset.meta.delimiter, "\t");
    assert.equal(dataset.rows.length, 1);
    assert.equal(dataset.rows[0]?.cells[dataset.columns[1]?.id ?? ""], "North\t district");
  });

  it("applies DMY and MDY preferences to ambiguous dates during actual CSV import", async () => {
    const file = new File(["Date,Amount\n03/04/2026,10"], "dates.csv", { type: "text/csv" });
    const dmy = await parseFile(file, undefined, "dmy");
    const mdy = await parseFile(file, undefined, "mdy");
    assert.equal(dmy.rows[0]?.cells[dmy.columns[0]?.id ?? ""], "2026-04-03");
    assert.equal(mdy.rows[0]?.cells[mdy.columns[0]?.id ?? ""], "2026-03-04");
  });

  it("imports the selected worksheet from a real in-memory Excel workbook", async () => {
    const XLSX = await import("xlsx");
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Name", "Amount"], ["Asha", 12]]), "Sales");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Name", "Amount"], ["Bilal", 9]]), "Returns");
    const bytes = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const file = new File([bytes], "multi-sheet.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const dataset = await parseFile(file, "Returns");
    assert.equal(dataset.meta.sheetName, "Returns");
    assert.equal(dataset.rows.length, 1);
    assert.equal(dataset.rows[0]?.cells[dataset.columns[0]?.id ?? ""], "Bilal");
    assert.ok(dataset.meta.notes.some((note) => note.includes("imported only")));
  });
});



describe("V8 strict date handling", () => {
  it("does not reinterpret ordinary identifiers as dates", () => {
    for (const value of ["Item 4", "Room 12", "Batch 2", "Grade 3"]) assert.equal(parseDate(value), null);
    assert.equal(inferColumnType(["Item 1", "Item 4", "Item 12"]), "text");
  });
  it("parses explicit date formats and honors DMY/MDY for ambiguous dates", () => {
    assert.equal(parseDate("2026-04-03"), "2026-04-03");
    assert.equal(parseDate("03/04/2026", "dmy"), "2026-04-03");
    assert.equal(parseDate("03/04/2026", "mdy"), "2026-03-04");
    assert.equal(parseDate("4 Mar 2026"), "2026-03-04");
    assert.equal(parseDate("Mar 4, 2026"), "2026-03-04");
    assert.equal(parseDate("31/02/2026"), null);
  });
});

describe("V8 import and report foundation", () => {
  it("builds a 150,000-row matrix without argument-spread overflow", () => {
    const matrix: unknown[][] = [["ID", "Value"]];
    for (let i = 0; i < 150_000; i += 1) matrix.push([i + 1, i]);
    const dataset = buildDatasetFromMatrix(matrix, { fileName: "large.csv", format: "csv", size: 1, headerIndex: 0 });
    assert.equal(dataset.rows.length, 150_000);
  });
  it("validates required template fields without inventing mappings", () => {
    const template = REPORT_TEMPLATES.find((item) => item.id === "sales")!;
    const empty = validateTemplate(template, []);
    assert.equal(empty.compatible, false);
    assert.equal(empty.missingRequired[0]?.id, "sales_value");
  });
  it("builds a deterministic-shape report model from processed results", () => {
    const dataset = buildSample("sales");
    const result = processDataset(dataset, base);
    const model = buildReportModel(result, defaultReport(), "sales");
    assert.equal(model.schemaVersion, 2);
    assert.equal(model.templateId, "sales");
    assert.equal(model.metadata.recordCount, result.rows.length);
    // Model rows carry the same formatted cell strings the PDF table renders.
    const firstColumn = result.included.find((item) => item.id === model.columns[0]?.id);
    assert.ok(firstColumn);
    assert.equal(model.rows[0]?.cells[firstColumn.id], formatCell(result.rows[0]?.cells[firstColumn.id] ?? null, firstColumn));
  });
});

