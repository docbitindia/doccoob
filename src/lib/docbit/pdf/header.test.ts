import assert from "node:assert/strict";
import test from "node:test";
import { drawRunningHeader } from "./header.ts";
import { defaultReport } from "../types.ts";

test("continuation header keeps its rule logo-sized and places CONTINUED at the left above table flow", () => {
  const textCalls: { text: string; x: number; y: number; options?: Record<string, unknown> }[] = [];
  const lineCalls: number[][] = [];
  const doc = {
    getImageProperties: () => ({ width: 100, height: 100 }),
    addImage: () => undefined,
    splitTextToSize: (value: string) => [value],
    setFont: () => undefined,
    setFontSize: () => undefined,
    setTextColor: () => undefined,
    setDrawColor: () => undefined,
    setLineWidth: () => undefined,
    line: (...args: number[]) => lineCalls.push(args),
    text: (value: string | string[], x: number, y: number, options?: Record<string, unknown>) => {
      textCalls.push({ text: Array.isArray(value) ? value.join(" ") : value, x, y, options });
    },
  } as unknown as Parameters<typeof drawRunningHeader>[0];
  const report: Parameters<typeof drawRunningHeader>[1] = {
    ...defaultReport("Monthly report"),
    title: "Monthly report",
    organizationName: "DocBit",
    headerBg: "#2563eb",
    logoDataUrl: "data:image/png;base64,AA==",
    socialLinks: [],
  };

  const startY = drawRunningHeader(doc, report, 595, "helvetica", 38);
  const logoWidth = 13;
  assert.ok(lineCalls.some(([x1, y1, x2]) => x1 === 38 && x2 === 38 + logoWidth && y1 === 42));
  const cue = textCalls.find((call) => call.text === "CONTINUED");
  assert.ok(cue);
  assert.equal(cue.x, 38);
  assert.ok(cue.y < startY);
  assert.notEqual(cue.options?.align, "right");
});
