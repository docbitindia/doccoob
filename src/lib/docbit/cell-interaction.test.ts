import assert from "node:assert/strict";
import test from "node:test";

import {
  INITIAL_CELL_INTERACTION,
  isCellDraftDirty,
  reduceCellInteraction,
} from "./cell-interaction.ts";

const cell = { rowId: "row-1", columnId: "col-1" };
const otherCell = { rowId: "row-2", columnId: "col-2" };

function selectedCellState() {
  return reduceCellInteraction(INITIAL_CELL_INTERACTION, { type: "select", cell });
}

test("clearing cell selection removes its highlight without discarding an active edit", () => {
  assert.deepEqual(reduceCellInteraction(selectedCellState(), { type: "clear-selection" }), INITIAL_CELL_INTERACTION);
  const editing = reduceCellInteraction(selectedCellState(), { type: "begin-edit", cell, originalValue: "a", originalText: "a", sessionId: 1 });
  assert.equal(reduceCellInteraction(editing, { type: "clear-selection" }), editing);
});

test("cell interaction follows selected -> editing -> committing -> selected", () => {
  let state = reduceCellInteraction(INITIAL_CELL_INTERACTION, { type: "select", cell });
  assert.equal(state.status, "selected");
  state = reduceCellInteraction(state, {
    type: "begin-edit", cell, originalValue: 12, originalText: "12", sessionId: 1,
  });
  assert.equal(state.status, "editing");
  state = reduceCellInteraction(state, { type: "change-draft", draftText: "13" });
  assert.equal(isCellDraftDirty(state), true);
  state = reduceCellInteraction(state, { type: "commit-start" });
  assert.equal(state.status, "committing");
  state = reduceCellInteraction(state, { type: "commit-success" });
  assert.deepEqual(state, { status: "selected", cell });
});

test("invalid commit returns to editing and preserves the draft", () => {
  let state = reduceCellInteraction(selectedCellState(), {
    type: "begin-edit", cell, originalValue: 12, originalText: "12", sessionId: 1,
  });
  state = reduceCellInteraction(state, { type: "change-draft", draftText: "invalid" });
  state = reduceCellInteraction(state, { type: "commit-start" });
  state = reduceCellInteraction(state, { type: "commit-error", error: "Enter a number." });
  assert.equal(state.status, "editing");
  if (state.status !== "editing") assert.fail("Expected an active editor");
  assert.equal(state.draftText, "invalid");
  assert.equal(state.error, "Enter a number.");
});

test("cancelling an edit returns to selection without changing a value", () => {
  let state = reduceCellInteraction(selectedCellState(), {
    type: "begin-edit", cell, originalValue: "before", originalText: "before", sessionId: 1,
  });
  state = reduceCellInteraction(state, { type: "change-draft", draftText: "after" });
  state = reduceCellInteraction(state, { type: "cancel" });
  assert.deepEqual(state, { status: "selected", cell });
});

test("typed entry keeps the initial key in the single edit session", () => {
  const state = reduceCellInteraction(selectedCellState(), {
    type: "begin-edit", cell, originalValue: "previous", originalText: "previous", initialKey: "X", selectAllOnFocus: true, sessionId: 2,
  });
  assert.equal(state.status, "editing");
  if (state.status !== "editing") assert.fail("Expected an active editor");
  assert.equal(state.draftText, "previous");
  assert.equal(state.initialKey, "X");
  assert.equal(state.selectAllOnFocus, true);
});


test("an active edit cannot be replaced or moved by an uncommitted selection action", () => {
  const editing = reduceCellInteraction(selectedCellState(), {
    type: "begin-edit", cell, originalValue: "before", originalText: "before", sessionId: 10,
  });
  const selectAttempt = reduceCellInteraction(editing, { type: "select", cell: otherCell });
  const secondEditorAttempt = reduceCellInteraction(editing, {
    type: "begin-edit", cell: otherCell, originalValue: "other", originalText: "other", sessionId: 11,
  });
  assert.equal(selectAttempt, editing);
  assert.equal(secondEditorAttempt, editing);
});


test("an editor can only begin for the cell that is currently selected", () => {
  const idleAttempt = reduceCellInteraction(INITIAL_CELL_INTERACTION, {
    type: "begin-edit", cell, originalValue: "value", originalText: "value", sessionId: 20,
  });
  const selectedOther = reduceCellInteraction(INITIAL_CELL_INTERACTION, { type: "select", cell: otherCell });
  const wrongCellAttempt = reduceCellInteraction(selectedOther, {
    type: "begin-edit", cell, originalValue: "value", originalText: "value", sessionId: 21,
  });
  assert.equal(idleAttempt.status, "idle");
  assert.deepEqual(wrongCellAttempt, selectedOther);
});
