import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildTypeScale, clampPdfFontSize, PDF_FONT_SIZE_RANGE } from "./typography.ts";

describe("font-size driven PDF type scale", () => {
  it("maps the example size 9 to title 16 and secondary 12", () => {
    const scale = buildTypeScale(9);
    assert.equal(scale.base, 9);
    assert.equal(scale.secondary, 12);
    assert.equal(scale.supporting, 8);
    assert.equal(scale.title, 16);
  });

  it("keeps the hierarchy ordered (title > secondary > base > supporting) across the whole slider range", () => {
    for (let size = PDF_FONT_SIZE_RANGE.min; size <= PDF_FONT_SIZE_RANGE.max; size += 0.5) {
      const scale = buildTypeScale(size);
      assert.ok(scale.title > scale.secondary, `title ${scale.title} must exceed secondary ${scale.secondary} at base ${size}`);
      assert.ok(scale.base > scale.supporting, `base ${scale.base} must exceed supporting ${scale.supporting} at base ${size}`);
      assert.ok(scale.secondary > scale.base, `secondary ${scale.secondary} must exceed base ${scale.base} at base ${size}`);
    }
  });

  it("clamps the user size into the supported range", () => {
    assert.equal(clampPdfFontSize(2), 6);
    assert.equal(clampPdfFontSize(9), 9);
    assert.equal(clampPdfFontSize(40), 16);
    assert.equal(clampPdfFontSize(Number.NaN), PDF_FONT_SIZE_RANGE.default);
  });

  it("derives the secondary and title tiers from the clamped base", () => {
    const small = buildTypeScale(3); // clamped to 6
    assert.equal(small.base, 6);
    assert.equal(small.secondary, 9);
    assert.equal(small.supporting, 5);
    assert.equal(small.title, 14);
    const large = buildTypeScale(16);
    assert.equal(large.base, 16);
    assert.equal(large.secondary, 18);
    assert.equal(large.title, 23);
  });
});
