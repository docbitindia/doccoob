import assert from "node:assert/strict";
import test from "node:test";
import { buildDatasetFromMatrix } from "./table.ts";
import { processDataset } from "./process.ts";
import { defaultGroups, defaultTotals, emptyFilters } from "./types.ts";

function fixture() {
  return buildDatasetFromMatrix(
    [
      ["Group", "Score", "Name"],
      ["A", "3", "Anchor"],
      ["B", "1", "First after sort"],
      ["A", "2", "Other in group"],
    ],
    { fileName: "relative-insertion.csv", format: "csv", size: 0, headerIndex: 0 },
  );
}

function viewRows(dataset: ReturnType<typeof fixture>) {
  const groupColumn = dataset.columns.find((column) => column.name === "Group")!;
  const scoreColumn = dataset.columns.find((column) => column.name === "Score")!;
  const anchor = dataset.rows[0]!;
  const inserted = {
    id: "inserted-row",
    cells: Object.fromEntries(dataset.columns.map((column) => [column.id, null])),
    structural: false,
    viewAnchorId: anchor.id,
  };
  const next = { ...dataset, rows: [anchor, inserted, ...dataset.rows.slice(1)] };
  const result = processDataset(next, {
    filters: {
      logic: "and",
      conditions: [{ id: "f1", columnId: scoreColumn.id, op: "eq", value: "3", value2: "" }],
    },
    sorts: [{ id: "s1", columnId: scoreColumn.id, direction: "asc" }],
    replacements: [],
    groups: { columnIds: [groupColumn.id, ""] },
    totals: defaultTotals(),
    search: "",
    includeStructural: false,
  });
  return { anchor, inserted, result };
}

test("blank inserted rows stay beside the selected row through sorting, filtering and grouping", () => {
  const { anchor, inserted, result } = viewRows(fixture());
  const visibleRows = result.view.filter((item) => item.kind === "row");
  assert.deepEqual(visibleRows.map((item) => item.row.id), [anchor.id, inserted.id]);
  assert.deepEqual(inserted.cells, Object.fromEntries(Object.keys(inserted.cells).map((id) => [id, null])));
});

test("an above-inserted row remains before its anchor when sort keys are inherited for view placement", () => {
  const dataset = fixture();
  const anchor = dataset.rows[0]!;
  const inserted = {
    id: "inserted-above",
    cells: Object.fromEntries(dataset.columns.map((column) => [column.id, null])),
    structural: false,
    viewAnchorId: anchor.id,
  };
  const scoreColumn = dataset.columns.find((column) => column.name === "Score")!;
  const next = { ...dataset, rows: [inserted, ...dataset.rows] };
  const result = processDataset(next, {
    filters: emptyFilters(),
    sorts: [{ id: "s1", columnId: scoreColumn.id, direction: "asc" }],
    replacements: [],
    groups: defaultGroups(),
    totals: defaultTotals(),
    search: "",
    includeStructural: false,
  });
  const visibleRows = result.view.filter((item) => item.kind === "row");
  assert.deepEqual(visibleRows.map((item) => item.row.id), [dataset.rows[1]!.id, dataset.rows[2]!.id, inserted.id, anchor.id]);
});
