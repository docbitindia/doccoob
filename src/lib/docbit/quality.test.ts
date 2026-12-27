import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { analyzeQuality, SEVERITY_LABELS } from "./quality.ts";
import { defaultPreparation } from "./cleaning.ts";
import { buildDatasetFromMatrix } from "./table.ts";
import type { QualityIssue } from "./types.ts";

function typesOf(issues: QualityIssue[]): string[] {
  return [...new Set(issues.map((issue) => issue.type))];
}

describe("quality engine", () => {
  it("classifies severities into the four explicit classes", () => {
    assert.deepEqual(Object.keys(SEVERITY_LABELS).sort(), ["anomaly", "error", "info", "warning"]);
  });

  it("detects missing values, duplicates, invalid dates, mixed types and inconsistent text", () => {
    const dataset = buildDatasetFromMatrix(
      [
        ["Name", "Status", "Joined", "Score"],
        ["Kashmir Traders", "open", "03/04/2026", "12"],
        ["kashmir traders", "Open", "not a date", "13"],
        ["Kashmir Traders", "OPEN", "2026-06-01", "14"],
        ["Bilal", null, "2026-06-02", "15"],
        ["Bilal", null, "2026-06-02", "15"],
        ["Chenab", "open", "2026-06-03", "16"],
        ["Chenab", "open", "2026-06-04", "17"],
        ["Chenab", "open", "2026-06-05", "18"],
        ["Chenab", "open", "2026-06-06", "19"],
        ["Chenab", "open", "2026-06-07", "oops"],
      ],
      { fileName: "q.csv", format: "csv", size: 100, headerIndex: 0 },
    );
    const result = analyzeQuality(dataset, defaultPreparation(), { detection: defaultPreparation().missing.detection });
    const types = typesOf(result.issues);
    assert.ok(types.includes("missing_values"));
    assert.ok(types.includes("duplicate_records"));
    assert.ok(types.includes("invalid_dates"), "unparseable date in a date column is a confirmed error");
    assert.ok(types.includes("invalid_numbers"), "non-numeric text in a number column is a confirmed error");
    assert.ok(types.includes("inconsistent_text"), "case variants are reported");
    // Severities are explicit.
    const invalidDates = result.issues.filter((issue) => issue.type === "invalid_dates");
    assert.equal(invalidDates[0]?.severity, "error");
    const duplicates = result.issues.filter((issue) => issue.type === "duplicate_records");
    assert.equal(duplicates[0]?.severity, "warning");
    // Every issue carries description, suggestion, counts and action.
    for (const issue of result.issues) {
      assert.ok(issue.description);
      assert.ok(issue.suggestion);
      assert.ok(issue.rowsAffected >= 1);
      assert.ok(issue.action, "issues connect to an action");
    }
  });

  it("detects empty columns and spreadsheet error tokens", () => {
    const dataset = buildDatasetFromMatrix(
      [["Name", "Empty"], ["Asha", null], ["#VALUE!", null]],
      { fileName: "q.csv", format: "csv", size: 10, headerIndex: 0 },
    );
    const result = analyzeQuality(dataset, defaultPreparation(), { detection: defaultPreparation().missing.detection });
    const types = typesOf(result.issues);
    assert.ok(types.includes("empty_column"));
    assert.ok(types.includes("suspicious_values"));
    const tokens = result.issues.filter((issue) => issue.type === "suspicious_values");
    assert.equal(tokens[0]?.severity, "error");
    assert.equal(tokens[0]?.rowsAffected, 1);
  });

  it("reports whitespace-only cells with a trim suggestion", () => {
    // Import normalizes blank-only cells to null, so this state arises from
    // manual edits or direct construction — exactly where the engine must see it.
    const format = { decimals: 2, thousands: true, decimal: "dot" as const, currency: "", percent: "none" as const, negative: "minus" as const, datePattern: "iso" as const, dateCustom: "", textCase: "none" as const, textTrim: false, boolStyle: "text" as const, boolTrue: "Yes", boolFalse: "No", urlStyle: "full" as const };
    const column = { id: "n", name: "Name", sourceName: "Name", type: "text" as const, typeLocked: true, included: true, align: "left" as const, width: 120, emptyDisplay: "", format };
    const dataset = {
      columns: [column],
      rows: [
        { id: "r1", structural: false, cells: { n: "Asha" } },
        { id: "r2", structural: false, cells: { n: "   " } },
      ],
      meta: { fileName: "q.csv", format: "csv" as const, size: 10, importedAt: new Date().toISOString(), headerRow: 1, sheetName: "", delimiter: ",", duplicateInSample: 0, structuralCount: 0, sampleId: "" as const, notes: [] },
    };
    const result = analyzeQuality(dataset, defaultPreparation(), { detection: defaultPreparation().missing.detection });
    const whitespace = result.issues.filter((issue) => issue.type === "whitespace_only");
    assert.equal(whitespace.length, 1);
    assert.equal(whitespace[0]?.severity, "warning");
    assert.equal(whitespace[0]?.action?.kind, "preparation");
  });

  it("flags outliers as anomalies without calling them errors", () => {
    const values = [10, 11, 12, 13, 12, 11, 10, 12, 11, 500];
    const matrix = [["Score"], ...values.map((value) => [String(value)])];
    const clean = buildDatasetFromMatrix(matrix, { fileName: "q.csv", format: "csv", size: 10, headerIndex: 0 });
    const result = analyzeQuality(clean, defaultPreparation(), { detection: defaultPreparation().missing.detection });
    const outliers = result.issues.filter((issue) => issue.type === "outliers");
    assert.equal(outliers.length, 1);
    assert.equal(outliers[0]?.severity, "anomaly");
    assert.equal(outliers[0]?.rowsAffected, 1);
  });

  it("does not flag small clean datasets", () => {
    const dataset = buildDatasetFromMatrix(
      [["Name", "Score"], ["Asha", "12"], ["Bilal", "13"]],
      { fileName: "q.csv", format: "csv", size: 10, headerIndex: 0 },
    );
    const result = analyzeQuality(dataset, defaultPreparation(), { detection: defaultPreparation().missing.detection });
    assert.equal(result.issues.length, 0, "clean data produces no issues");
  });

  it("issue ids are stable for identical data", () => {
    const build = () => buildDatasetFromMatrix(
      [["Name"], ["Asha"], [null]],
      { fileName: "q.csv", format: "csv", size: 10, headerIndex: 0 },
    );
    const first = analyzeQuality(build(), defaultPreparation(), { detection: defaultPreparation().missing.detection });
    const second = analyzeQuality(build(), defaultPreparation(), { detection: defaultPreparation().missing.detection });
    assert.deepEqual(first.issues.map((issue) => issue.id).sort(), second.issues.map((issue) => issue.id).sort());
  });

  it("respects custom missing markers", () => {
    const dataset = buildDatasetFromMatrix(
      [["Name"], ["TBD"], ["Asha"]],
      { fileName: "q.csv", format: "csv", size: 10, headerIndex: 0 },
    );
    const preparation = defaultPreparation();
    preparation.missing.detection = { useStandardMarkers: false, customMarkers: ["TBD"] };
    const result = analyzeQuality(dataset, preparation, { detection: preparation.missing.detection });
    const missing = result.issues.filter((issue) => issue.type === "missing_values");
    assert.equal(missing.length, 1);
    assert.equal(missing[0]?.rowsAffected, 1);
  });
});
