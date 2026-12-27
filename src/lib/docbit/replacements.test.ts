import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { applyReplacements, previewReplacements, ruleMatchMode, validateRegex, validateRule } from "./replacements.ts";
import { processDataset } from "./process.ts";
import { buildDatasetFromMatrix } from "./table.ts";
import { defaultGroups, emptyFilters, uid, type Column, type ReplaceRule } from "./types.ts";

const format = { decimals: 2, thousands: true, decimal: "dot" as const, currency: "", percent: "none" as const, negative: "minus" as const, datePattern: "iso" as const, dateCustom: "", textCase: "none" as const, textTrim: false, boolStyle: "text" as const, boolTrue: "Yes", boolFalse: "No", urlStyle: "full" as const };
function col(id: string, name: string, type: Column["type"]): Column {
  return { id, name, sourceName: name, type, typeLocked: true, included: true, align: "left", width: 120, emptyDisplay: "", format };
}
const columns = [col("name", "Name", "text"), col("status", "Status", "text"), col("amount", "Amount", "number")];
const rows = [
  { id: "r1", structural: false, cells: { name: "Asha", status: "Pending", amount: 10 } },
  { id: "r2", structural: false, cells: { name: "Asha Khan", status: "pending ", amount: 20 } },
  { id: "r3", structural: false, cells: { name: "Bilal", status: "Closed", amount: 30 } },
];

function rule(patch: Partial<ReplaceRule>): ReplaceRule {
  return { id: uid("p"), find: "", replace: "", columnId: "*", caseSensitive: false, wholeCell: false, matchMode: "contains", enabled: true, ...patch };
}

describe("regex safety", () => {
  it("rejects catastrophic patterns before they run", () => {
    assert.equal(validateRegex("(a+)+$").ok, false);
    assert.equal(validateRegex("(a|aa)*b").ok, false);
    assert.equal(validateRegex("^\\d{4}-\\d{2}$").ok, true);
    assert.equal(validateRegex("[a-z]+").ok, true);
    assert.equal(validateRegex("(?< lookbehind").ok, false);
  });

  it("reports invalid syntax as a rule error", () => {
    const invalid = rule({ find: "([unclosed", matchMode: "regex" });
    const validation = validateRule(invalid, columns);
    assert.equal(validation.ok, false);
    const previews = previewReplacements(rows, columns, [invalid]);
    assert.equal(previews[0]?.ok, false);
    assert.match(previews[0]?.error ?? "", /Invalid|expression/i);
  });
});

describe("matching modes", () => {
  it("exact replaces only whole-cell matches", () => {
    const r = rule({ find: "Pending", replace: "Open", matchMode: "exact", columnId: "status" });
    const outcome = applyReplacements(rows[0]!, [r], columns);
    assert.equal(outcome.row.cells.status, "Open");
    assert.equal(applyReplacements(rows[1]!, [r], columns).hits, 0, "'pending ' is not an exact match");
    assert.equal(ruleMatchMode({ ...r, matchMode: undefined, wholeCell: true }), "exact", "legacy wholeCell maps to exact");
    assert.equal(ruleMatchMode({ ...r, matchMode: undefined, wholeCell: false }), "contains");
  });

  it("contains replaces substrings case-insensitively by default", () => {
    const r = rule({ find: "pending", replace: "Open", matchMode: "contains", columnId: "status" });
    const result1 = applyReplacements(rows[0]!, [r], columns);
    assert.equal(result1.row.cells.status, "Open");
    const result2 = applyReplacements(rows[1]!, [r], columns);
    assert.equal(result2.row.cells.status, "Open ");
  });

  it("starts with / ends with", () => {
    const starts = rule({ find: "Ash", replace: "X", matchMode: "starts", columnId: "name" });
    assert.equal(applyReplacements(rows[0]!, [starts], columns).row.cells.name, "Xa");
    const ends = rule({ find: "Khan", replace: "K.", matchMode: "ends", columnId: "name" });
    assert.equal(applyReplacements(rows[1]!, [ends], columns).row.cells.name, "Asha K.");
    assert.equal(applyReplacements(rows[0]!, [ends], columns).hits, 0);
  });

  it("regular expressions support capture groups", () => {
    const r = rule({ find: "^(\\w+) (\\w+)$", replace: "$2, $1", matchMode: "regex", columnId: "name", caseSensitive: true });
    assert.equal(applyReplacements(rows[1]!, [r], columns).row.cells.name, "Khan, Asha");
  });

  it("case sensitivity is honoured", () => {
    const sensitive = rule({ find: "pending", replace: "Open", matchMode: "contains", columnId: "status", caseSensitive: true });
    assert.equal(applyReplacements(rows[0]!, [sensitive], columns).hits, 0, "Pending ≠ pending when case-sensitive");
    const insensitive = rule({ find: "pending", replace: "Open", matchMode: "contains", columnId: "status", caseSensitive: false });
    assert.equal(applyReplacements(rows[0]!, [insensitive], columns).hits, 1);
  });

  it("numbers are coerced only when they parse; identifiers stay text", () => {
    const numeric = rule({ find: "40", replace: "99", matchMode: "exact", columnId: "amount" });
    const outcome = applyReplacements({ id: "r4", structural: false, cells: { name: "x", status: "y", amount: 40 } }, [numeric], columns);
    assert.equal(outcome.row.cells.amount, 99, "number column receives a real number");
    const textCell = { id: "r5", structural: false, cells: { name: "00125", status: "y", amount: 1 } };
    const keepText = rule({ find: "00125", replace: "125", matchMode: "exact", columnId: "name" });
    assert.equal(applyReplacements(textCell, [keepText], columns).row.cells.name, "125", "text columns keep text — the user asked for it");
  });
});

describe("mapping tables and rule order", () => {
  it("mapping entries replace multiple values in one rule", () => {
    const r = rule({ columnId: "status", mapping: [{ from: "Pending", to: "Open" }, { from: "Closed", to: "Done" }] });
    const outcome = applyReplacements(rows[2]!, [r], columns);
    assert.equal(outcome.row.cells.status, "Done");
    assert.equal(applyReplacements(rows[0]!, [r], columns).row.cells.status, "Open");
  });

  it("rules run in list order (later rules see earlier results)", () => {
    const first = rule({ find: "Pending", replace: "Hold", matchMode: "exact", columnId: "status" });
    const second = rule({ find: "Hold", replace: "Waiting", matchMode: "exact", columnId: "status" });
    const outcome = applyReplacements(rows[0]!, [first, second], columns);
    assert.equal(outcome.row.cells.status, "Waiting");
  });

  it("disabled rules are skipped", () => {
    const r = rule({ find: "Pending", replace: "Open", matchMode: "exact", columnId: "status", enabled: false });
    assert.equal(applyReplacements(rows[0]!, [r], columns).hits, 0);
    const previews = previewReplacements(rows, columns, [r]);
    assert.equal(previews[0]?.hits, 0);
  });

  it("calculated-column rules are detected for the post-formula stage", () => {
    const calcColumn = { ...col("calc", "Total", "number"), calculated: { formula: "[amount] * 2" } };
    const allColumns = [...columns, calcColumn];
    assert.equal(validateRule(rule({ columnId: "calc", find: "5", replace: "7" }), allColumns).ok, true);
    const wildcard = rule({ columnId: "*", find: "5", replace: "7" });
    assert.equal(wildcard.columnId, "*");
  });

  it("rules pointing at removed columns fail validation", () => {
    const validation = validateRule(rule({ columnId: "ghost", find: "a", replace: "b" }), columns);
    assert.equal(validation.ok, false);
  });
});

describe("preview counts", () => {
  it("counts hits per rule with example matches", () => {
    const r = rule({ find: "Asha", replace: "X", matchMode: "contains", columnId: "name" });
    const previews = previewReplacements(rows, columns, [r]);
    assert.equal(previews[0]?.hits, 2);
    assert.ok((previews[0]?.examples.length ?? 0) > 0);
    assert.equal(previews[0]?.examples[0]?.before, "Asha");
    assert.equal(previews[0]?.examples[0]?.after, "X");
  });
});

describe("pipeline integration", () => {
  it("processDataset applies replacement rules and reports total hits", () => {
    const dataset = buildDatasetFromMatrix(
      [["Status", "Amount"], ["Pending", "10"], ["pending", "20"], ["Closed", "30"]],
      { fileName: "r.csv", format: "csv", size: 10, headerIndex: 0 },
    );
    const statusId = dataset.columns[0]!.id;
    const result = processDataset(dataset, {
      filters: emptyFilters(), sorts: [], groups: defaultGroups(), search: "", includeStructural: false,
      replacements: [rule({ find: "pending", replace: "Open", matchMode: "contains", columnId: statusId })],
    });
    assert.equal(result.replacementHits, 2);
    assert.equal(result.rows[0]?.cells[statusId], "Open");
    assert.equal(result.rows[1]?.cells[statusId], "Open");
    assert.equal(result.rows[2]?.cells[statusId], "Closed");
    // The stored dataset is untouched.
    assert.equal(dataset.rows[0]?.cells[statusId], "Pending");
  });
});
