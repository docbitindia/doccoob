import test from "node:test";
import assert from "node:assert/strict";
import { createDocumentLayoutPlan } from "./document-page-geometry.ts";
import { DEFAULT_PAGE_SETUP, normalizePageSetup, type DocumentBlock } from "./document-model.ts";

const block = (id: string, text: string): DocumentBlock => ({ id, type: "paragraph", text });

test("shared layout plan uses the same printable rectangle for page dimensions and pagination", () => {
  const setup = normalizePageSetup({
    ...DEFAULT_PAGE_SETUP,
    marginsMm: { top: 20, right: 15, bottom: 22, left: 17 },
    header: { enabled: true, heightMm: 12, text: "Header", showOnFirstPage: true },
    footer: { enabled: true, heightMm: 14, text: "Footer", showOnFirstPage: true },
  });
  const plan = createDocumentLayoutPlan([block("a", "One"), block("b", "Two")], setup, { width: 210, height: 297 });
  assert.deepEqual(plan.printable, { x: 17, y: 32, width: 178, height: 229, right: 195, bottom: 261 });
  assert.equal(plan.pages.length, 1);
});

test("shared layout plan preserves explicit empty pages and page ordering", () => {
  const setup = normalizePageSetup(DEFAULT_PAGE_SETUP);
  const blocks: DocumentBlock[] = [block("a", "First"), { id: "break-1", type: "pagebreak", text: "", keepEmptyPage: true }, { id: "break-2", type: "pagebreak", text: "", keepEmptyPage: true }, block("b", "Third")];
  const plan = createDocumentLayoutPlan(blocks, setup, { width: 210, height: 297 });
  assert.equal(plan.pages.length, 3);
  assert.deepEqual(plan.pages.map((page) => page.map((item) => item.id)), [["a"], [], ["b"]]);
});

test("shared layout plan keeps absolute leaf blocks on their assigned page without affecting flow pagination", () => {
  const setup = normalizePageSetup(DEFAULT_PAGE_SETUP);
  const blocks: DocumentBlock[] = [
    block("flow-1", "First flow block"),
    { id: "absolute-1", type: "paragraph", text: "Overlay", position: { mode: "absolute", xMm: 10, yMm: 20 } },
    { id: "break", type: "pagebreak", text: "" },
    block("flow-2", "Second page"),
  ];
  const plan = createDocumentLayoutPlan(blocks, setup, { width: 210, height: 297 });
  assert.equal(plan.pages.length, 2);
  assert.deepEqual(plan.pages.map((page) => page.map((item) => item.id)), [["flow-1", "absolute-1"], ["flow-2"]]);
});

test("shared layout plan safely handles disabled page furniture", () => {
  const setup = normalizePageSetup({ ...DEFAULT_PAGE_SETUP, header: { enabled: false, heightMm: 35 }, footer: { enabled: false, heightMm: 35 } });
  const plan = createDocumentLayoutPlan([block("a", "Content")], setup, { width: 210, height: 297 });
  assert.equal(plan.printable.y, setup.marginsMm.top);
  assert.equal(plan.printable.bottom, 297 - setup.marginsMm.bottom);
});
