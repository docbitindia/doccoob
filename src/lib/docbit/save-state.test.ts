import assert from "node:assert/strict";
import test from "node:test";
import { decideSave, describeSaveState, initialSaveState, reduceSaveState, type SaveState } from "./save-state.ts";

const run = (events: Parameters<typeof reduceSaveState>[1][], from: SaveState = initialSaveState) => events.reduce(reduceSaveState, from);

test("a clean save ends not dirty; the unload warning would stay quiet", () => {
  const s = run([{ type: "changed" }, { type: "write-started" }, { type: "write-succeeded", at: 1000, changedSinceStart: false }]);
  assert.equal(s.status, "saved");
  assert.equal(s.dirty, false);
  assert.equal(s.pendingWrites, 0);
  assert.equal(s.lastSavedAt, 1000);
  assert.equal(describeSaveState(s), "Up to date");
});

test("edits made during a write keep the state dirty", () => {
  const s = run([{ type: "changed" }, { type: "write-started" }, { type: "changed" }, { type: "write-succeeded", at: 5, changedSinceStart: true }]);
  assert.equal(s.status, "pending");
  assert.equal(s.dirty, true);
});

test("storage errors are surfaced and keep the workspace dirty", () => {
  const s = run([{ type: "changed" }, { type: "write-started" }, { type: "write-failed", message: "Quota exceeded" }]);
  assert.equal(s.status, "failed");
  assert.equal(s.error, "Quota exceeded");
  assert.equal(s.dirty, true);
  assert.equal(describeSaveState(s), "Couldn't save");
});

test("a conflict cannot be hidden by further edits, and is cleared only by resolving it", () => {
  let s = run([{ type: "changed" }, { type: "conflict", remoteSavedAt: 42 }]);
  assert.equal(s.status, "conflict");
  s = run([{ type: "changed" }], s);
  assert.equal(s.status, "conflict");
  s = run([{ type: "conflict-resolved", at: 99 }], s);
  assert.equal(s.status, "saved");
  assert.equal(s.dirty, false);
});

test("revision check rejects writes over another tab's newer version", () => {
  assert.equal(decideSave(3, 3), "write");
  assert.equal(decideSave(4, 3), "conflict");
  assert.equal(decideSave(undefined, 0), "write", "records from older versions have no revision");
  assert.equal(decideSave(undefined, 2), "conflict", "record removed elsewhere");
});
