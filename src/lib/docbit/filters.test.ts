import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { evaluateCondition, isActiveCondition, opsFor, activeConditions, rowMatchesFilters } from "./filters.ts";
import { processDataset } from "./process.ts";
import { buildDatasetFromMatrix } from "./table.ts";
import { defaultPreparation } from "./cleaning.ts";
import { defaultGroups, emptyFilters, type Column, type FilterCondition, type FilterState } from "./types.ts";

const format = { decimals: 2, thousands: true, decimal: "dot" as const, currency: "", percent: "none" as const, negative: "minus" as const, datePattern: "iso" as const, dateCustom: "", textCase: "none" as const, textTrim: false, boolStyle: "text" as const, boolTrue: "Yes", boolFalse: "No", urlStyle: "full" as const };
function col(id: string, name: string, type: Column["type"]): Column {
  return { id, name, sourceName: name, type, typeLocked: true, included: true, align: "left", width: 120, emptyDisplay: "", format };
}
const columns = [col("name", "Name", "text"), col("salary", "Salary", "number"), col("date", "Joined", "date"), col("active", "Active", "boolean")];
const rows = [
  { id: "r1", structural: false, cells: { name: "Asha", salary: 5000, date: "2026-01-10", active: true } },
  { id: "r2", structural: false, cells: { name: "Bilal", salary: 7000, date: "2026-02-15", active: false } },
  { id: "r3", structural: false, cells: { name: "Celine", salary: null, date: null, active: null } },
  { id: "r4", structural: false, cells: { name: "Dinesh", salary: 5000, date: "2026-03-20", active: true } },
] as const;

function condition(patch: Partial<FilterCondition>): FilterCondition {
  return { id: "c1", columnId: "salary", op: "eq", value: "", value2: "", includeMissing: false, ...patch };
}
function filters(...conditions: FilterCondition[]): FilterState {
  return { logic: "and", conditions };
}

describe("filter null semantics (the core correction)", () => {
  it("“does not equal 5000” excludes missing salaries", () => {
    const matched = rows.filter((row) => rowMatchesFilters(row.cells, filters(condition({ op: "neq", value: "5000" })), columns));
    assert.deepEqual(matched.map((row) => row.id), ["r2"], "missing salary (r3) must not match");
  });

  it("“equals 5000” does not match missing values", () => {
    const matched = rows.filter((row) => rowMatchesFilters(row.cells, filters(condition({ op: "eq", value: "5000" })), columns));
    assert.deepEqual(matched.map((row) => row.id), ["r1", "r4"]);
  });

  it("“does not contain x” excludes missing text", () => {
    const withMissingName = [
      ...rows,
      { id: "r5", structural: false, cells: { name: null, salary: 1000, date: "2026-01-01", active: null } },
    ] as const;
    const matched = withMissingName.filter((row) => rowMatchesFilters(row.cells, filters(condition({ columnId: "name", op: "not_contains", value: "zzz" })), columns));
    assert.deepEqual(matched.map((row) => row.id), ["r1", "r2", "r3", "r4"], "the record without a name must be excluded");
  });

  it("“not in list” excludes missing values", () => {
    const withMissingName = [
      ...rows,
      { id: "r5", structural: false, cells: { name: null, salary: 1000, date: "2026-01-01", active: null } },
    ] as const;
    const matched = withMissingName.filter((row) => rowMatchesFilters(row.cells, filters(condition({ columnId: "name", op: "not_in_list", value: "Asha" })), columns));
    assert.deepEqual(matched.map((row) => row.id), ["r2", "r3", "r4"], "the record without a name must be excluded");
  });

  it("numeric comparisons exclude missing values", () => {
    const matched = rows.filter((row) => rowMatchesFilters(row.cells, filters(condition({ op: "gte", value: "0" })), columns));
    assert.deepEqual(matched.map((row) => row.id), ["r1", "r2", "r4"]);
  });

  it("date comparisons exclude missing and invalid dates", () => {
    const withInvalid = [
      ...rows,
      { id: "r5", structural: false, cells: { name: "Esha", salary: 100, date: "not a date", active: null } },
    ] as const;
    const matched = withInvalid.filter((row) => rowMatchesFilters(row.cells, filters(condition({ columnId: "date", op: "date_before", value: "2027-01-01" })), columns));
    assert.deepEqual(matched.map((row) => row.id), ["r1", "r2", "r4"], "invalid dates never satisfy date conditions");
  });

  it("includeMissing opts missing values into a condition", () => {
    const matched = rows.filter((row) => rowMatchesFilters(row.cells, filters(condition({ op: "neq", value: "5000", includeMissing: true })), columns));
    assert.deepEqual(matched.map((row) => row.id), ["r2", "r3"]);
  });

  it("is blank / is not blank use the shared missing definition incl. markers", () => {
    const blank = rows.filter((row) => rowMatchesFilters(row.cells, filters(condition({ op: "empty" })), columns));
    assert.deepEqual(blank.map((row) => row.id), ["r3"]);
    const notBlank = rows.filter((row) => rowMatchesFilters(row.cells, filters(condition({ op: "not_empty" })), columns));
    assert.deepEqual(notBlank.map((row) => row.id), ["r1", "r2", "r4"]);
    const markerRows = [{ id: "m1", structural: false, cells: { name: "N/A", salary: 1, date: null, active: null } }];
    const markerBlank = markerRows.filter((row) => rowMatchesFilters(row.cells, filters(condition({ columnId: "name", op: "empty" })), columns));
    assert.deepEqual(markerBlank.map((row) => row.id), ["m1"], "standard markers count as blank");
  });

  it("boolean operators true/false and blank behaviour", () => {
    const ops = opsFor("boolean").map((op) => op.value);
    assert.ok(ops.includes("bool_true") && ops.includes("bool_false"));
    const trueRows = rows.filter((row) => rowMatchesFilters(row.cells, filters(condition({ columnId: "active", op: "bool_true" })), columns));
    assert.deepEqual(trueRows.map((row) => row.id), ["r1", "r4"]);
    const falseRows = rows.filter((row) => rowMatchesFilters(row.cells, filters(condition({ columnId: "active", op: "bool_false" })), columns));
    assert.deepEqual(falseRows.map((row) => row.id), ["r2"]);
    const neqTrue = rows.filter((row) => rowMatchesFilters(row.cells, filters(condition({ columnId: "active", op: "neq", value: "true" })), columns));
    assert.deepEqual(neqTrue.map((row) => row.id), ["r2"], "missing boolean must not match “not true”");
  });

  it("AND/OR combinations behave as documented", () => {
    const and = rows.filter((row) => rowMatchesFilters(row.cells, filters(condition({ op: "gte", value: "5000" }), condition({ columnId: "name", op: "eq", value: "Asha" })), columns));
    assert.deepEqual(and.map((row) => row.id), ["r1"], "r4 earns 5000 but is not Asha");
    const orState = { logic: "or" as const, conditions: [condition({ op: "gte", value: "6000" }), condition({ columnId: "name", op: "eq", value: "Asha" })] };
    const or = rows.filter((row) => rowMatchesFilters(row.cells, orState, columns));
    assert.deepEqual(or.map((row) => row.id), ["r1", "r2"]);
  });

  it("inactive conditions never filter anything", () => {
    assert.equal(isActiveCondition(condition({ op: "eq", value: "" }), columns), false);
    assert.equal(activeConditions(filters(condition({ op: "eq", value: "" })), columns).length, 0);
    const matched = rows.filter((row) => rowMatchesFilters(row.cells, filters(condition({ op: "eq", value: "" })), columns));
    assert.equal(matched.length, rows.length);
  });

  it("multi-select in_list matches type-aware values", () => {
    const matched = rows.filter((row) => rowMatchesFilters(row.cells, filters(condition({ columnId: "name", op: "in_list", value: "Asha, Dinesh" })), columns));
    assert.deepEqual(matched.map((row) => row.id), ["r1", "r4"]);
  });
});

describe("filter pipeline integration", () => {
  it("restores all rows when an OR filter has no active conditions", () => {
    const dataset = buildDatasetFromMatrix([["Name"], ["Asha"], ["Bilal"]], { fileName: "f.csv", format: "csv", size: 10, headerIndex: 0 });
    const config = { filters: { logic: "or" as const, conditions: [] }, sorts: [], replacements: [], groups: { columnIds: [] }, search: "", includeStructural: false };
    assert.equal(processDataset(dataset, config).rows.length, 2);
    const incomplete = { id: "f1", columnId: dataset.columns[0]!.id, op: "eq" as const, value: "", value2: "" };
    assert.equal(processDataset(dataset, { ...config, filters: { logic: "or", conditions: [incomplete] } }).rows.length, 2);
  });
  it("processDataset reports match and exclusion counts and respects preparation markers", () => {
    const dataset = buildDatasetFromMatrix(
      [["Name", "Salary"], ["Asha", "5000"], ["Bilal", "7000"], ["Celine", "N/A"]],
      { fileName: "f.csv", format: "csv", size: 10, headerIndex: 0 },
    );
    const preparation = defaultPreparation();
    const salaryId = dataset.columns[1]!.id;
    const result = processDataset(dataset, {
      filters: filters(condition({ columnId: salaryId, op: "neq", value: "5000" })),
      sorts: [], replacements: [], groups: defaultGroups(), search: "", includeStructural: false,
      preparation,
    });
    // "N/A" is a standard marker → the row is missing a salary → excluded by neq.
    assert.equal(result.matchCount, 1);
    assert.equal(result.excludedCount, 2);
    assert.equal(result.sourceRecords, 3);
    assert.equal(result.rows[0]?.cells[dataset.columns[0]!.id], "Bilal");
  });
});
