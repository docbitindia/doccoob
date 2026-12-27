import test from "node:test";
import assert from "node:assert/strict";
import { createTemplateSample } from "./template-samples.ts";
import { REPORT_TEMPLATES } from "./templates.ts";

test("each advanced template receives deterministic isolated sample data", () => {
  for (const template of REPORT_TEMPLATES.filter((item) => item.id !== "data")) {
    const first = createTemplateSample(template.id);
    const second = createTemplateSample(template.id);
    assert.equal(first.rows.length, 5);
    assert.equal(first.included.length, 6);
    assert.deepEqual(first.rows.map((row) => row.cells), second.rows.map((row) => row.cells));
    assert.ok(first.rows.every((row) => row.id.startsWith(`sample_${template.id}_`)));
  }
});

test("sample rows do not share mutable cell objects", () => {
  const sample = createTemplateSample("sales");
  sample.rows[0]!.cells.sample_value = 999;
  assert.equal(sample.rows[1]!.cells.sample_value, 980);
});
