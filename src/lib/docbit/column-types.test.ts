import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { detectColumnType, convertCell, previewConversion, applyConversionEdits } from "./column-types.ts";
import { buildDatasetFromMatrix } from "./table.ts";
import type { Column, DataRow } from "./types.ts";

const format = { decimals: 2, thousands: true, decimal: "dot" as const, currency: "", percent: "none" as const, negative: "minus" as const, datePattern: "iso" as const, dateCustom: "", textCase: "none" as const, textTrim: false, boolStyle: "text" as const, boolTrue: "Yes", boolFalse: "No", urlStyle: "full" as const };
function col(id: string, name: string, type: Column["type"]): Column {
  return { id, name, sourceName: name, type, typeLocked: true, included: true, align: "left", width: 120, emptyDisplay: "", format };
}
function row(id: string, cells: Record<string, string | number | boolean | null>): DataRow {
  return { id, cells, structural: false };
}

describe("type detection", () => {
  it("reports confidence and invalid counts", () => {
    const column = col("v", "V", "text");
    const rows = [
      row("r1", { v: "12" }),
      row("r2", { v: "13" }),
      row("r3", { v: "14" }),
      row("r4", { v: "oops" }),
    ];
    const detection = detectColumnType(rows, column);
    assert.equal(detection.type, "mixed", "75% agreement is below the 90% mixed threshold");
    assert.equal(detection.confidence, 0.75);
    assert.equal(detection.invalidCount, 1);
    assert.deepEqual(detection.sampleInvalid, ["oops"]);
  });

  it("flags identifier patterns (uniform leading zeros)", () => {
    const column = col("v", "V", "text");
    const rows = [row("r1", { v: "00125" }), row("r2", { v: "00126" }), row("r3", { v: "00127" })];
    const detection = detectColumnType(rows, column);
    assert.equal(detection.type, "number");
    assert.equal(detection.identifier, true);
  });

  it("reports empty columns", () => {
    const detection = detectColumnType([row("r1", { v: null }), row("r2", { v: "" })], col("v", "V", "empty"));
    assert.equal(detection.empty, true);
    assert.equal(detection.type, "empty");
  });

  it("mixed columns list their kinds", () => {
    const detection = detectColumnType(
      [row("r1", { v: "12" }), row("r2", { v: "hello" }), row("r3", { v: "13" }), row("r4", { v: "world" })],
      col("v", "V", "mixed"),
    );
    assert.equal(detection.type, "mixed");
    assert.ok(detection.mixedKinds.includes("number"));
    assert.ok(detection.mixedKinds.includes("text"));
  });
});

describe("conversion", () => {
  const options = { dateOrder: "dmy" as const, percentMode: "suffix" as const };

  it("converts numeric text to numbers with currency and percent handling", () => {
    assert.equal(convertCell("1,250.50", "number", options).value, 1250.5);
    assert.equal(convertCell("15%", "number", options).value, 15);
    assert.equal(convertCell("15%", "number", { ...options, percentMode: "ratio" }).value, 0.15);
    assert.equal(convertCell("(1,200)", "number", options).value, -1200);
  });

  it("preserves leading zeros by refusing the conversion and reporting it", () => {
    const outcome = convertCell("00125", "number", options);
    assert.equal(outcome.value, "00125");
    assert.match(outcome.error ?? "", /leading zero/i);
  });

  it("keeps values that cannot be converted and reports them", () => {
    const outcome = convertCell("twelve", "number", options);
    assert.equal(outcome.value, "twelve");
    assert.ok(outcome.error);
    const badDate = convertCell("31/31/2026", "date", options);
    assert.equal(badDate.value, "31/31/2026");
    assert.ok(badDate.error);
  });

  it("respects the explicit date order", () => {
    assert.equal(convertCell("03/04/2026", "date", options).value, "2026-04-03");
    assert.equal(convertCell("03/04/2026", "date", { ...options, dateOrder: "mdy" }).value, "2026-03-04");
  });

  it("boolean conversion accepts words, true/false and 0/1", () => {
    assert.equal(convertCell("yes", "boolean", options).value, true);
    assert.equal(convertCell("NO", "boolean", options).value, false);
    assert.equal(convertCell("1", "boolean", options).value, true);
    assert.equal(convertCell("0", "boolean", options).value, false);
    assert.equal(convertCell(true, "boolean", options).value, true);
    const invalid = convertCell("maybe", "boolean", options);
    assert.equal(invalid.value, "maybe");
    assert.ok(invalid.error);
  });

  it("text conversion is always safe", () => {
    assert.equal(convertCell(12, "text", options).value, "12");
    assert.equal(convertCell(null, "text", options).value, null);
  });

  it("previewConversion counts changes and errors without mutating rows", () => {
    const rows = [
      row("r1", { v: "10" }),
      row("r2", { v: "20" }),
      row("r3", { v: "bad" }),
      row("r4", { v: null }),
    ];
    const column = col("v", "V", "text");
    const preview = previewConversion(rows, column, "number", options);
    assert.equal(preview.changedCount, 2);
    assert.equal(preview.errors.length, 1);
    assert.equal(preview.errors[0]?.value, "bad");
    assert.equal(rows[0]?.cells.v, "10", "preview never mutates");
    const edited = applyConversionEdits(rows, "v", preview.edits);
    assert.equal(edited[0]?.cells.v, 10);
    assert.equal(edited[2]?.cells.v, "bad", "failed cells keep their original value");
    assert.equal(rows[0]?.cells.v, "10", "applyConversionEdits returns new rows");
  });

  it("round-trips through the import pipeline with identifier protection", () => {
    const dataset = buildDatasetFromMatrix(
      [["ID", "Amount"], ["00125", "12.5"], ["00126", "20"], ["00127", "N/A"]],
      { fileName: "x.csv", format: "csv", size: 10, headerIndex: 0 },
    );
    const idColumn = dataset.columns[0]!;
    const amountColumn = dataset.columns[1]!;
    assert.equal(idColumn.type, "text", "import keeps identifier text");
    assert.equal(dataset.rows[0]?.cells[idColumn.id], "00125");
    assert.equal(amountColumn.type, "mixed", "12.5, 20 and the N/A marker make the column mixed");
    assert.equal(dataset.rows[0]?.cells[amountColumn.id], "12.5", "mixed columns keep their text values");
    // A user-initiated conversion to Number changes the two parseable values and
    // reports the marker value as an error.
    const preview = previewConversion(dataset.rows, amountColumn, "number", options);
    assert.equal(preview.changedCount, 2);
    assert.equal(preview.errors.length, 1);
  });
});
