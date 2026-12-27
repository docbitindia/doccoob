import assert from "node:assert/strict";
import test from "node:test";
import { fitWithin, validateLogoFile } from "./logo.ts";
import { MAX_LOGO_BYTES } from "./limits.ts";

test("logo validation uses the shared limit", () => {
  assert.equal(validateLogoFile({ type: "image/png", size: MAX_LOGO_BYTES }), null);
  assert.match(validateLogoFile({ type: "image/png", size: MAX_LOGO_BYTES + 1 })!, /3 MB/);
  assert.match(validateLogoFile({ type: "image/gif", size: 10 })!, /PNG or JPG/);
});

test("logo resampling only shrinks and keeps aspect ratio", () => {
  assert.deepEqual(fitWithin(2048, 1024), { width: 512, height: 256, scaled: true });
  assert.deepEqual(fitWithin(300, 200), { width: 300, height: 200, scaled: false });
});
