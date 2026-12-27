import test from "node:test";
import assert from "node:assert/strict";
import { moveVisibleColumns } from "./column-order.ts";
import type { Column } from "./types.ts";

function column(id: string, included = true): Column {
  return {
    id, sourceName: id, name: id, type: "text", typeLocked: true, included,
    align: "left", width: 120, emptyDisplay: "",
    format: { decimals: 2, thousands: true, decimal: "dot", currency: "", percent: "none", negative: "minus", datePattern: "dmy", dateCustom: "DD/MM/YYYY", textCase: "none", textTrim: false, boolStyle: "text", boolTrue: "Yes", boolFalse: "No", urlStyle: "full" },
  };
}

test("moves a visible column relative to visible neighbours and leaves hidden slots fixed", () => {
  const source = [column("A"), column("H1", false), column("B"), column("H2", false), column("C")];
  const moved = moveVisibleColumns(source, ["C"], -1);
  assert.deepEqual(moved.map((item) => item.id), ["A", "H1", "C", "H2", "B"]);
  assert.equal(moved[1]?.included, false);
  assert.equal(moved[3]?.included, false);
});

test("moves multiple selected visible columns as a stable selection block", () => {
  const source = [column("A"), column("B"), column("C"), column("D"), column("H", false)];
  const moved = moveVisibleColumns(source, ["B", "C"], 1);
  assert.deepEqual(moved.map((item) => item.id), ["A", "D", "B", "C", "H"]);
});

test("hidden selections do not move and deleted identifiers are ignored", () => {
  const source = [column("A"), column("H", false), column("B")];
  assert.equal(moveVisibleColumns(source, ["H", "missing"], 1), source);
});

test("does not move a visible selection past an edge", () => {
  const source = [column("A"), column("B")];
  assert.equal(moveVisibleColumns(source, ["A"], -1), source);
});
