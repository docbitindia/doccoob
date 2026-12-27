import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { compareRows, resolveSortRules, describeSortRule } from "./sorting.ts";
import { processDataset } from "./process.ts";
import { buildDatasetFromMatrix } from "./table.ts";
import { defaultGroups, emptyFilters, type Column, type DataRow, type SortRule } from "./types.ts";

const format = { decimals: 2, thousands: true, decimal: "dot" as const, currency: "", percent: "none" as const, negative: "minus" as const, datePattern: "iso" as const, dateCustom: "", textCase: "none" as const, textTrim: false, boolStyle: "text" as const, boolTrue: "Yes", boolFalse: "No", urlStyle: "full" as const };
function col(id: string, name: string, type: Column["type"]): Column {
  return { id, name, sourceName: name, type, typeLocked: true, included: true, align: "left", width: 120, emptyDisplay: "", format };
}
function row(id: string, cells: Record<string, string | number | boolean | null>): DataRow {
  return { id, cells, structural: false };
}
const readCell = (row: DataRow, columnId: string) => row.cells[columnId] ?? null;

describe("natural (alphanumeric) sorting", () => {
  const column = col("c", "Item", "text");
  const rule = { column, direction: "asc" as const, empty: "last" as const, caseMode: "default" as const, mode: "smart" as const, customOrder: null };
  it("orders Item 1, Item 2, Item 10, Item 100 numerically", () => {
    const rows = [row("a", { c: "Item 10" }), row("b", { c: "Item 2" }), row("c2", { c: "Item 100" }), row("d", { c: "Item 1" })];
    const sorted = [...rows].sort((a, b) => compareRows(a, b, [rule], readCell));
    assert.deepEqual(sorted.map((r) => r.id), ["d", "b", "a", "c2"]);
  });

  it("literal mode keeps raw character order", () => {
    const rows = [row("a", { c: "Item 10" }), row("b", { c: "Item 2" })];
    const literal = { ...rule, mode: "literal" as const };
    const sorted = [...rows].sort((a, b) => compareRows(a, b, [literal], readCell));
    assert.deepEqual(sorted.map((r) => r.id), ["a", "b"]);
  });

  it("identifiers with leading zeros stay text and keep their zeros", () => {
    const dataset = buildDatasetFromMatrix([["ID", "Qty"], ["00125", "2"], ["00126", "1"], ["00127", "1"]], { fileName: "ids.csv", format: "csv", size: 10, headerIndex: 0 });
    const idColumn = dataset.columns[0]!;
    assert.equal(idColumn.type, "text", "uniform leading-zero values import as text");
    const result = processDataset(dataset, {
      filters: emptyFilters(),
      sorts: [{ id: "s1", columnId: idColumn.id, direction: "asc" }],
      replacements: [], groups: defaultGroups(), search: "", includeStructural: false,
    });
    const values = result.rows.map((r) => r.cells[idColumn.id]);
    assert.deepEqual(values, ["00125", "00126", "00127"], "no leading zeros are lost");
  });
});

describe("numeric, date and boolean sorting", () => {
  it("sorts numbers numerically even when stored as text", () => {
    const column = col("n", "Amount", "number");
    const rule = { column, direction: "asc" as const, empty: "last" as const, caseMode: "default" as const, mode: "smart" as const, customOrder: null };
    const rows = [row("a", { n: "1,200" }), row("b", { n: "250" }), row("c2", { n: 30 })];
    const sorted = [...rows].sort((a, b) => compareRows(a, b, [rule], readCell));
    assert.deepEqual(sorted.map((r) => r.id), ["c2", "b", "a"]);
  });

  it("sorts ISO dates chronologically", () => {
    const column = col("d", "Date", "date");
    const rule = { column, direction: "asc" as const, empty: "last" as const, caseMode: "default" as const, mode: "smart" as const, customOrder: null };
    const rows = [row("a", { d: "2026-03-01" }), row("b", { d: "2025-12-31" }), row("c2", { d: "2026-01-15" })];
    const sorted = [...rows].sort((a, b) => compareRows(a, b, [rule], readCell));
    assert.deepEqual(sorted.map((r) => r.id), ["b", "c2", "a"]);
  });

  it("clusters invalid dates without treating them as valid dates", () => {
    const column = col("d", "Date", "date");
    const rule = { column, direction: "asc" as const, empty: "last" as const, caseMode: "default" as const, mode: "smart" as const, customOrder: null };
    const rows = [row("a", { d: "2026-01-01" }), row("b", { d: "invalid" }), row("c2", { d: "2026-02-01" }), row("e", { d: "???" })];
    const sorted = [...rows].sort((a, b) => compareRows(a, b, [rule], readCell));
    assert.deepEqual(sorted.map((r) => r.id), ["a", "c2", "b", "e"], "invalid dates group after valid ones, stable within the group");
  });

  it("booleans sort false before true", () => {
    const column = col("b", "Active", "boolean");
    const rule = { column, direction: "asc" as const, empty: "last" as const, caseMode: "default" as const, mode: "smart" as const, customOrder: null };
    const rows = [row("a", { b: true }), row("b2", { b: false })];
    const sorted = [...rows].sort((a, b) => compareRows(a, b, [rule], readCell));
    assert.deepEqual(sorted.map((r) => r.id), ["b2", "a"]);
  });
});

describe("mixed types, blanks and stability", () => {
  const column = col("m", "Mixed", "mixed");
  const rule = { column, direction: "asc" as const, empty: "last" as const, caseMode: "default" as const, mode: "smart" as const, customOrder: null };
  it("mixed columns order numbers, then text, then booleans, then blanks", () => {
    const rows = [
      row("t", { m: "text" }),
      row("n", { m: 42 }),
      row("bo", { m: true }),
      row("bl", { m: null }),
      row("n2", { m: 7 }),
    ];
    const sorted = [...rows].sort((a, b) => compareRows(a, b, [rule], readCell));
    assert.deepEqual(sorted.map((r) => r.id), ["n2", "n", "t", "bo", "bl"]);
  });

  it("blank placement is configurable and independent of direction", () => {
    const rows = [row("a", { m: "b" }), row("b2", { m: null }), row("c2", { m: "a" })];
    const first = { ...rule, empty: "first" as const };
    const desc = { ...rule, direction: "desc" as const };
    assert.deepEqual([...rows].sort((x, y) => compareRows(x, y, [first], readCell)).map((r) => r.id), ["b2", "c2", "a"]);
    assert.deepEqual([...rows].sort((x, y) => compareRows(x, y, [desc], readCell)).map((r) => r.id), ["a", "c2", "b2"], "blanks stay last in descending order");
  });

  it("sorting is stable for equal values", () => {
    const rows = [row("first", { m: "same" }), row("second", { m: "same" }), row("third", { m: "same" })];
    const sorted = [...rows].sort((a, b) => compareRows(a, b, [rule], readCell));
    assert.deepEqual(sorted.map((r) => r.id), ["first", "second", "third"]);
  });

  it("case-sensitive text sorting differs from the default", () => {
    const rows = [row("a", { m: "apple" }), row("b2", { m: "Apple" })];
    const sensitive = { ...rule, caseMode: "sensitive" as const };
    const sorted = [...rows].sort((x, y) => compareRows(x, y, [sensitive], readCell));
    assert.deepEqual(sorted.map((r) => r.id), ["b2", "a"], "uppercase sorts before lowercase for the same letters");
    const insensitive = [...rows].sort((x, y) => compareRows(x, y, [{ ...rule, caseMode: "default" }], readCell));
    assert.deepEqual(insensitive.map((r) => r.id), ["a", "b2"], "case-insensitive keeps stable original order");
  });

  it("custom order lists take priority, unlisted values follow naturally", () => {
    const rows = [row("a", { m: "Medium" }), row("b2", { m: "Low" }), row("c2", { m: "High" }), row("d", { m: "Unknown" })];
    const custom = { ...rule, customOrder: ["High", "Medium", "Low"] };
    const sorted = [...rows].sort((x, y) => compareRows(x, y, [custom], readCell));
    assert.deepEqual(sorted.map((r) => r.id), ["c2", "a", "b2", "d"]);
  });
});

describe("multi-column sorting", () => {
  it("later rules only break ties of earlier rules", () => {
    const city = col("city", "City", "text");
    const amount = col("amt", "Amount", "number");
    const rules = resolveSortRules([
      { id: "s1", columnId: "city", direction: "asc" },
      { id: "s2", columnId: "amt", direction: "desc" },
    ], [city, amount]);
    const rows = [
      row("a", { city: "Srinagar", amt: 10 }),
      row("b", { city: "Srinagar", amt: 30 }),
      row("c2", { city: "Delhi", amt: 99 }),
    ];
    const sorted = [...rows].sort((x, y) => compareRows(x, y, rules, readCell));
    assert.deepEqual(sorted.map((r) => r.id), ["c2", "b", "a"]);
  });

  it("rule options are carried through resolution", () => {
    const rules = resolveSortRules([{ id: "s1", columnId: "c", direction: "asc", empty: "first", caseMode: "sensitive" }], [col("c", "C", "text")]);
    assert.equal(rules[0]?.empty, "first");
    assert.equal(rules[0]?.caseMode, "sensitive");
    assert.equal(describeSortRule(rules[0]!), "C · A → Z · blanks first · case-sensitive");
  });

  it("rules pointing at missing columns are dropped", () => {
    const rules = resolveSortRules([{ id: "s1", columnId: "ghost", direction: "asc" }], [col("c", "C", "text")]);
    assert.equal(rules.length, 0);
  });
});
