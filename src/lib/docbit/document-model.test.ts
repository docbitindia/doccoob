import test from "node:test";
import { getPrintablePageRectMm } from "./document-page-geometry.ts";
import assert from "node:assert/strict";
import { createDefaultDocument, createDocumentPageRecords, documentPageEntitiesFromBlocks, documentBlocksFromPageEntities, insertPageEntity, duplicatePageEntity, deletePageEntity, movePageEntity, moveBlockBetweenPageEntities, normalizeDocumentSnapshot, supportsAbsoluteBlockPosition, clampBlockPosition, snapBlockPosition, safeDocumentFilename, splitDocumentPages, paginateDocumentBlocks, insertDocumentPage, duplicateDocumentPage, deleteDocumentPage, moveDocumentPage, estimateDocumentBlockHeight, estimateDatasetTableRowHeights, getDatasetTableFragmentRows, getDatasetTableFragmentRange, flattenDocumentBlocks, findDocumentBlock, updateDocumentBlock, removeDocumentBlock, insertAfterDocumentBlock, moveDocumentBlock } from "./document-model.ts";

test("default document contains unique valid blocks", () => {
  const blocks = createDefaultDocument();
  assert.equal(blocks.length, 4);
  assert.equal(new Set(blocks.map((block) => block.id)).size, blocks.length);
});

test("snapshot validation migrates v1-style content and clamps formatting", () => {
  const snapshot = normalizeDocumentSnapshot({ title: "Report", selected: "b1", blocks: [{ id: "b1", type: "paragraph", text: "Hello", fontSize: 99, color: "red", align: "middle" }] });
  assert.ok(snapshot);
  assert.equal(snapshot.version, 3);
  assert.equal(snapshot.blocks[0].fontSize, 48);
  assert.equal(snapshot.blocks[0].color, undefined);
  assert.equal(snapshot.blocks[0].align, undefined);
});

test("invalid snapshots are rejected", () => {
  assert.equal(normalizeDocumentSnapshot({ blocks: [{ id: "x", type: "script", text: "bad" }] }), null);
  assert.equal(normalizeDocumentSnapshot({ blocks: [] }), null);
});

test("page splitting respects explicit page breaks", () => {
  const blocks = createDefaultDocument();
  const pages = splitDocumentPages([blocks[0], { id: "pb", type: "pagebreak", text: "" }, blocks[1]]);
  assert.equal(pages.length, 2);
  assert.equal(pages[0].length, 1);
  assert.equal(pages[1].length, 1);
});

test("filename normalization removes unsafe characters", () => {
  assert.equal(safeDocumentFilename("Annual Report / 2026"), "Annual-Report-2026");
  assert.equal(safeDocumentFilename("***"), "document");
});

test("inline formatting runs survive snapshot normalization with safe links", async () => {
  const snapshot = normalizeDocumentSnapshot({ blocks: [{ id: "r1", type: "paragraph", text: "Hello world", runs: [
    { text: "Hello", marks: ["bold", "underline", "unknown"], color: "#112233" },
    { text: " world", href: "javascript:alert(1)", highlight: "#ffff00" },
  ] }] });
  assert.ok(snapshot);
  assert.deepEqual(snapshot.blocks[0].runs?.[0].marks, ["bold", "underline"]);
  assert.equal(snapshot.blocks[0].runs?.[1].href, undefined);
  assert.equal(snapshot.blocks[0].runs?.[1].highlight, "#ffff00");
});

test("block text helper returns text from structured runs", async () => {
  const block = { id: "r2", type: "paragraph" as const, text: "legacy", runs: [{ text: "rich " }, { text: "text", marks: ["bold" as const] }] };
  assert.equal((await import("./document-model.ts")).getBlockText(block), "rich text");
});

test("inline range formatting preserves unselected text and existing marks", async () => {
  const { formatInlineRange } = await import("./document-model.ts");
  const result = formatInlineRange([{ text: "Hello world" }], 6, 11, "bold");
  assert.deepEqual(result, [
    { text: "Hello " },
    { text: "world", marks: ["bold"] },
  ]);
  const removed = formatInlineRange(result, 6, 11, "bold");
  assert.equal(removed.map((run) => run.text).join(""), "Hello world");
  assert.equal(removed.some((run) => run.marks?.includes("bold")), false);
});

test("inline range formatting safely handles runs without marks", async () => {
  const { formatInlineRange } = await import("./document-model.ts");
  const result = formatInlineRange([{ text: "plain text" }], 0, 5, "italic");
  assert.deepEqual(result, [
    { text: "plain", marks: ["italic"] },
    { text: " text" },
  ]);
});

test("image blocks accept bounded raster data and clamp layout values", async () => {
  const { isSafeImageDataUrl, clampImageWidth } = await import("./document-model.ts");
  const valid = "data:image/jpeg;base64,SGVsbG8=";
  assert.equal(isSafeImageDataUrl(valid), true);
  assert.equal(isSafeImageDataUrl("https://example.com/image.jpg"), false);
  assert.equal(isSafeImageDataUrl("data:image/svg+xml;base64,PHN2Zz4="), false);
  assert.equal(isSafeImageDataUrl(`data:image/jpeg;base64,${"a".repeat(1_200_001)}`), false);
  assert.equal(clampImageWidth(2), 10);
  assert.equal(clampImageWidth(140), 100);
  assert.equal(clampImageWidth(63.4), 63);
});

test("image block metadata is normalized and unsafe image sources are discarded", () => {
  const snapshot = normalizeDocumentSnapshot({ blocks: [
    { id: "img1", type: "image", text: "", imageSrc: "data:image/jpeg;base64,SGVsbG8=", imageAlt: "A sample", imageCaption: "Caption", imageWidth: 120, imageFit: "contain", imageAlign: "right" },
  ] });
  assert.ok(snapshot);
  assert.equal(snapshot.blocks[0].imageSrc, "data:image/jpeg;base64,SGVsbG8=");
  assert.equal(snapshot.blocks[0].imageAlt, "A sample");
  assert.equal(snapshot.blocks[0].imageWidth, 100);
  assert.equal(snapshot.blocks[0].imageFit, "contain");
  const unsafe = normalizeDocumentSnapshot({ blocks: [{ id: "img2", type: "image", text: "", imageSrc: "javascript:alert(1)" }] });
  assert.ok(unsafe);
  assert.equal(unsafe.blocks[0].imageSrc, undefined);
});


test("automatic pagination moves blocks to a new page before the content area overflows", () => {
  const blocks = Array.from({ length: 18 }, (_, index) => ({ id: `p${index}`, type: "paragraph" as const, text: "A long paragraph of text intended to occupy several lines. ".repeat(4) }));
  const pages = paginateDocumentBlocks(blocks, { pageHeight: 500, verticalPadding: 100, blockGap: 10 });
  assert.ok(pages.length > 1);
  assert.equal(pages.flat().length, blocks.length);
  assert.ok(pages.every((page) => page.length > 0));
});

test("explicit page breaks remain respected by automatic pagination", () => {
  const pages = paginateDocumentBlocks([
    { id: "a", type: "paragraph", text: "First" },
    { id: "pb", type: "pagebreak", text: "" },
    { id: "b", type: "paragraph", text: "Second" },
  ]);
  assert.equal(pages.length, 2);
  assert.equal(pages[0][0].id, "a");
  assert.equal(pages[1][0].id, "b");
});

test("page breaks at the beginning, end and consecutively do not create blank pages", () => {
  const paragraph = (id: string) => ({ id, type: "paragraph" as const, text: id });
  const pageBreak = (id: string) => ({ id, type: "pagebreak" as const, text: "" });

  const leading = paginateDocumentBlocks([pageBreak("leading"), paragraph("a")]);
  assert.equal(leading.length, 1);
  assert.deepEqual(leading[0].map((block) => block.id), ["a"]);

  const trailing = paginateDocumentBlocks([paragraph("a"), pageBreak("trailing")]);
  assert.equal(trailing.length, 1);
  assert.deepEqual(trailing[0].map((block) => block.id), ["a"]);

  const repeated = paginateDocumentBlocks([
    paragraph("a"), pageBreak("break-1"), pageBreak("break-2"), paragraph("b"),
  ]);
  assert.equal(repeated.length, 2);
  assert.deepEqual(repeated.map((page) => page.map((block) => block.id)), [["a"], ["b"]]);
});

test("explicit page-break blocks have no printable content height", () => {
  assert.equal(estimateDocumentBlockHeight({ id: "nested-break", type: "pagebreak", text: "" }), 0);
});

test("legacy nested page breaks do not add layout gaps or inflate container height", () => {
  const paragraph = { id: "content", type: "paragraph" as const, text: "A short paragraph" };
  const pageBreak = { id: "legacy-break", type: "pagebreak" as const, text: "" };
  const base = { id: "base-container", type: "container" as const, text: "", layout: { padding: 10, gap: 14 }, children: [paragraph] };
  const withNestedBreak = { ...base, id: "nested-container", children: [paragraph, pageBreak] };
  assert.equal(estimateDocumentBlockHeight(withNestedBreak), estimateDocumentBlockHeight(base));
});

test("legacy nested page breaks do not consume row or column slots", () => {
  const short = { id: "short", type: "paragraph" as const, text: "Short" };
  const tall = { id: "tall", type: "paragraph" as const, text: "Tall content ".repeat(30) };
  const pageBreak = { id: "legacy-break", type: "pagebreak" as const, text: "" };
  const rowBase = { id: "row-base", type: "row" as const, text: "", layout: { padding: 8, gap: 12 }, children: [short, tall] };
  const rowWithBreak = { ...rowBase, id: "row-with-break", children: [short, pageBreak, tall] };
  const columnsBase = { id: "columns-base", type: "columns" as const, text: "", layout: { padding: 8, gap: 12, columns: 2 }, children: [short, tall] };
  const columnsWithBreak = { ...columnsBase, id: "columns-with-break", children: [short, pageBreak, tall] };
  assert.equal(estimateDocumentBlockHeight(rowWithBreak), estimateDocumentBlockHeight(rowBase));
  assert.equal(estimateDocumentBlockHeight(columnsWithBreak), estimateDocumentBlockHeight(columnsBase));
});

test("block height estimates account for image, table and text content", () => {
  const paragraph = estimateDocumentBlockHeight({ id: "t", type: "paragraph", text: "Short" });
  const long = estimateDocumentBlockHeight({ id: "l", type: "paragraph", text: "Long content ".repeat(500) });
  const image = estimateDocumentBlockHeight({ id: "i", type: "image", text: "", imageCaption: "Caption" });
  const table = estimateDocumentBlockHeight({ id: "tb", type: "table", text: "A|B\n1|2\n3|4" });
  const dataTable = estimateDocumentBlockHeight({ id: "dt", type: "dataTable", text: "" });
  assert.ok(long > paragraph);
  assert.ok(image > paragraph);
  assert.equal(table, 90);
  assert.equal(dataTable, 264);
});

test("table height estimates account for wrapped cells instead of assuming a fixed row height", () => {
  const short = estimateDocumentBlockHeight({ id: "short-table", type: "table", text: "Name | Value\nA | 1\nB | 2" }, 600);
  const wrapped = estimateDocumentBlockHeight({ id: "wrapped-table", type: "table", text: `Name | Description\nA | ${"Long cell content ".repeat(12)}` }, 240);
  assert.ok(wrapped > short, "narrow columns and long cell content must increase the estimated height");
});

test("row layouts estimate parallel height rather than summing every child vertically", () => {
  const children = [
    { id: "row-a", type: "paragraph" as const, text: "Short" },
    { id: "row-b", type: "paragraph" as const, text: "Short" },
  ];
  const row = estimateDocumentBlockHeight({ id: "row", type: "row", text: "", layout: { padding: 10, gap: 12 }, children }, 748);
  const stacked = estimateDocumentBlockHeight({ id: "stack", type: "container", text: "", layout: { padding: 10, gap: 12 }, children }, 748);
  assert.ok(row < stacked, "horizontal row children should contribute the tallest child, not their sum");
});


test("dataset table blocks retain only safe, bounded column identifiers", () => {
  const snapshot = normalizeDocumentSnapshot({ blocks: [{ id: "dt1", type: "dataTable", text: "", dataColumns: ["c1", "c1", "", 12, "x".repeat(161), "c2"] }] });
  assert.ok(snapshot);
  assert.deepEqual(snapshot.blocks[0].dataColumns, ["c1", "c2"]);
});


test("nested layout blocks normalize child widgets and safe layout settings", () => {
  const snapshot = normalizeDocumentSnapshot({ blocks: [{ id: "c1", type: "container", text: "", layout: { padding: 24, background: "#ffffff", borderColor: "bad", radius: 12 }, children: [{ id: "p1", type: "paragraph", text: "Inside" }] }] });
  assert.ok(snapshot);
  assert.equal(snapshot.blocks[0].children?.[0].text, "Inside");
  assert.equal(snapshot.blocks[0].layout?.padding, 24);
  assert.equal(snapshot.blocks[0].layout?.background, "#ffffff");
  assert.equal(snapshot.blocks[0].layout?.borderColor, undefined);
});

test("nested layout flattening preserves child order for PDF flow", () => {
  const flat = flattenDocumentBlocks([{ id: "s", type: "section", text: "", children: [{ id: "a", type: "heading", text: "A" }, { id: "r", type: "row", text: "", children: [{ id: "b", type: "paragraph", text: "B" }] }] }]);
  assert.deepEqual(flat.map((block) => block.id), ["a", "b"]);
});


test("nested snapshot validation rejects duplicate IDs and excessive depth", () => {
  const duplicate = normalizeDocumentSnapshot({ blocks: [{ id: "root", type: "container", text: "", children: [{ id: "same", type: "paragraph", text: "A" }, { id: "same", type: "paragraph", text: "B" }] }] });
  assert.equal(duplicate, null);
  let deep: Record<string, unknown> = { id: "leaf", type: "paragraph", text: "Leaf" };
  for (let index = 0; index < 10; index++) deep = { id: `layout-${index}`, type: "container", text: "", children: [deep] };
  assert.equal(normalizeDocumentSnapshot({ blocks: [deep] }), null);
});

test("recursive helpers find, update and remove nested blocks immutably", () => {
  const tree = [{ id: "root", type: "container" as const, text: "", children: [{ id: "child", type: "section" as const, text: "", children: [{ id: "leaf", type: "paragraph" as const, text: "Before" }] }] }];
  assert.equal(findDocumentBlock(tree, "leaf")?.text, "Before");
  const updated = updateDocumentBlock(tree, "leaf", (block) => ({ ...block, text: "After" }));
  assert.equal(findDocumentBlock(updated, "leaf")?.text, "After");
  assert.equal(findDocumentBlock(tree, "leaf")?.text, "Before");
  const removed = removeDocumentBlock(updated, "leaf");
  assert.equal(findDocumentBlock(removed, "leaf"), undefined);
  assert.equal(findDocumentBlock(removed, "root")?.children?.[0].id, "child");
});


test("nested insertion and movement stay inside the original layout parent", () => {
  const tree = [{ id: "root", type: "container" as const, text: "", children: [{ id: "a", type: "paragraph" as const, text: "A" }, { id: "b", type: "paragraph" as const, text: "B" }] }];
  const inserted = insertAfterDocumentBlock(tree, "a", { id: "x", type: "paragraph", text: "X" });
  assert.deepEqual(findDocumentBlock(inserted, "root")?.children?.map((item) => item.id), ["a", "x", "b"]);
  const moved = moveDocumentBlock(inserted, "b", -1);
  assert.deepEqual(findDocumentBlock(moved, "root")?.children?.map((item) => item.id), ["a", "b", "x"]);
  assert.deepEqual(tree[0].children?.map((item) => item.id), ["a", "b"]);
});


test("nested layout and intrinsic image dimensions improve page height estimates", () => {
  const child = { id: "nested-text", type: "paragraph" as const, text: "A paragraph inside a layout. ".repeat(12), fontSize: 12 };
  const nested = { id: "nested-container", type: "container" as const, text: "", layout: { padding: 24, gap: 12 }, children: [child, { ...child, id: "nested-text-2" }] };
  const nestedHeight = estimateDocumentBlockHeight(nested, 748);
  const childrenHeight = estimateDocumentBlockHeight(child, 700) * 2;
  assert.ok(nestedHeight > childrenHeight);

  const wideImage = estimateDocumentBlockHeight({ id: "wide-image", type: "image", text: "", imageNaturalWidth: 1600, imageNaturalHeight: 900 }, 700);
  const portraitImage = estimateDocumentBlockHeight({ id: "portrait-image", type: "image", text: "", imageNaturalWidth: 900, imageNaturalHeight: 1600 }, 700);
  assert.ok(portraitImage > wideImage);
});

test("normalized image blocks retain bounded intrinsic dimensions", () => {
  const snapshot = normalizeDocumentSnapshot({ blocks: [{ id: "img", type: "image", text: "", imageNaturalWidth: 2400, imageNaturalHeight: 1600 }] });
  assert.ok(snapshot);
  assert.equal(snapshot.blocks[0].imageNaturalWidth, 2400);
  assert.equal(snapshot.blocks[0].imageNaturalHeight, 1600);
});


test("live dataset table pagination estimate follows the active row count", () => {
  const table = { id: "live-table", type: "dataTable" as const, text: "" };
  const shortPages = paginateDocumentBlocks([table], { pageHeight: 500, verticalPadding: 100, dataTableRows: 4 });
  const longPages = paginateDocumentBlocks([table], { pageHeight: 500, verticalPadding: 100, dataTableRows: 40 });
  assert.equal(shortPages.flat().length, 1);
  assert.ok(longPages.length > shortPages.length);
  assert.equal(longPages.flat().filter((block) => block.type === "dataTable").length, longPages.length);
  assert.ok(estimateDocumentBlockHeight(table, 748, 40) > estimateDocumentBlockHeight(table, 748, 4));
});

test("row layout estimates horizontal children by tallest column", () => {
  const row = { id: "row", type: "row" as const, text: "", layout: { padding: 0, gap: 0 }, children: [
    { id: "left", type: "paragraph" as const, text: "Short" },
    { id: "right", type: "paragraph" as const, text: "A much longer paragraph that wraps into several lines at the narrower row column width. ".repeat(4) },
  ] };
  const rowHeight = estimateDocumentBlockHeight(row, 748);
  const columnWidth = (748 - 12) / 2;
  const stackedHeight = row.children.reduce((sum, child) => sum + estimateDocumentBlockHeight(child, columnWidth), 0);
  assert.ok(rowHeight < stackedHeight);
});

// Rendering regression fixtures: deterministic page-flow expectations for the PDF Studio canvas.
test("rendering fixture: oversized portrait image is isolated from preceding text", () => {
  const intro = { id: "fixture-intro", type: "paragraph" as const, text: "Introductory text" };
  const portrait = { id: "fixture-portrait", type: "image" as const, text: "", imageNaturalWidth: 900, imageNaturalHeight: 1600 };
  const pages = paginateDocumentBlocks([intro, portrait], { pageHeight: 600, verticalPadding: 200, blockGap: 20, pageWidth: 400 });
  assert.equal(pages.length, 2);
  assert.deepEqual(pages.map((page) => page.map((block) => block.id)), [["fixture-intro"], ["fixture-portrait"]]);
});

test("rendering fixture: nested layout is moved as a unit when it cannot fit after preceding content", () => {
  const intro = { id: "fixture-before-layout", type: "paragraph" as const, text: "Intro" };
  const nested = {
    id: "fixture-nested-layout", type: "container" as const, text: "",
    layout: { padding: 24, gap: 16 },
    children: [
      { id: "fixture-child-a", type: "paragraph" as const, text: "A detailed paragraph. ".repeat(12) },
      { id: "fixture-child-b", type: "paragraph" as const, text: "Another detailed paragraph. ".repeat(12) },
    ],
  };
  const pages = paginateDocumentBlocks([intro, nested], { pageHeight: 520, verticalPadding: 180, blockGap: 20, pageWidth: 420 });
  assert.equal(pages.length, 2);
  assert.deepEqual(pages.map((page) => page.map((block) => block.id)), [["fixture-before-layout"], ["fixture-nested-layout"]]);
  assert.equal(pages[1]![0]!.children?.length, 2);
});

test("rendering fixture: automatic pagination never mutates source blocks or nested children", () => {
  const source = [{ id: "fixture-parent", type: "section" as const, text: "", children: [{ id: "fixture-child", type: "paragraph" as const, text: "Keep this content" }] }];
  const before = JSON.stringify(source);
  paginateDocumentBlocks(source, { pageHeight: 260, verticalPadding: 120, pageWidth: 360 });
  assert.equal(JSON.stringify(source), before);
});


test("live dataset table fragments cover every row once and repeat page headers structurally", () => {
  const table = { id: "fragmented-table", type: "dataTable" as const, text: "" };
  const pages = paginateDocumentBlocks([table], { pageHeight: 500, verticalPadding: 100, dataTableRows: 57, dataTableRowsPerPage: 10 });
  const fragments = pages.flat().filter((block) => block.type === "dataTable");
  assert.ok(fragments.length > 1);
  assert.equal(fragments[0].dataRowStart, 0);
  assert.equal(fragments.at(-1)?.dataRowEnd, 57);
  assert.deepEqual(fragments.map((block) => [block.dataRowStart, block.dataRowEnd]), fragments.map((block, index, all) => [index ? all[index - 1].dataRowEnd : 0, block.dataRowEnd]));
  assert.ok(fragments.every((block, index) => block.dataFragmentIndex === index && block.dataFragmentCount === fragments.length));
  const edgeCase = paginateDocumentBlocks([table], { pageHeight: 500, verticalPadding: 100, dataTableRows: 23, dataTableRowsPerPage: 22 }).flat().filter((block) => block.type === "dataTable");
  assert.equal(edgeCase.length, 2);
  assert.equal(edgeCase[1].dataRowStart, edgeCase[0].dataRowEnd);
});


test("dataset table row height estimates expand for wrapped cell content", () => {
  const rows = [
    { id: "short", cells: { name: "Tea", note: "OK" } },
    { id: "long", cells: { name: "A very long product description that needs wrapping across multiple lines", note: "Additional details" } },
  ];
  const heights = estimateDatasetTableRowHeights(rows, ["name", "note"], 260);
  assert.equal(heights.length, 2);
  assert.ok(heights[1] > heights[0], "long wrapped cells should reserve more vertical space");
});

test("dataset table row estimates use the shared canvas-to-PDF typography contract", () => {
  const rows = [
    { id: "one-line", cells: { value: "Short value" } },
    { id: "two-lines", cells: { value: "A value deliberately long enough to wrap across multiple lines in the available table column" } },
  ];
  const heights = estimateDatasetTableRowHeights(rows, ["value"], 260);
  assert.equal(heights[0], 28);
  assert.ok(heights[1] >= 42);
});

test("dataset row estimates can use PDF font metrics supplied by the renderer", () => {
  const rows = [{ id: "metric-row", cells: { name: "A short value", note: "A much longer value" } }];
  const calls: Array<{ text: string; width: number }> = [];
  const measured = estimateDatasetTableRowHeights(rows, ["name", "note"], 642.5, (text, width) => {
    calls.push({ text, width });
    return text.startsWith("A much") ? 3 : 1;
  });
  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => call.width > 0));
  assert.ok(measured[0] >= 42, "PDF-measured three-line cell should reserve three line boxes plus padding");
});

test("dataset row estimates safely fall back when PDF text metrics fail or return invalid values", () => {
  const rows = [
    { id: "fallback", cells: { value: "A deliberately long value that should wrap in the available column width" } },
  ];
  const baseline = estimateDatasetTableRowHeights(rows, ["value"], 220)[0];
  const invalidResults = [Number.NaN, Number.POSITIVE_INFINITY, 0, -3].map((invalid) =>
    estimateDatasetTableRowHeights(rows, ["value"], 220, () => invalid)[0],
  );
  const thrown = estimateDatasetTableRowHeights(rows, ["value"], 220, () => {
    throw new Error("PDF metrics unavailable");
  })[0];
  assert.ok(invalidResults.every((height) => height === baseline), "invalid metrics must use deterministic fallback estimates");
  assert.equal(thrown, baseline, "measurement exceptions must not abort pagination");
});

test("dataset row estimates respond to the selected column count and printable width", () => {
  const rows = [{ id: "r1", cells: { name: "A product with an exceptionally long descriptive name that must wrap across several lines in a narrow selected table column", note: "Short" } }];
  const twoColumns = estimateDatasetTableRowHeights(rows, ["name", "note"], 613)[0];
  const oneColumn = estimateDatasetTableRowHeights(rows, ["name"], 613)[0];
  const narrow = estimateDatasetTableRowHeights(rows, ["name", "note"], 320)[0];
  assert.ok(twoColumns > 28);
  assert.ok(oneColumn <= twoColumns, "a wider selected column should not wrap more than the same cell in a two-column table");
  assert.ok(narrow >= twoColumns, "a narrower printable width should not reduce estimated row height");
});

test("dataset table pagination uses measured row heights and never splits a row", () => {
  const table = { id: "measured-table", type: "dataTable" as const, text: "" };
  const pages = paginateDocumentBlocks([table], { pageHeight: 300, verticalPadding: 100, dataTableRows: 5, dataTableRowHeights: [28, 28, 90, 28, 28] });
  const fragments = pages.flat().filter((block) => block.type === "dataTable");
  assert.ok(fragments.length >= 2);
  assert.equal(fragments[0].dataRowStart, 0);
  assert.equal(fragments.at(-1)?.dataRowEnd, 5);
  for (let index = 1; index < fragments.length; index++) assert.equal(fragments[index].dataRowStart, fragments[index - 1].dataRowEnd);
});


test("live dataset PDF export selects only the rows represented by each page fragment", () => {
  const rows = Array.from({ length: 7 }, (_, index) => ({ id: `r${index}`, cells: { value: String(index) } }));
  assert.deepEqual(getDatasetTableFragmentRows(rows, { dataRowStart: 0, dataRowEnd: 3 }).map((row) => row.id), ["r0", "r1", "r2"]);
  assert.deepEqual(getDatasetTableFragmentRows(rows, { dataRowStart: 3, dataRowEnd: 7 }).map((row) => row.id), ["r3", "r4", "r5", "r6"]);
  assert.deepEqual(getDatasetTableFragmentRows(rows, {}), rows, "unfragmented tables retain all rows");
  assert.deepEqual(getDatasetTableFragmentRows(rows, { dataRowStart: 99, dataRowEnd: 120 }), []);
  assert.deepEqual(getDatasetTableFragmentRows(rows, { dataRowStart: -4, dataRowEnd: 2 }), rows.slice(0, 2));
  assert.deepEqual(getDatasetTableFragmentRange(rows.length, { dataRowStart: 99, dataRowEnd: 120 }), { start: 7, end: 7 });
  assert.deepEqual(getDatasetTableFragmentRange(2, { dataRowStart: 4, dataRowEnd: 8 }), { start: 2, end: 2 }, "stale fragments clamp after the source dataset shrinks");
  assert.deepEqual(getDatasetTableFragmentRange(rows.length, { dataRowStart: 3.9, dataRowEnd: 6.8 }), { start: 3, end: 6 });
  assert.deepEqual(getDatasetTableFragmentRange(rows.length, { dataRowStart: Number.NaN, dataRowEnd: Number.POSITIVE_INFINITY }), { start: 0, end: 7 });
});

test("ordinary table column width weights survive snapshot normalization with bounds", () => {
  const snapshot = normalizeDocumentSnapshot({ blocks: [{ id: "table-widths", type: "table", text: "A | B", tableColumnWidths: [2.5, 0, Number.POSITIVE_INFINITY, "wide"] }] });
  assert.ok(snapshot);
  assert.deepEqual(snapshot.blocks[0].tableColumnWidths, [2.5, 0.25, 1, 1]);
});


test("ordinary table height estimation follows configured column proportions", () => {
  const narrowDescription = estimateDocumentBlockHeight({ id: "wide-first", type: "table", text: "Description | Qty\nA very long description that needs wrapping | 1", tableColumnWidths: [3, 1] }, 400);
  const narrowDescriptionColumn = estimateDocumentBlockHeight({ id: "narrow-first", type: "table", text: "Description | Qty\nA very long description that needs wrapping | 1", tableColumnWidths: [0.25, 4] }, 400);
  assert.ok(narrowDescriptionColumn > narrowDescription);
});


test("ordinary table header and row styling normalize safely", () => {
  const snapshot = normalizeDocumentSnapshot({ blocks: [{ id: "styled-table", type: "table", text: "Name | Qty\nTea | 4", tableHasHeader: false, tableHeaderFill: "#123abc", tableHeaderTextColor: "invalid", tableStripedRows: false }] });
  assert.ok(snapshot);
  assert.equal(snapshot.blocks[0].tableHasHeader, false);
  assert.equal(snapshot.blocks[0].tableHeaderFill, "#123abc");
  assert.equal(snapshot.blocks[0].tableHeaderTextColor, undefined);
  assert.equal(snapshot.blocks[0].tableStripedRows, false);
});

test("legacy ordinary tables retain repeating header and striped-row defaults", () => {
  const snapshot = normalizeDocumentSnapshot({ blocks: [{ id: "legacy-table", type: "table", text: "Name | Qty\nTea | 4" }] });
  assert.ok(snapshot);
  assert.equal(snapshot.blocks[0].tableHasHeader, undefined);
  assert.equal(snapshot.blocks[0].tableStripedRows, undefined);
});


test("ordinary table cell layout and border settings are bounded and validated", () => {
  const snapshot = normalizeDocumentSnapshot({ blocks: [{ id: "table-layout", type: "table", text: "A | B\n1 | 2", tableCellPadding: 99, tableVerticalAlign: "middle", tableBorderColor: "#abcdef", tableBorderWidth: -3 }] });
  assert.ok(snapshot);
  assert.equal(snapshot.blocks[0].tableCellPadding, 16);
  assert.equal(snapshot.blocks[0].tableVerticalAlign, "middle");
  assert.equal(snapshot.blocks[0].tableBorderColor, "#abcdef");
  assert.equal(snapshot.blocks[0].tableBorderWidth, 0);
});

test("ordinary table cell layout rejects invalid values and preserves legacy defaults", () => {
  const snapshot = normalizeDocumentSnapshot({ blocks: [{ id: "table-layout-invalid", type: "table", text: "A | B", tableCellPadding: 1, tableVerticalAlign: "center", tableBorderColor: "red", tableBorderWidth: 8 }] });
  assert.ok(snapshot);
  assert.equal(snapshot.blocks[0].tableCellPadding, 2);
  assert.equal(snapshot.blocks[0].tableVerticalAlign, undefined);
  assert.equal(snapshot.blocks[0].tableBorderColor, undefined);
  assert.equal(snapshot.blocks[0].tableBorderWidth, 4);
});


test("ordinary tables validate the long-row pagination preference", () => {
  const enabled = normalizeDocumentSnapshot({ blocks: [{ id: "split-row", type: "table", text: "A\n" + "long ".repeat(200), tableAllowRowSplit: true }] });
  assert.ok(enabled);
  assert.equal(enabled.blocks[0].tableAllowRowSplit, true);
  const disabled = normalizeDocumentSnapshot({ blocks: [{ id: "keep-row", type: "table", text: "A\nB", tableAllowRowSplit: false }] });
  assert.ok(disabled);
  assert.equal(disabled.blocks[0].tableAllowRowSplit, false);
  const invalid = normalizeDocumentSnapshot({ blocks: [{ id: "invalid-row", type: "table", text: "A\nB", tableAllowRowSplit: "yes" }] });
  assert.ok(invalid);
  assert.equal(invalid.blocks[0].tableAllowRowSplit, undefined);
});


test("ordinary table horizontal pagination preferences normalize safely", () => {
  const enabled = normalizeDocumentSnapshot({ blocks: [{ id: "wide-table", type: "table", text: "ID | A | B", tableHorizontalPageBreak: true, tableRepeatFirstColumn: true }] });
  assert.equal(enabled?.blocks[0].tableHorizontalPageBreak, true);
  assert.equal(enabled?.blocks[0].tableRepeatFirstColumn, true);
  const disabled = normalizeDocumentSnapshot({ blocks: [{ id: "normal-table", type: "table", text: "A | B", tableHorizontalPageBreak: false, tableRepeatFirstColumn: false }] });
  assert.equal(disabled?.blocks[0].tableHorizontalPageBreak, false);
  assert.equal(disabled?.blocks[0].tableRepeatFirstColumn, false);
  const invalid = normalizeDocumentSnapshot({ blocks: [{ id: "invalid-wide", type: "table", text: "A | B", tableHorizontalPageBreak: "yes", tableRepeatFirstColumn: 1 }] });
  assert.equal(invalid?.blocks[0].tableHorizontalPageBreak, undefined);
  assert.equal(invalid?.blocks[0].tableRepeatFirstColumn, undefined);
});

test("page setup normalizes paper, orientation, margins and custom geometry", async () => {
  const { DEFAULT_PAGE_SETUP, normalizePageSetup, getPageDimensionsMm, mmToCssPx, mmToPdfPt, resolvePageVariables } = await import("./document-model.ts");
  assert.deepEqual(getPageDimensionsMm(DEFAULT_PAGE_SETUP), { width: 210, height: 297 });
  assert.deepEqual(getPageDimensionsMm(normalizePageSetup({ paper: "a4", orientation: "landscape" })), { width: 297, height: 210 });
  const custom = normalizePageSetup({ paper: "custom", customWidthMm: 300, customHeightMm: 200, orientation: "landscape", marginsMm: { top: -10, left: 22, right: 101, bottom: 15 }, bleedMm: 99 });
  assert.deepEqual(getPageDimensionsMm(custom), { width: 200, height: 300 });
  assert.deepEqual(custom.marginsMm, { top: 0, right: 100, bottom: 15, left: 22 });
  assert.equal(custom.bleedMm, 20);
  assert.equal(mmToCssPx(25.4), 96);
  assert.equal(mmToPdfPt(25.4), 72);
  assert.equal(resolvePageVariables("Page {{page_number}} of {{total_pages}}", 2, 8), "Page 2 of 8");
});

test("document snapshot preserves normalized page setup and legacy snapshots get defaults", () => {
  const legacy = normalizeDocumentSnapshot({ blocks: [{ id: "legacy-page", type: "paragraph", text: "Hello" }] });
  assert.equal(legacy?.pageSetup.paper, "a4");
  const custom = normalizeDocumentSnapshot({ pageSetup: { paper: "letter", orientation: "landscape", showGrid: true }, blocks: [{ id: "custom-page", type: "paragraph", text: "Hello" }] });
  assert.equal(custom?.pageSetup.paper, "letter");
  assert.equal(custom?.pageSetup.orientation, "landscape");
  assert.equal(custom?.pageSetup.showGrid, true);
});


test("document snapshots preserve validated cover settings", () => {
  const snapshot = normalizeDocumentSnapshot({ version: 2, title: "Cover test", blocks: [{ id: "p1", type: "paragraph", text: "Body" }], cover: { subtitle: "Summary", date: "2026", accentColor: "#123456", logoPlacement: "right" } });
  assert.equal(snapshot?.cover?.subtitle, "Summary");
  assert.equal(snapshot?.cover?.accentColor, "#123456");
  assert.equal(snapshot?.cover?.logoPlacement, "right");
});

test("document snapshots reject unsafe cover accent colours", () => {
  const snapshot = normalizeDocumentSnapshot({ version: 2, title: "Cover test", blocks: [{ id: "p1", type: "paragraph", text: "Body" }], cover: { accentColor: "url(javascript:alert(1))" } });
  assert.equal(snapshot?.cover?.accentColor, "#2e75ff");
});

test("manual page operations preserve content and create unique nested block IDs", () => {
  const a = { id: "a", type: "paragraph" as const, text: "A" };
  const b = { id: "b", type: "paragraph" as const, text: "B", children: [{ id: "b-child", type: "heading" as const, text: "Nested" }] };
  const source = [a, { id: "break-1", type: "pagebreak" as const, text: "" }, b];
  const inserted = insertDocumentPage(source, 1);
  assert.equal(splitDocumentPages(inserted).length, 3);
  assert.deepEqual(splitDocumentPages(inserted).map((page) => page.map((block) => block.text)), [["A"], [], ["B"]]);
  const duplicated = duplicateDocumentPage(source, 1);
  const duplicatePage = splitDocumentPages(duplicated)[2];
  assert.equal(duplicatePage[0].text, "B");
  assert.notEqual(duplicatePage[0].id, "b");
  assert.notEqual(duplicatePage[0].children?.[0].id, "b-child");
  const moved = moveDocumentPage(source, 0, 1);
  assert.deepEqual(splitDocumentPages(moved).map((page) => page.map((block) => block.text)), [["B"], ["A"]]);
  assert.deepEqual(splitDocumentPages(deleteDocumentPage(source, 0)).map((page) => page.map((block) => block.text)), [["B"]]);
  assert.equal(splitDocumentPages(deleteDocumentPage([a], 0)).length, 1);
});

test("manual page insertion is bounded at 100 pages and handles invalid indexes safely", () => {
  const initial = [{ id: "first", type: "paragraph" as const, text: "First" }];
  let pages: import("./document-model.ts").DocumentBlock[] = initial;
  for (let index = 1; index < 100; index++) pages = insertDocumentPage(pages, index);
  assert.equal(splitDocumentPages(pages).length, 100);
  const rejected = insertDocumentPage(pages, 100);
  assert.equal(rejected, pages, "insertion at the page limit must be a no-op");
  const invalidIndex = insertDocumentPage(initial, Number.NaN);
  assert.equal(splitDocumentPages(invalidIndex).length, 2);
});

test("explicit trailing page breaks retain an intentionally empty physical page", () => {
  const blocks = [{ id: "only", type: "paragraph" as const, text: "Content" }, { id: "end", type: "pagebreak" as const, text: "", keepEmptyPage: true }];
  const pages = paginateDocumentBlocks(blocks, { pageHeight: 1000, verticalPadding: 100 });
  assert.equal(pages.length, 2);
  assert.equal(pages[1].length, 0);
});

test("managed empty-page boundary survives snapshot save and restore", () => {
  const snapshot = normalizeDocumentSnapshot({ blocks: [
    { id: "body", type: "paragraph", text: "Body" },
    { id: "managed-break", type: "pagebreak", text: "", keepEmptyPage: true },
  ] });
  assert.ok(snapshot);
  assert.equal(snapshot.blocks[1].keepEmptyPage, true);
  assert.equal(paginateDocumentBlocks(snapshot.blocks, { pageHeight: 1000, verticalPadding: 100 }).length, 2);
});


test("explicit page records have stable boundary identities and exact block membership", () => {
  const blocks = [
    { id: "a", type: "paragraph" as const, text: "A" },
    { id: "pb-1", type: "pagebreak" as const, text: "", keepEmptyPage: true },
    { id: "b", type: "paragraph" as const, text: "B" },
    { id: "pb-2", type: "pagebreak" as const, text: "", keepEmptyPage: true },
  ];
  const pages = createDocumentPageRecords(blocks);
  assert.deepEqual(pages, [
    { id: "page:first", boundaryBlockId: null, blockIds: ["a"] },
    { id: "page:pb-1", boundaryBlockId: "pb-1", blockIds: ["b"] },
    { id: "page:pb-2", boundaryBlockId: "pb-2", blockIds: [] },
  ]);
  const snapshot = normalizeDocumentSnapshot({ title: "Page records", blocks, pages, selected: "a" });
  assert.deepEqual(snapshot?.pages, pages);
  const stale = normalizeDocumentSnapshot({ title: "Page records", blocks, pages: [{ id: "fake", boundaryBlockId: null, blockIds: [] }], selected: "a" });
  assert.deepEqual(stale?.pages, pages);
});


test("absolute block placement is bounded to printable page dimensions", () => {
  assert.deepEqual(clampBlockPosition({ xMm: 999, yMm: -4, widthMm: 80, heightMm: 40 }, { widthMm: 174, heightMm: 261 }), { xMm: 94, yMm: 0, widthMm: 80, heightMm: 40 });
});

test("grid snapping rounds physical coordinates and clamps after snapping", () => {
  assert.deepEqual(snapBlockPosition({ xMm: 13, yMm: 17 }, 5, { widthMm: 100, heightMm: 100 }), { xMm: 15, yMm: 15 });
  assert.deepEqual(snapBlockPosition({ xMm: 99, yMm: 99, widthMm: 20 }, 5, { widthMm: 100, heightMm: 100 }), { xMm: 80, yMm: 95, widthMm: 20 });
});

test("snapshot normalization preserves safe absolute placement and rejects invalid modes", () => {
  const snapshot = normalizeDocumentSnapshot({ blocks: [{ id: "p", type: "paragraph", text: "Placed", position: { mode: "absolute", xMm: 24, yMm: 35, zIndex: 4 } }] });
  assert.deepEqual(snapshot?.blocks[0].position, { mode: "absolute", xMm: 24, yMm: 35, zIndex: 4 });
  const invalid = normalizeDocumentSnapshot({ blocks: [{ id: "p", type: "paragraph", text: "Placed", position: { mode: "fixed", xMm: 24, yMm: 35 } }] });
  assert.equal(invalid?.blocks[0].position, undefined);
});


test("canonical page entities round-trip legacy explicit pages without changing block identities", () => {
  const legacy = [
    { id: "title-a", type: "title" as const, text: "First" },
    { id: "boundary-a", type: "pagebreak" as const, text: "", keepEmptyPage: true },
    { id: "container-a", type: "container" as const, text: "", children: [{ id: "nested-a", type: "paragraph" as const, text: "Nested" }] },
    { id: "boundary-b", type: "pagebreak" as const, text: "", keepEmptyPage: true },
  ];
  const entities = documentPageEntitiesFromBlocks(legacy);
  assert.deepEqual(entities.map((page) => page.id), ["page:first", "page:boundary-a", "page:boundary-b"]);
  assert.deepEqual(entities.map((page) => page.blocks.map((block) => block.id)), [["title-a"], ["container-a"], []]);
  const rebuilt = documentBlocksFromPageEntities(entities);
  assert.deepEqual(rebuilt.map((block) => block.id), legacy.map((block) => block.id));
  assert.deepEqual(rebuilt, legacy);
});

test("v3 snapshots treat canonical page entities as authoritative over stale compatibility blocks", () => {
  const snapshot = normalizeDocumentSnapshot({
    version: 3, title: "Canonical", selected: "good", pageSetup: {}, savedAt: 10,
    blocks: [{ id: "stale", type: "paragraph", text: "Do not restore" }],
    pageEntities: [
      { id: "page:first", boundaryBlockId: null, blocks: [{ id: "good", type: "paragraph", text: "Restored" }] },
      { id: "page:pb-good", boundaryBlockId: "pb-good", blocks: [] },
    ],
  });
  assert.ok(snapshot);
  assert.equal(snapshot.version, 3);
  assert.deepEqual(snapshot.blocks.map((block) => block.id), ["good", "pb-good"]);
  assert.equal(snapshot.pageEntities.length, 2);
  assert.equal(snapshot.pageEntities[1].blocks.length, 0);
});

test("legacy v2 snapshots migrate to canonical page entities", () => {
  const snapshot = normalizeDocumentSnapshot({
    version: 2, title: "Legacy", blocks: [
      { id: "legacy-a", type: "paragraph", text: "A" },
      { id: "legacy-break", type: "pagebreak", text: "" },
      { id: "legacy-b", type: "paragraph", text: "B" },
    ],
  });
  assert.ok(snapshot);
  assert.equal(snapshot.version, 3);
  assert.deepEqual(snapshot.pageEntities.map((page) => page.id), ["page:first", "page:legacy-break"]);
  assert.deepEqual(snapshot.pageEntities.map((page) => page.blocks.map((block) => block.id)), [["legacy-a"], ["legacy-b"]]);
});


test("malformed v3 canonical pages are rejected instead of restoring stale compatibility blocks", () => {
  const snapshot = normalizeDocumentSnapshot({
    version: 3, blocks: [{ id: "stale", type: "paragraph", text: "Stale" }],
    pageEntities: [{ id: "wrong-page-id", boundaryBlockId: null, blocks: [] }],
  });
  assert.equal(snapshot, null);
});


test("canonical page operations preserve content IDs and stable unaffected boundaries", () => {
  const original = [
    { id: "a", type: "paragraph" as const, text: "A" },
    { id: "pb-b", type: "pagebreak" as const, text: "", keepEmptyPage: true },
    { id: "b", type: "paragraph" as const, text: "B" },
    { id: "pb-c", type: "pagebreak" as const, text: "", keepEmptyPage: true },
    { id: "c", type: "paragraph" as const, text: "C" },
  ];
  const entities = documentPageEntitiesFromBlocks(original);
  const inserted = insertPageEntity(entities, 1, [{ id: "new", type: "paragraph", text: "New" }]);
  assert.deepEqual(inserted[0].blocks.map((block) => block.id), ["a"]);
  assert.deepEqual(inserted[2].blocks.map((block) => block.id), ["b"]);
  assert.equal(inserted[2].boundaryBlockId, "pb-b");
  const moved = movePageEntity(entities, 2, 1);
  assert.deepEqual(moved.map((page) => page.blocks.map((block) => block.id)), [["a"], ["c"], ["b"]]);
  assert.deepEqual(documentPageEntitiesFromBlocks(documentBlocksFromPageEntities(moved)).map((page) => page.blocks.map((block) => block.id)), [["a"], ["c"], ["b"]]);
});

test("canonical page duplicate, delete and cross-page block move preserve valid page structure", () => {
  const entities = documentPageEntitiesFromBlocks([
    { id: "one", type: "paragraph", text: "One" },
    { id: "break", type: "pagebreak", text: "", keepEmptyPage: true },
    { id: "two", type: "paragraph", text: "Two" },
  ]);
  const duplicated = duplicatePageEntity(entities, 0);
  assert.equal(duplicated.length, 3);
  assert.notEqual(duplicated[1].blocks[0].id, "one");
  assert.equal(duplicated[2].boundaryBlockId, "break");
  const moved = moveBlockBetweenPageEntities(entities, "one", 0, 1, 0);
  assert.deepEqual(moved.map((page) => page.blocks.map((block) => block.id)), [[], ["one", "two"]]);
  const deleted = deletePageEntity(moved, 0);
  assert.equal(deleted.length, 1);
  assert.equal(deleted[0].id, "page:first");
  assert.equal(deleted[0].boundaryBlockId, null);
});


test("absolute-position blocks do not consume flow pagination height", () => {
  const positioned = { id: "floating", type: "paragraph" as const, text: "Floating note", position: { mode: "absolute" as const, xMm: 12, yMm: 18 } };
  const flow = { id: "flow", type: "paragraph" as const, text: "Flow content".repeat(80) };
  const pages = paginateDocumentBlocks([positioned, flow], { pageHeight: 260, verticalPadding: 120, blockGap: 0 });
  assert.equal(pages[0][0].id, "floating");
  assert.equal(pages.flat().filter((block) => block.id === "floating").length, 1);
  assert.equal(supportsAbsoluteBlockPosition("paragraph"), true);
  assert.equal(supportsAbsoluteBlockPosition("dataTable"), false);
  assert.equal(supportsAbsoluteBlockPosition("container"), false);
});

test("normalization downgrades unsupported absolute multi-page blocks to flow", () => {
  const snapshot = normalizeDocumentSnapshot({ blocks: [{ id: "table-abs", type: "table", text: "A | B\n1 | 2", position: { mode: "absolute", xMm: 10, yMm: 10 } }] });
  assert.ok(snapshot);
  assert.equal(snapshot.blocks[0].position, undefined);
});


test("printable page geometry is shared and reserves enabled header and footer regions", () => {
  const setup = {
    paper: "a4", orientation: "portrait", customWidthMm: 210, customHeightMm: 297,
    marginsMm: { top: 15, right: 12, bottom: 18, left: 10 }, bleedMm: 0,
    showMargins: true, showBleed: false, showGrid: false, gridMm: 5, snapToGrid: false,
    header: { enabled: true, text: "Header", heightMm: 12, showOnFirstPage: true },
    footer: { enabled: true, text: "Footer", heightMm: 9, showOnFirstPage: true },
  } as const;
  const rect = getPrintablePageRectMm(setup as never, { width: 210, height: 297 });
  assert.deepEqual(rect, { x: 10, y: 27, width: 188, height: 243, right: 198, bottom: 270 });
});

test("disabled page furniture does not reduce the printable rectangle", () => {
  const setup = {
    marginsMm: { top: 15, right: 12, bottom: 18, left: 10 },
    header: { enabled: false, heightMm: 12 }, footer: { enabled: false, heightMm: 9 },
  } as never;
  const rect = getPrintablePageRectMm(setup, { width: 210, height: 297 });
  assert.deepEqual(rect, { x: 10, y: 15, width: 188, height: 264, right: 198, bottom: 279 });
});
