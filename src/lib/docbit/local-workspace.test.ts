import test from "node:test";
import assert from "node:assert/strict";
import { isValidSavedWorkspace } from "./local-workspace.ts";

const validSnapshot = {
  version: 1,
  savedAt: 1_800_000_000_000,
  workspace: {
    dataset: { columns: [], rows: [], meta: { fileName: "sample.csv" } },
    report: {},
    filters: {},
    cleaning: {},
  },
};

test("accepts a versioned local workspace snapshot with the required dataset shape", () => {
  assert.equal(isValidSavedWorkspace(validSnapshot), true);
});

test("rejects unsupported snapshot versions", () => {
  assert.equal(isValidSavedWorkspace({ ...validSnapshot, version: 4 }), false);
});

test("rejects snapshots without a dataset", () => {
  assert.equal(isValidSavedWorkspace({ ...validSnapshot, workspace: { ...validSnapshot.workspace, dataset: null } }), false);
});

test("rejects malformed dataset collections", () => {
  assert.equal(isValidSavedWorkspace({ ...validSnapshot, workspace: { ...validSnapshot.workspace, dataset: { columns: {}, rows: [], meta: {} } } }), false);
});

test("rejects snapshots missing required report state", () => {
  assert.equal(isValidSavedWorkspace({ ...validSnapshot, workspace: { ...validSnapshot.workspace, report: undefined } }), false);
});

test("accepts the unified version 2 workspace envelope with a document snapshot", () => {
  const document = {
    version: 2,
    title: "Quarterly report",
    selected: "p1",
    pageSetup: {},
    blocks: [{ id: "p1", type: "paragraph", text: "Prepared data stays connected." }],
    savedAt: 1_800_000_000_000,
  };
  assert.equal(isValidSavedWorkspace({ ...validSnapshot, version: 2, document }), true);
});

test("accepts a legacy workspace snapshot for backward compatibility", () => {
  assert.equal(isValidSavedWorkspace(validSnapshot), true);
});

test("rejects a version 2 envelope with an invalid workspace payload", () => {
  assert.equal(isValidSavedWorkspace({ ...validSnapshot, version: 2, workspace: { dataset: null } }), false);
});


test("accepts a document-only snapshot before a dataset workspace exists", () => {
  const document = { version: 2, title: "Draft", selected: "p1", pageSetup: {}, blocks: [{ id: "p1", type: "paragraph", text: "Draft content" }], savedAt: 1_800_000_000_000 };
  assert.equal(isValidSavedWorkspace({ version: 2, savedAt: document.savedAt, document }), true);
});

test("rejects a document-only snapshot with malformed document blocks", () => {
  const document = { version: 2, title: "Draft", selected: "missing", pageSetup: {}, blocks: [{ id: "", type: "not-a-block", text: 4 }] };
  assert.equal(isValidSavedWorkspace({ version: 2, savedAt: 1_800_000_000_000, document }), false);
});


test("accepts a unified workspace envelope containing a canonical v3 document", () => {
  const document = {
    version: 3, title: "Page entity draft", selected: "p1", pageSetup: {}, savedAt: 1_800_000_000_000,
    pageEntities: [{ id: "page:first", boundaryBlockId: null, blocks: [{ id: "p1", type: "paragraph", text: "Canonical content" }] }],
    blocks: [{ id: "p1", type: "paragraph", text: "Canonical content" }],
  };
  assert.equal(isValidSavedWorkspace({ ...validSnapshot, version: 2, document }), true);
});

test("accepts a document-only unified envelope containing a canonical v3 document", () => {
  const document = {
    version: 3, title: "Standalone", selected: "p1", pageSetup: {}, savedAt: 1_800_000_000_000,
    pageEntities: [{ id: "page:first", boundaryBlockId: null, blocks: [{ id: "p1", type: "paragraph", text: "Draft" }] }],
  };
  assert.equal(isValidSavedWorkspace({ version: 2, savedAt: document.savedAt, document }), true);
});

import { WorkspaceConflictError } from "./local-workspace.ts";

test("conflict errors carry the other tab's revision and save time", () => {
  const error = new WorkspaceConflictError(7, 123);
  assert.ok(error instanceof Error);
  assert.equal(error.name, "WorkspaceConflictError");
  assert.equal(error.remoteRevision, 7);
  assert.equal(error.remoteSavedAt, 123);
});
