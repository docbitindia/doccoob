import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parsePdfColor } from "./color.ts";
import { hexToRgb } from "./colors.ts";
import { brandAccent } from "./brand.ts";

describe("PDF color parsing", () => {
  it("parses six-digit hex colors into an RGB tuple", () => {
    assert.deepEqual(parsePdfColor("#1A2b3C"), [26, 43, 60]);
  });

  it("supports compact three-digit hex colors", () => {
    assert.deepEqual(parsePdfColor("#abc"), [170, 187, 204]);
  });

  it("accepts surrounding whitespace and a missing hash prefix", () => {
    assert.deepEqual(parsePdfColor("  00ff80  "), [0, 255, 128]);
  });

  it("returns a safe fallback for malformed or absent values", () => {
    assert.deepEqual(parsePdfColor("not-a-color"), [0, 0, 0]);
    assert.deepEqual(parsePdfColor(undefined, [255, 255, 255]), [255, 255, 255]);
    assert.deepEqual(parsePdfColor("#12", [240, 240, 240]), [240, 240, 240]);
  });

  it("does not mutate the caller's fallback tuple", () => {
    const fallback: [number, number, number] = [12, 34, 56];
    parsePdfColor("invalid", fallback);
    assert.deepEqual(fallback, [12, 34, 56]);
  });
});


describe("PDF color fallback validation", () => {
  it("clamps and rounds fallback channels to valid RGB bytes", () => {
    assert.deepEqual(parsePdfColor("invalid", [300, -4, 12.7]), [255, 0, 13]);
  });

  it("replaces non-finite fallback channels with safe zero values", () => {
    assert.deepEqual(parsePdfColor(undefined, [Number.NaN, Number.POSITIVE_INFINITY, 42]), [0, 0, 42]);
  });
});


describe("PDF renderer color integration", () => {
  it("routes report colors through the shared parser", () => {
    assert.deepEqual(hexToRgb("#abc"), [170, 187, 204]);
    assert.deepEqual(hexToRgb("#12"), [28, 31, 35]);
  });

  it("uses a validated caller fallback for invalid report colors", () => {
    assert.deepEqual(hexToRgb("invalid", [300, -2, 12.6]), [255, 0, 13]);
  });
});


describe("custom report branding accent", () => {
  it("uses a valid custom brand color independently of the table theme", () => {
    assert.deepEqual(brandAccent({ headerBg: "#1C1F23", brandColor: "#FF6600" }), [255, 102, 0]);
  });

  it("falls back to the table theme when the custom brand color is invalid", () => {
    assert.deepEqual(brandAccent({ headerBg: "#0062D0", brandColor: "not-a-color" }), [0, 98, 208]);
  });
});
