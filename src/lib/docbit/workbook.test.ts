import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveWorksheetName, workbookImportNotes } from "./workbook.ts";

describe("Excel workbook import diagnostics", () => {
  it("warns when a workbook contains worksheets beyond the imported first sheet", () => {
    const notes = workbookImportNotes(["Sales", "Returns", "Archive"], "Sales", {});
    assert.equal(notes.length, 1);
    assert.match(notes[0] ?? "", /imported only “Sales”/);
    assert.match(notes[0] ?? "", /Returns, Archive/);
  });

  it("does not add a multiple-sheet warning for a single-sheet workbook", () => {
    const notes = workbookImportNotes(["Sales"], "Sales", {});
    assert.deepEqual(notes, []);
  });

  it("warns that formulas use saved results and identifies missing cached values", () => {
    const notes = workbookImportNotes(["Sales"], "Sales", {
      A1: { t: "n", v: 20, f: "10*2" },
      A2: { t: "n", v: null, f: "10/0" },
      "!ref": "A1:A2",
    });
    assert.equal(notes.length, 1);
    assert.match(notes[0] ?? "", /2 formula cells/);
    assert.match(notes[0] ?? "", /does not recalculate/);
    assert.match(notes[0] ?? "", /1 formula cell has no saved result/);
  });

  it("warns when the selected worksheet contains Excel error cells", () => {
    const notes = workbookImportNotes(["Sales"], "Sales", {
      B4: { t: "e", v: 7 },
      "!ref": "B4",
    });
    assert.equal(notes.length, 1);
    assert.match(notes[0] ?? "", /1 Excel error cell/);
  });
});


describe("Excel worksheet selection", () => {
  it("defaults to the first worksheet for backward compatibility", () => {
    assert.equal(resolveWorksheetName(["Sales", "Returns"]), "Sales");
  });

  it("returns the explicitly selected worksheet", () => {
    assert.equal(resolveWorksheetName(["Sales", "Returns"], "Returns"), "Returns");
  });

  it("rejects a worksheet name that is not in the workbook", () => {
    assert.throws(() => resolveWorksheetName(["Sales", "Returns"], "Archive"), /not present/);
  });

  it("rejects workbooks without worksheets", () => {
    assert.throws(() => resolveWorksheetName([]), /no sheets/);
  });
});
