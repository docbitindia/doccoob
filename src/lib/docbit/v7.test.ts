import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { applyPreparation, defaultPreparation, findDuplicateGroups } from "./cleaning.ts";
import { missingValueCounts } from "./missing.ts";
import { parseEditedCell } from "./editing.ts";
import { evalFormula } from "./formula.ts";
import { processDataset } from "./process.ts";
import { buildDatasetFromMatrix } from "./table.ts";
import { defaultGroups, emptyFilters, type Column } from "./types.ts";

const format = { decimals: 2, thousands: true, decimal: "dot" as const, currency: "", percent: "none" as const, negative: "minus" as const, datePattern: "iso" as const, dateCustom: "", textCase: "none" as const, textTrim: false, boolStyle: "text" as const, boolTrue: "Yes", boolFalse: "No", urlStyle: "full" as const };
function col(id: string, name: string, type: Column["type"]): Column {
  return { id, name, sourceName: name, type, typeLocked: true, included: true, align: type === "number" ? "right" : "left", width: 120, emptyDisplay: "", format };
}

describe("V7 controlled source-cell correction", () => {
  it("strictly validates numeric, date and boolean edits", () => {
    assert.deepEqual(parseEditedCell("1,250.50", col("n", "Amount", "number")), { ok: true, value: 1250.5 });
    assert.equal(parseEditedCell("twelve", col("n", "Amount", "number")).ok, false);
    assert.deepEqual(parseEditedCell("17/11/2026", col("d", "Date", "date")), { ok: true, value: "2026-11-17" });
    assert.deepEqual(parseEditedCell("yes", col("b", "Active", "boolean")), { ok: true, value: true });
  });

  it("keeps empty corrections as null and rejects invalid URLs", () => {
    assert.deepEqual(parseEditedCell("   ", col("n", "Amount", "number")), { ok: true, value: null });
    assert.equal(parseEditedCell("not a url", col("u", "Website", "url")).ok, false);
  });
});

describe("V7 guided cleaning", () => {
  it("trims text, normalizes dates, fills missing values and removes exact duplicates", () => {
    const dataset = buildDatasetFromMatrix(
      [["Name", "Date", "Amount"], [" Asha  Khan ", "17/11/2026", null], ["Asha Khan", "2026-11-17", null], ["Bilal", "18/11/2026", 20]],
      { fileName: "clean.csv", format: "csv", size: 100, headerIndex: 0 },
    );
    const name = dataset.columns[0]!;
    dataset.rows[0]!.cells[name.id] = " Asha  Khan ";
    const date = dataset.columns[1]!;
    dataset.rows[0]!.cells[date.id] = "17/11/2026";
    const amount = dataset.columns[2]!;
    const config = defaultPreparation();
    config.text.trim = true;
    config.text.collapseSpaces = true;
    config.dates.normalize = true;
    config.duplicates.mode = "exact";
    config.missing.fills[amount.id] = { strategy: "custom", value: 0 };
    const result = applyPreparation(dataset.rows, dataset.columns, config);
    assert.equal(result.rows.length, 2);
    assert.equal(result.stats.duplicatesRemoved, 1);
    assert.equal(result.stats.filledMissing, 2);
    assert.equal(result.stats.normalizedDates, 1);
    assert.equal(result.rows[0]?.cells[name.id], "Asha Khan");
    assert.equal(result.rows[0]?.cells[date.id], "2026-11-17");
    assert.equal(result.rows[0]?.cells[amount.id], 0);
    assert.equal(dataset.rows[0]?.cells[name.id], " Asha  Khan ", "source dataset must remain unchanged");
  });

  it("reports missing and duplicate counts", () => {
    const dataset = buildDatasetFromMatrix([["Name", "Score"], ["Asha", null], ["Asha", null], ["Bilal", 8]], { fileName: "x.csv", format: "csv", size: 10, headerIndex: 0 });
    assert.equal(missingValueCounts(dataset.rows, dataset.columns)[dataset.columns[1]!.id], 2);
    const { groups } = findDuplicateGroups(dataset.rows, dataset.columns, { ...defaultPreparation(), duplicates: { ...defaultPreparation().duplicates, mode: "exact" } });
    assert.equal(groups.reduce((sum, group) => sum + group.rows.length - 1, 0), 1);
  });

  it("integrates cleaning into report processing without mutating imported rows", () => {
    const dataset = buildDatasetFromMatrix([["Name", "Amount"], ["Asha", 2], ["Asha", 2]], { fileName: "x.csv", format: "csv", size: 10, headerIndex: 0 });
    dataset.rows[0]!.cells[dataset.columns[0]!.id] = " Asha ";
    const preparation = defaultPreparation();
    preparation.text.trim = true;
    preparation.duplicates.mode = "exact";
    const result = processDataset(dataset, {
      filters: emptyFilters(), sorts: [], replacements: [], groups: defaultGroups(), search: "", includeStructural: false,
      preparation,
    });
    assert.equal(result.rows.length, 1);
    assert.equal(result.preparationStats.duplicatesRemoved, 1);
    assert.equal(dataset.rows[0]?.cells[dataset.columns[0]!.id], " Asha ");
  });
});

describe("V7 formula function library", () => {
  it("supports text concatenation and blank checks", () => {
    assert.equal(evalFormula('CONCAT([First], " ", [Last])', (name) => name === "First" ? "Asha" : "Khan"), "Asha Khan");
    assert.equal(evalFormula("ISBLANK([Email])", () => null), true);
  });

  it("supports date extraction and calendar-day differences", () => {
    assert.equal(evalFormula("YEAR([Date])", () => "2026-11-17"), 2026);
    assert.equal(evalFormula("MONTH([Date])", () => "2026-11-17"), 11);
    assert.equal(evalFormula("DAY([Date])", () => "2026-11-17"), 17);
    assert.equal(evalFormula("DAYS_BETWEEN([Start], [End])", (name) => name === "Start" ? "2026-11-01" : "2026-11-17"), 16);
  });
});
