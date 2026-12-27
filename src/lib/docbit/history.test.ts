import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";

import { defaultPreparation, normalizePreparation } from "./cleaning.ts";
import { previewConversion } from "./column-types.ts";
import { buildDatasetFromMatrix } from "./table.ts";
import { useStudio } from "@/store/studio";
import { defaultGroups, defaultReport, emptyFilters } from "./types.ts";
import type { PersistedWorkspaceShared } from "./history-test-helpers.ts";

function loadDataset() {
  const dataset = buildDatasetFromMatrix(
    [
      ["Name", "City", "Amount"],
      [" Asha ", "Srinagar", "10"],
      ["Asha", "Srinagar", "10"],
      ["Bilal", "Delhi", "20"],
    ],
    { fileName: "h.csv", format: "csv", size: 100, headerIndex: 0 },
  );
  useStudio.setState({
    dataset,
    originalRows: dataset.rows,
    phase: "studio",
    filters: emptyFilters(),
    sorts: [],
    replacements: [],
    groups: defaultGroups(),
    totals: { showSubtotals: false, showGrandTotal: false, includeRecordCount: false, aggs: [], subtotalLabel: "Subtotal", grandLabel: "Grand total" },
    preparation: defaultPreparation(),
    filterPresets: [],
    dismissedIssues: [],
    editHistory: [],
    historyIndex: 0,
    report: defaultReport("h.csv"),
  });
  return dataset;
}

describe("preparation history", () => {
  beforeEach(() => {
    loadDataset();
  });

  it("records configuration operations with labels and stats and undoes/redoes them", () => {
    const store = useStudio.getState();
    store.setTextPreparation({ trim: true });
    let state = useStudio.getState();
    assert.equal(state.historyIndex, 1);
    assert.equal(state.editHistory[0]?.label, "Text cleaning");
    assert.equal(state.preparation.text.trim, true);
    assert.equal(state.dataset?.rows[0]?.cells[state.dataset.columns[0]!.id], " Asha ");

    state = useStudio.getState();
    useStudio.getState().undoEdit();
    state = useStudio.getState();
    assert.equal(state.historyIndex, 0);
    assert.equal(state.preparation.text.trim, false);

    useStudio.getState().redoEdit();
    state = useStudio.getState();
    assert.equal(state.preparation.text.trim, true);
  });

  it("coalesces consecutive same-label configuration edits into one operation", () => {
    const store = useStudio.getState();
    store.setTextPreparation({ trim: true });
    store.setTextPreparation({ collapseSpaces: true });
    const state = useStudio.getState();
    assert.equal(state.editHistory.length, 1, "same label merges into a single op");
    assert.equal(state.preparation.text.trim, true);
    assert.equal(state.preparation.text.collapseSpaces, true);
  });

  it("missing-value strategy changes are history operations with validation", () => {
    const store = useStudio.getState();
    const dataset = store.dataset!;
    const nameId = dataset.columns[0]!.id;
    assert.match(useStudio.getState().setMissingFillStrategy(nameId, "mean", "") ?? "", /numeric/i, "mean on a text column is refused");
    assert.equal(useStudio.getState().setMissingFillStrategy(nameId, "custom", "unknown"), null);
    const state = useStudio.getState();
    assert.equal(state.preparation.missing.fills[nameId]?.strategy, "custom");
    assert.equal(state.preparation.missing.fills[nameId]?.value, "unknown");
    useStudio.getState().undoEdit();
    assert.equal(useStudio.getState().preparation.missing.fills[nameId], undefined);
  });

  it("type conversion is a dataset operation recorded in history and undoable", () => {
    const store = useStudio.getState();
    const dataset = store.dataset!;
    const amountId = dataset.columns[2]!.id;
    // The import typed Amount as Number (10, 10, 20); converting to Text
    // changes all three stored cells.
    const column = dataset.columns[2]!;
    const preview = previewConversion(dataset.rows, column, "text");
    assert.equal(preview.changedCount, 3);
    const outcome = useStudio.getState().convertColumnType(amountId, "text");
    assert.equal(outcome?.applied, true);
    let state = useStudio.getState();
    assert.equal(state.dataset?.columns[2]?.type, "text");
    assert.equal(state.dataset?.rows[0]?.cells[amountId], "10");
    const label = state.editHistory[0]?.label ?? "";
    assert.match(label, /Changed type: Amount/, "type changes report the column and operation");
    assert.match(label, /→/, "type changes report the old and new types");
    assert.equal(state.editHistory[0]?.stats?.affectedRecords, 3);

    useStudio.getState().undoEdit();
    state = useStudio.getState();
    assert.equal(state.dataset?.columns[2]?.type, "number");
    assert.equal(state.dataset?.rows[0]?.cells[amountId], 10);
  });

  it("reverts an individual operation when no later op touches the same keys", () => {
    const store = useStudio.getState();
    store.setTextPreparation({ trim: true });
    store.updateSort; // no-op reference to keep lint-free shape
    // A second, independent operation on filters.
    useStudio.getState().addCondition();
    let state = useStudio.getState();
    assert.equal(state.historyIndex, 2);
    // Revert the older text-cleaning op (index 0).
    const reverted = useStudio.getState().revertOperation(0);
    assert.equal(reverted, true);
    state = useStudio.getState();
    assert.equal(state.preparation.text.trim, false, "the reverted op's change is undone");
    assert.equal(state.filters.conditions.length, 1, "the later independent op stays applied");
    assert.equal(state.editHistory.length, 1);
    assert.equal(state.historyIndex, 1);
  });

  it("refuses to revert an operation when a later op touched the same keys", () => {
    const store = useStudio.getState();
    store.setTextPreparation({ trim: true });
    // A second operation on the same configuration slice (preparation), with a
    // distinct label so it is not coalesced.
    useStudio.getState().setDuplicates({ mode: "exact" });
    const state = useStudio.getState();
    assert.equal(state.historyIndex, 2);
    const reverted = useStudio.getState().revertOperation(0);
    assert.equal(reverted, false, "same-key revert through a later op is refused");
    assert.equal(useStudio.getState().editHistory.length, 2);
  });

  it("restoreOriginalImport returns rows to imported values via a history command", () => {
    const store = useStudio.getState();
    const dataset = store.dataset!;
    const nameId = dataset.columns[0]!.id;
    useStudio.getState().updateSourceCell(dataset.rows[0]!.id, nameId, "Edited");
    assert.equal(useStudio.getState().dataset?.rows[0]?.cells[nameId], "Edited");
    useStudio.getState().restoreOriginalImport();
    assert.equal(useStudio.getState().dataset?.rows[0]?.cells[nameId], " Asha ");
    assert.equal(useStudio.getState().editHistory.at(-1)?.label, "Restore original import");
    useStudio.getState().undoEdit();
    assert.equal(useStudio.getState().dataset?.rows[0]?.cells[nameId], "Edited");
  });

  it("resetSteps clears preparation, replacements, filters, sorts and groups", () => {
    const store = useStudio.getState();
    store.setTextPreparation({ trim: true });
    useStudio.getState().addCondition();
    useStudio.getState().addReplacement();
    useStudio.getState().addSort();
    useStudio.getState().resetSteps();
    const state = useStudio.getState();
    assert.equal(state.preparation.text.trim, false);
    assert.equal(state.filters.conditions.length, 0);
    assert.equal(state.replacements.length, 0);
    assert.equal(state.sorts.length, 0);
    assert.deepEqual(state.groups.columnIds, defaultGroups().columnIds);
  });

  it("source data preservation: no preparation action mutates dataset rows", () => {
    const store = useStudio.getState();
    const before = JSON.stringify(store.dataset?.rows);
    store.setTextPreparation({ trim: true, collapseSpaces: true, caseMode: "upper" });
    useStudio.getState().setDuplicates({ mode: "exact" });
    assert.equal(JSON.stringify(useStudio.getState().dataset?.rows), before);
  });

  it("workspace restore migrates a legacy cleaning configuration", () => {
    const dataset = loadDataset();
    const legacy = {
      primarySection: "organize" as const,
      overviewView: "summary" as const,
      organizeCategory: "clean" as const,
      pdfReportView: "generate" as const,
      pdfOutputMode: "professional" as const,
      selectedTemplate: "data" as const,
      templateMappings: {},
      selectedDefinitionId: "",
      definitionMappings: {},
      dateOrder: "dmy" as const,
      dataset,
      filters: emptyFilters(),
      sorts: [],
      replacements: [],
      groups: { columnIds: [""] },
      totals: undefined,
      report: { title: "Legacy" },
      includeStructural: false,
      tool: "clean" as const,
      search: "",
      originalRows: dataset.rows,
      // The legacy flat cleaning configuration:
      cleaning: { trimText: true, collapseWhitespace: false, normalizeDates: false, removeDuplicates: true, missingFill: {} },
    } as unknown as PersistedWorkspaceShared;
    useStudio.getState().restoreWorkspace(legacy as never);
    const state = useStudio.getState();
    assert.equal(state.preparation.text.trim, true);
    assert.equal(state.preparation.duplicates.mode, "exact");
    assert.equal(state.phase, "studio");
  });
});

describe("history accuracy (old → new descriptions)", () => {
  beforeEach(() => loadDataset());

  it("changing a column type is never labelled as a rename", () => {
    const dataset = useStudio.getState().dataset!;
    const amountId = dataset.columns[2]!.id;
    useStudio.getState().updateColumn(amountId, { type: "text", typeLocked: true });
    const command = useStudio.getState().editHistory.at(-1);
    assert.ok(command);
    assert.match(command.label, /^Changed type:/);
    assert.match(command.label, /Text/, "reports the new type");
    assert.ok(!command.label.startsWith("Rename"), "must not claim a rename");
    useStudio.getState().undoEdit();
    assert.equal(useStudio.getState().dataset?.columns[2]?.type, "number");
    useStudio.getState().redoEdit();
    assert.equal(useStudio.getState().dataset?.columns[2]?.type, "text");
  });

  it("renaming a column reports old → new names", () => {
    const dataset = useStudio.getState().dataset!;
    const nameId = dataset.columns[0]!.id;
    const originalName = dataset.columns[0]!.name;
    useStudio.getState().updateColumn(nameId, { name: "Client" });
    const command = useStudio.getState().editHistory.at(-1);
    assert.ok(command);
    assert.match(command.label, new RegExp(`Renamed column: ${originalName} → Client`));
    // Typing more characters coalesces into the same step and updates the label.
    useStudio.getState().updateColumn(nameId, { name: "Client Name" });
    const state = useStudio.getState();
    assert.equal(state.editHistory.length, 1, "rename keystrokes coalesce into one operation");
    assert.match(state.editHistory[0]!.label, /Renamed column: .+ → Client Name/);
    useStudio.getState().undoEdit();
    assert.equal(useStudio.getState().dataset?.columns[0]?.name, originalName);
  });

  it("cell edits report the column and the visible row number", () => {
    const dataset = useStudio.getState().dataset!;
    const nameId = dataset.columns[0]!.id;
    useStudio.getState().updateSourceCell(dataset.rows[1]!.id, nameId, "Ravi");
    const command = useStudio.getState().editHistory.at(-1);
    assert.ok(command);
    assert.match(command.label, /Updated .* · Row 2/);
    useStudio.getState().undoEdit();
    assert.equal(useStudio.getState().dataset?.rows[1]?.cells[nameId], dataset.rows[1]!.cells[nameId]);
  });

  it("changing the subtotal label reports old → new values", () => {
    useStudio.getState().updateTotals({ subtotalLabel: "Total" });
    const command = useStudio.getState().editHistory.at(-1);
    assert.ok(command);
    assert.match(command.label, /Changed subtotal label: Subtotal → Total/);
  });

  it("changing a file name reports old → new values and is undoable", () => {
    useStudio.getState().updateReport({ filename: "Q3 sales report.pdf" });
    const command = useStudio.getState().editHistory.at(-1);
    assert.ok(command);
    assert.match(command.label, /Renamed file: .+ → Q3 sales report\.pdf/);
    useStudio.getState().undoEdit();
    assert.notEqual(useStudio.getState().report.filename, "Q3 sales report.pdf");
  });

  it("applying a new operation after undo discards the redo branch", () => {
    useStudio.getState().setTextPreparation({ trim: true });
    useStudio.getState().setTextPreparation({ collapseSpaces: true });
    assert.equal(useStudio.getState().editHistory.length, 1, "same-key text ops coalesce");
    // Give the second operation a different key so it creates its own step.
    useStudio.getState().setDuplicates({ mode: "exact" });
    assert.equal(useStudio.getState().editHistory.length, 2);
    useStudio.getState().undoEdit();
    assert.equal(useStudio.getState().historyIndex, 1);
    assert.equal(useStudio.getState().editHistory.length, 2, "redo branch still exists after undo");
    // A NEW operation after undo must discard the redoable branch.
    useStudio.getState().addSort();
    const state = useStudio.getState();
    assert.equal(state.editHistory.length, 2, "redo branch is discarded, new op appended");
    assert.equal(state.historyIndex, 2);
    const labels = state.editHistory.map((command) => command.label);
    assert.ok(!labels.some((label) => label.includes("Duplicate removal")), "the undone op is gone");
  });

  it("scoped preparation records the column in the history entry", () => {
    const dataset = useStudio.getState().dataset!;
    const nameId = dataset.columns[0]!.id;
    useStudio.getState().setTextPreparation({ trim: true, columnIds: [nameId] });
    const command = useStudio.getState().editHistory.at(-1);
    assert.ok(command);
    assert.match(command.label, new RegExp(`Text cleaning · ${dataset.columns[0]!.name}`));
    assert.deepEqual(command.stats?.affectedColumns, [dataset.columns[0]!.name]);
  });
});

describe("operation log metadata", () => {
  beforeEach(() => loadDataset());

  it("every history entry carries a timestamp and label for the operation log", () => {
    const store = useStudio.getState();
    store.setTextPreparation({ trim: true });
    useStudio.getState().addCondition();
    const history = useStudio.getState().editHistory;
    assert.equal(history.length, 2);
    for (const command of history) {
      assert.ok(command.label);
      assert.equal(typeof command.at, "number");
      assert.ok(command.at > 0);
    }
  });
});
