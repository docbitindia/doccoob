import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseDate, inferColumnType } from "./format.ts";
import { buildDatasetFromMatrix, validateMatrixRowWidths } from "./table.ts";
import { processDataset } from "./process.ts";
import { defaultPreparation } from "./cleaning.ts";
import { buildCsv, buildJson } from "./transfer.ts";
import { defaultGroups, defaultReport, emptyFilters } from "./types.ts";
import { REPORT_TEMPLATES, validateTemplate, validateTemplateMappings } from "./templates.ts";
import { buildReportModel } from "./report-model.ts";

const config = { filters: emptyFilters(), sorts: [], replacements: [], groups: defaultGroups(), search: "", includeStructural: false };

describe("V8 strict dates", () => {
  it("keeps identifier-like text as text", () => {
    for (const value of ["Item 4", "Room 12", "Batch 2", "Grade 3"]) assert.equal(parseDate(value), null);
    assert.equal(inferColumnType(["Item 1", "Item 4", "Item 12"]), "text");
  });
  it("parses only explicit dates and uses deterministic date order", () => {
    assert.equal(parseDate("2026-04-03"), "2026-04-03");
    assert.equal(parseDate("03/04/2026", "dmy"), "2026-04-03");
    assert.equal(parseDate("03/04/2026", "mdy"), "2026-03-04");
    assert.equal(parseDate("4 Mar 2026"), "2026-03-04");
    assert.equal(parseDate("Mar 4, 2026"), "2026-03-04");
    assert.equal(parseDate("31/02/2026"), null);
  });
  it("applies the selected date order during dataset import", () => {
    const dmy = buildDatasetFromMatrix([["Date", "Value"], ["03/04/2026", 1]], { fileName: "dates.csv", format: "csv", size: 20, dateOrder: "dmy" });
    const mdy = buildDatasetFromMatrix([["Date", "Value"], ["03/04/2026", 1]], { fileName: "dates.csv", format: "csv", size: 20, dateOrder: "mdy" });
    assert.equal(dmy.columns[0]?.type, "date");
    assert.equal(mdy.columns[0]?.type, "date");
    assert.equal(dmy.rows[0]?.cells.c0, "2026-04-03");
    assert.equal(mdy.rows[0]?.cells.c0, "2026-03-04");
  });
});

describe("V8 data and report foundation", () => {
  it("constructs a 150,000-row matrix without argument-spread overflow", () => {
    const matrix: unknown[][] = [["ID", "Value"]];
    for (let i = 0; i < 150_000; i += 1) matrix.push([i + 1, i]);
    const dataset = buildDatasetFromMatrix(matrix, { fileName: "large.csv", format: "csv", size: 1, headerIndex: 0 });
    assert.equal(dataset.rows.length, 150_000);
  });
  it("rejects ragged delimited rows after an optional title row", () => {
    assert.throws(() => validateMatrixRowWidths([["Monthly sales"], ["Name", "Amount"], ["Asha", "10", "unexpected"]]), /Row 3 contains 3 fields; expected 2/);
    assert.doesNotThrow(() => validateMatrixRowWidths([["Monthly sales"], ["Name", "Amount"], ["Asha", "10"]]));
  });
  it("does not invent required template mappings", () => {
    const sales = REPORT_TEMPLATES.find((item) => item.id === "sales")!;
    const result = validateTemplate(sales, []);
    assert.equal(result.compatible, false);
    assert.equal(result.missingRequired[0]?.id, "sales_value");
  });
  it("validates explicit template mappings without silently replacing invalid selections", () => {
    const sales = REPORT_TEMPLATES.find((item) => item.id === "sales")!;
    const dataset = buildDatasetFromMatrix([["Region", "Revenue", "Units"], ["North", 20, 2]], { fileName: "sales.csv", format: "csv", size: 10, headerIndex: 0 });
    const valid = validateTemplateMappings(sales, dataset.columns, { sales_value: dataset.columns[1]!.id, date: "", category: dataset.columns[0]!.id });
    assert.equal(valid.compatible, true);
    const invalid = validateTemplateMappings(sales, dataset.columns, { sales_value: dataset.columns[0]!.id, date: "missing-column", category: dataset.columns[0]!.id, unexpected: dataset.columns[2]!.id });
    assert.equal(invalid.compatible, false);
    assert.equal(invalid.incompatible[0]?.id, "sales_value");
    assert.equal(invalid.missingColumns[0]?.id, "date");
    assert.equal(invalid.duplicateColumns[0]?.id, "category");
    assert.deepEqual(invalid.unknownFields, ["unexpected"]);
  });
  it("keeps all template definitions internally valid and required fields explicit", () => {
    for (const template of REPORT_TEMPLATES) {
      const ids = new Set<string>();
      for (const field of template.fields) {
        assert.ok(field.id.trim().length > 0);
        assert.equal(ids.has(field.id), false, `${template.id} repeats field id ${field.id}`);
        ids.add(field.id);
        assert.ok(field.acceptedTypes.length > 0, `${template.id}.${field.id} has no accepted types`);
      }
    }
    assert.ok(REPORT_TEMPLATES.some((template) => template.fields.some((field) => field.required)));
    assert.equal(REPORT_TEMPLATES.some((template) => template.id === "custom"), false);
  });
  it("creates a report model from resolved processing results", () => {
    const dataset = buildDatasetFromMatrix([["Region", "Revenue"], ["North", 20], ["South", 30]], { fileName: "sales.csv", format: "csv", size: 10, headerIndex: 0 });
    const processed = processDataset(dataset, config);
    const model = buildReportModel(processed, defaultReport("Sales"), "sales");
    assert.equal(model.templateId, "sales");
    assert.equal(model.metadata.recordCount, 2);
    assert.equal(model.rows.length, 2);
    assert.ok(model.sections.some((section) => section.kind === "table"));
    assert.equal(model.schemaVersion, 2);
    assert.equal(model.kpis.find((item) => item.id === "records")?.rawValue, 2);
    assert.equal(model.kpis.find((item) => item.operation === "sum")?.rawValue, 50);
    assert.equal(model.kpis.find((item) => item.operation === "average")?.rawValue, 25);
    assert.equal(model.view.length, processed.view.length);
    assert.equal(model.sections.length, 3);
  });
  it("exports raw numeric values rather than formatted display strings", async () => {
    const dataset = buildDatasetFromMatrix([["Amount"], [3200]], { fileName: "amount.csv", format: "csv", size: 10, headerIndex: 0 });
    const processed = processDataset(dataset, config);
    const csv = await buildCsv(processed).text();
    assert.match(csv, /3200/);
    assert.doesNotMatch(csv, /3,200/);
  });
});

describe("V8 report-template fixture coverage", () => {
  it("accepts compatible fixture mappings for every report template", () => {
    for (const template of REPORT_TEMPLATES) {
      const columns = template.fields.map((field, index) => ({
        id: `fixture-${index}`,
        sourceName: field.label,
        name: field.label,
        type: field.acceptedTypes[0] ?? "text",
        typeLocked: true,
        included: true,
        align: "left" as const,
        width: 20,
        emptyDisplay: "",
        format: {
          decimals: 0, thousands: true, decimal: "dot" as const, currency: "",
          percent: "none" as const, negative: "minus" as const, datePattern: "iso" as const,
          dateCustom: "", textCase: "none" as const, textTrim: true, boolStyle: "text" as const,
          boolTrue: "Yes", boolFalse: "No", urlStyle: "full" as const,
        },
      }));
      const mappings = Object.fromEntries(template.fields.map((field, index) => [field.id, `fixture-${index}`]));
      const result = validateTemplateMappings(template, columns, mappings);
      assert.equal(result.compatible, true, `${template.id} should accept its compatible fixture`);
    }
  });

  it("rejects missing required, incompatible and duplicate mappings across templates", () => {
    for (const template of REPORT_TEMPLATES) {
      const required = template.fields.find((field) => field.required);
      if (required) {
        const result = validateTemplateMappings(template, [], {});
        assert.equal(result.compatible, false, `${template.id} must reject a missing required mapping`);
        assert.ok(result.missingRequired.some((field) => field.id === required.id));
      }
      const fields = template.fields;
      if (fields.length >= 2) {
        const mappings = Object.fromEntries(fields.slice(0, 2).map((field) => [field.id, "same-column"]));
        const column = {
          id: "same-column", sourceName: "Fixture", name: "Fixture", type: "text" as const,
          typeLocked: true, included: true, align: "left" as const, width: 20, emptyDisplay: "",
          format: {
            decimals: 0, thousands: true, decimal: "dot" as const, currency: "",
            percent: "none" as const, negative: "minus" as const, datePattern: "iso" as const,
            dateCustom: "", textCase: "none" as const, textTrim: true, boolStyle: "text" as const,
            boolTrue: "Yes", boolFalse: "No", urlStyle: "full" as const,
          },
        };
        const result = validateTemplateMappings(template, [column], mappings);
        assert.ok(result.duplicateColumns.length > 0 || result.incompatible.length > 0,
          `${template.id} must reject duplicate or incompatible assignments`);
      }
    }
  });
});

describe("V8 realistic data edge cases", () => {
  it("preserves negative values, nulls and high-cardinality categories", () => {
    const matrix: unknown[][] = [
      ["Category", "Amount", "Date"],
      ...Array.from({ length: 250 }, (_, index) => [
        `Segment ${index + 1}`,
        index % 7 === 0 ? -((index + 1) * 2) : index * 3,
        index % 11 === 0 ? null : `2026-04-${String((index % 28) + 1).padStart(2, "0")}`,
      ]),
    ];
    const dataset = buildDatasetFromMatrix(matrix, {
      fileName: "edge-fixture.csv", format: "csv", size: 12000, dateOrder: "dmy",
    });
    assert.equal(dataset.rows.length, 250);
    assert.equal(dataset.rows[0]?.cells.c1, -2);
    assert.equal(dataset.rows[0]?.cells.c2, null);
    assert.equal(new Set(dataset.rows.map((row) => row.cells.c0)).size, 250);
    assert.equal(dataset.columns[1]?.type, "number");
  });

  it("represents a header-only source as a dataset with zero records", () => {
    const dataset = buildDatasetFromMatrix([["Name", "Amount"]], {
      fileName: "empty.csv", format: "csv", size: 10,
    });
    assert.equal(dataset.columns.length, 2);
    assert.equal(dataset.rows.length, 0);
  });
});

describe("V8 KPI correctness", () => {

  it("computes traceable KPI totals from source rows", () => {
    const dataset = buildDatasetFromMatrix(
      [["Category", "Amount"], ["A", 10], ["A", -2], ["B", 4]],
      { fileName: "kpi-fixture.csv", format: "csv", size: 64, headerIndex: 0 },
    );
    const result = processDataset(dataset, config);
    const model = buildReportModel(result, defaultReport(), "custom", { fileName: dataset.meta.fileName });
    const amount = model.columns.find((column) => column.name === "Amount");
    assert.ok(amount);
    assert.equal(model.kpis.find((item) => item.id === `${amount.id}-sum`)?.rawValue, 12);
    assert.equal(model.kpis.find((item) => item.id === `${amount.id}-average`)?.rawValue, 4);
    assert.equal(model.kpis.find((item) => item.id === `${amount.id}-minimum`)?.rawValue, -2);
    assert.equal(model.kpis.find((item) => item.id === `${amount.id}-maximum`)?.rawValue, 10);
  });
});


describe("V8 safe structured export", () => {
  it("preserves special object-property headers as ordinary JSON data", async () => {
    const dataset = buildDatasetFromMatrix(
      [["__proto__", "constructor"], ["kept", "also kept"]],
      { fileName: "special-headers.csv", format: "csv", size: 32, headerIndex: 0 },
    );
    const result = processDataset(dataset, config);
    const blob = buildJson(result, dataset.meta);
    const payload = JSON.parse(await blob.text()) as { records: Record<string, unknown>[] };
    assert.equal(payload.records[0]?.["__proto__"], "kept");
    assert.equal(payload.records[0]?.constructor, "also kept");
  });
});


describe("V8 import fidelity", () => {
  it("preserves meaningful text whitespace until the user applies cleaning", () => {
    const dataset = buildDatasetFromMatrix(
      [["Name"], ["  Kashmir  "]],
      { fileName: "whitespace.csv", format: "csv", size: 24, headerIndex: 0 },
    );
    assert.equal(dataset.rows[0]?.cells["c0"], "  Kashmir  ");

    const unchanged = processDataset(dataset, config);
    assert.equal(unchanged.rows[0]?.cells["c0"], "  Kashmir  ");

    const preparation = defaultPreparation();
    preparation.text.trim = true;
    const cleaned = processDataset(dataset, { ...config, preparation });
    assert.equal(cleaned.rows[0]?.cells["c0"], "Kashmir");
    assert.equal(dataset.rows[0]?.cells["c0"], "  Kashmir  ");
  });
});
