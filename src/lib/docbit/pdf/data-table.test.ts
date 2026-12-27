import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSample } from "../samples.ts";
import { processDataset } from "../process.ts";
import { defaultGroups, emptyFilters } from "../types.ts";
import { renderDataTablePdf } from "./data-table.ts";

const processing = {
  filters: emptyFilters(), sorts: [], replacements: [], groups: defaultGroups(),
  search: "", includeStructural: false,
};

describe("Data Table Report PDF", () => {
  it("renders a PDF directly from processed data without report configuration", async () => {
    const result = processDataset(buildSample("sales"), processing);
    const blob = await renderDataTablePdf(result);
    assert.equal(blob.type, "application/pdf");
    assert.ok(blob.size > 1_000);
    const signature = new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer()).slice(0, 5));
    assert.equal(signature, "%PDF-");
  });

  it("rejects datasets with no included columns", async () => {
    const result = processDataset(buildSample("sales"), processing);
    result.included = [];
    await assert.rejects(() => renderDataTablePdf(result), /no columns are included/i);
  });

  it("supports row numbers as an explicit optional setting", async () => {
    const result = processDataset(buildSample("sales"), processing);
    const blob = await renderDataTablePdf(result, { rowNumbers: true, orientation: "portrait" });
    assert.equal(blob.type, "application/pdf");
    assert.ok(blob.size > 1_000);
  });

  it("accepts the shared dataset table appearance settings", async () => {
    const result = processDataset(buildSample("sales"), processing);
    const blob = await renderDataTablePdf(result, {
      paper: "letter", orientation: "landscape", fontSize: 10, density: "compact",
      headerBg: "#203040", headerFg: "#FFFFFF", band: true, bandBg: "#F0F2F4",
      border: false, borderColor: "#D0D0D0", repeatHeader: true, pageNumbers: true, wrap: true,
    });
    assert.equal(blob.type, "application/pdf");
    assert.ok(blob.size > 1_000);
  });
});
