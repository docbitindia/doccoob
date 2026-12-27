import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  applyPreparation,
  defaultPreparation,
  findDuplicateGroups,
  formatPhoneDigits,
  modeValue,
  normalizePreparation,
  phoneDigits,
  phoneOperationColumns,
  standardizePhoneValue,
  selectKeptRows,
  textSimilarity,
  cleanTextValue,
  titleCase,
} from "./cleaning.ts";
import { defaultMissingDetection, isMissingCell, missingValueCounts, rowsWithMissingCount } from "./missing.ts";
import { buildDatasetFromMatrix } from "./table.ts";
import type { Column, DataRow } from "./types.ts";

const format = { decimals: 2, thousands: true, decimal: "dot" as const, currency: "", percent: "none" as const, negative: "minus" as const, datePattern: "iso" as const, dateCustom: "", textCase: "none" as const, textTrim: false, boolStyle: "text" as const, boolTrue: "Yes", boolFalse: "No", urlStyle: "full" as const };
function col(id: string, name: string, type: Column["type"]): Column {
  return { id, name, sourceName: name, type, typeLocked: true, included: true, align: "left", width: 120, emptyDisplay: "", format };
}
function row(id: string, cells: Record<string, string | number | boolean | null>): DataRow {
  return { id, cells, structural: false };
}

describe("missing-value detection", () => {
  const detection = defaultMissingDetection();

  it("treats blank, whitespace and standard markers as missing", () => {
    assert.equal(isMissingCell(null, detection), true);
    assert.equal(isMissingCell("", detection), true);
    assert.equal(isMissingCell("   ", detection), true);
    assert.equal(isMissingCell("N/A", detection), true);
    assert.equal(isMissingCell("NULL", detection), true);
    assert.equal(isMissingCell("#N/A", detection), true);
  });

  it("never treats zero, false or ordinary hyphens as missing", () => {
    assert.equal(isMissingCell(0, detection), false);
    assert.equal(isMissingCell(false, detection), false);
    assert.equal(isMissingCell("-", detection), false);
    assert.equal(isMissingCell("no", detection), false);
  });

  it("honors custom markers exactly", () => {
    const custom = { useStandardMarkers: false, customMarkers: ["TBD", "—"] };
    assert.equal(isMissingCell("TBD", custom), true);
    assert.equal(isMissingCell("tbd", custom), false, "markers are case-sensitive");
    assert.equal(isMissingCell("—", custom), true);
    assert.equal(isMissingCell("N/A", custom), false, "standard markers can be disabled");
  });

  it("counts per column and per row", () => {
    const columns = [col("a", "A", "text"), col("b", "B", "text")];
    const rows = [
      row("r1", { a: "x", b: null }),
      row("r2", { a: "", b: "  " }),
      row("r3", { a: "N/A", b: "y" }),
    ];
    assert.deepEqual(missingValueCounts(rows, columns, detection), { a: 2, b: 2 });
    assert.equal(rowsWithMissingCount(rows, columns, detection), 3);
  });
});

describe("text cleaning", () => {
  it("trims, collapses whitespace and applies case modes deterministically", () => {
    const text = { trim: true, collapseSpaces: true, caseMode: "none" as const, columnIds: [] };
    assert.equal(cleanTextValue("  Asha   Khan  ", text).value, "Asha Khan");
    assert.equal(cleanTextValue("no-change", text).trimmed, false);
    assert.equal(cleanTextValue("hello World", { ...text, caseMode: "upper" }).value, "HELLO WORLD");
    assert.equal(cleanTextValue("HELLO World", { ...text, caseMode: "lower" }).value, "hello world");
    assert.equal(cleanTextValue("hello world again", { ...text, caseMode: "title" }).value, "Hello World Again");
    assert.equal(titleCase("stay-hyphen title"), "Stay-Hyphen Title");
  });

  it("title case preserves small words' inner punctuation without breaking identifiers", () => {
    const text = { trim: false, collapseSpaces: false, caseMode: "title" as const, columnIds: [] };
    assert.equal(cleanTextValue("ID-123 keep", text).value, "Id-123 Keep");
  });
});

describe("date normalization with explicit order", () => {
  it("normalizes recognizable dates and respects the configured order", () => {
    const columns = [col("d", "Date", "date")];
    const rows = [row("r1", { d: "03/04/2026" }), row("r2", { d: "2026-12-01" }), row("r3", { d: "not a date" })];
    const dmy = defaultPreparation();
    dmy.dates.normalize = true;
    dmy.dates.order = "dmy";
    const dmyResult = applyPreparation(rows, columns, dmy);
    assert.equal(dmyResult.rows[0]?.cells.d, "2026-04-03");
    assert.equal(dmyResult.stats.normalizedDates, 1);
    assert.equal(dmyResult.rows[2]?.cells.d, "not a date", "invalid dates are preserved");
    const mdy = defaultPreparation();
    mdy.dates.normalize = true;
    mdy.dates.order = "mdy";
    const mdyResult = applyPreparation(rows, columns, mdy);
    assert.equal(mdyResult.rows[0]?.cells.d, "2026-03-04");
  });
});

describe("phone standardization", () => {
  it("recognizes phone-shaped values only", () => {
    assert.equal(phoneDigits("98765 43210"), "9876543210");
    assert.equal(phoneDigits("+91 98765 43210"), "+919876543210");
    assert.equal(phoneDigits("(011) 2345-678"), "0112345678");
    assert.equal(phoneDigits("Order 123456"), null);
    assert.equal(phoneDigits("12345"), null, "too short");
    assert.equal(phoneDigits("1234567890123456"), null, "too long");
  });

  it("reformats without inventing country codes", () => {
    assert.equal(formatPhoneDigits("9876543210", "compact"), "9876543210");
    assert.equal(formatPhoneDigits("9876543210", "spaced"), "98765 43210");
    assert.equal(formatPhoneDigits("+919876543210", "spaced"), "+919876543210");
    assert.equal(formatPhoneDigits("+919876543210", "compact"), "+919876543210");
    // Leading zeros are preserved — no numeric coercion.
    assert.equal(formatPhoneDigits("0123456789", "compact"), "0123456789");
  });

  it("preserves extensions, international grouping and leading zeros", () => {
    assert.equal(standardizePhoneValue("+44 (20) 7946-0958 ext. 0042", "compact"), "+442079460958 ext. 0042");
    assert.equal(standardizePhoneValue("+44 (20) 7946-0958 x0042", "spaced"), "+44 20 7946 0958 ext. 0042");
    assert.equal(standardizePhoneValue("0123456789", "spaced"), "01234 56789");
    assert.equal(standardizePhoneValue("2026-09-01", "compact"), null);
    assert.equal(standardizePhoneValue("123(4567890", "compact"), null);
    assert.equal(standardizePhoneValue("123+4567890", "compact"), null);
    assert.equal(standardizePhoneValue("0000000000", "compact"), null);
    assert.equal(standardizePhoneValue("+44 (0)20 7946 0958", "compact"), null, "optional trunk prefixes need review");
  });

  it("defaults to phone-named columns and permits explicit scope", () => {
    const columns = [col("p", "Mobile Number", "number"), col("id", "Order ID", "text"), col("t", "Other", "text")];
    const config = defaultPreparation();
    const rows = [row("r", { p: 9876543210, id: "1234567890", t: "0123456789" })];
    assert.equal(applyPreparation(rows, columns, config).rows[0]?.cells.p, 9876543210, "disabled phone cleaning leaves values untouched");
    config.phones.enabled = true;
    assert.deepEqual(phoneOperationColumns(columns, config).map((column) => column.id), ["p"]);
    const result = applyPreparation(rows, columns, config);
    assert.equal(result.rows[0]?.cells.p, "9876543210");
    assert.equal(result.rows[0]?.cells.id, "1234567890");
    config.phones.columnIds = ["t"];
    config.phones.style = "spaced";
    assert.equal(applyPreparation(rows, columns, config).rows[0]?.cells.t, "01234 56789");
  });
});

describe("missing-value strategies", () => {
  const columns = [col("num", "Score", "number"), col("txt", "Status", "text")];
  const rows = () => [
    row("r1", { num: 10, txt: "open" }),
    row("r2", { num: null, txt: null }),
    row("r3", { num: 30, txt: null }),
    row("r4", { num: null, txt: "closed" }),
  ];

  it("fills numeric columns with mean, median and zero", () => {
    const meanConfig = defaultPreparation();
    meanConfig.missing.fills["num"] = { strategy: "mean" };
    const meanResult = applyPreparation(rows(), columns, meanConfig);
    assert.equal(meanResult.rows[1]?.cells.num, 20);
    assert.equal(meanResult.stats.filledMissing, 2);

    const medianConfig = defaultPreparation();
    medianConfig.missing.fills["num"] = { strategy: "median" };
    assert.equal(applyPreparation(rows(), columns, medianConfig).rows[1]?.cells.num, 20);

    const zeroConfig = defaultPreparation();
    zeroConfig.missing.fills["num"] = { strategy: "zero" };
    assert.equal(applyPreparation(rows(), columns, zeroConfig).rows[1]?.cells.num, 0);
  });

  it("refuses mean/median on text columns and leaves them unchanged", () => {
    const config = defaultPreparation();
    config.missing.fills["txt"] = { strategy: "mean" };
    const result = applyPreparation(rows(), columns, config);
    assert.equal(result.stats.filledMissing, 0);
    assert.equal(result.rows[1]?.cells.txt, null);
    assert.ok(result.rows.every((r) => r.cells.txt === null || r.cells.txt === "open" || r.cells.txt === "closed"));
  });

  it("breaks mode ties deterministically (smallest value wins)", () => {
    const tieColumns = [col("s", "S", "text")];
    const tieRows = [
      row("r1", { s: "beta" }),
      row("r2", { s: "alpha" }),
      row("r3", { s: null }),
    ];
    assert.equal(modeValue(tieRows, tieColumns[0]!, defaultMissingDetection()), "alpha");
    const numeric = [col("n", "N", "number")];
    assert.equal(modeValue([row("a", { n: 5 }), row("b", { n: 3 }), row("c", { n: null })], numeric[0]!), 3);
  });

  it("forward and backward fill respect record order", () => {
    const forward = defaultPreparation();
    forward.missing.fills["txt"] = { strategy: "forward_fill" };
    const forwardResult = applyPreparation(rows(), columns, forward);
    assert.equal(forwardResult.rows[1]?.cells.txt, "open", "carries the value above");
    assert.equal(forwardResult.rows[2]?.cells.txt, "open", "carries across consecutive blanks");
    assert.equal(forwardResult.rows[3]?.cells.txt, "closed", "real values are untouched");

    const backward = defaultPreparation();
    backward.missing.fills["txt"] = { strategy: "backward_fill" };
    const backwardResult = applyPreparation(rows(), columns, backward);
    assert.equal(backwardResult.rows[1]?.cells.txt, "closed", "carries the value below");
    assert.equal(backwardResult.rows[2]?.cells.txt, "closed");
    assert.equal(backwardResult.rows[3]?.cells.txt, "closed", "real values are untouched");
    assert.equal(backwardResult.rows[0]?.cells.txt, "open", "real values are untouched");
  });

  it("remove_rows deletes affected records and reports them", () => {
    const config = defaultPreparation();
    config.missing.fills["num"] = { strategy: "remove_rows" };
    const result = applyPreparation(rows(), columns, config);
    assert.equal(result.rows.length, 2);
    assert.equal(result.stats.rowsRemovedForMissing, 2);
    assert.deepEqual(result.removedRowIds.sort(), ["r2", "r4"]);
  });

  it("custom values are used verbatim and markers count as missing", () => {
    const config = defaultPreparation();
    const markerRows = [row("r1", { txt: "N/A" }), row("r2", { txt: "real" })];
    config.missing.fills["txt"] = { strategy: "custom", value: "unknown" };
    const result = applyPreparation(markerRows, columns, config);
    assert.equal(result.rows[0]?.cells.txt, "unknown");
    assert.equal(result.rows[1]?.cells.txt, "real");
  });

  it("never converts zero or false cells into missing values", () => {
    const columns2 = [col("n", "N", "number")];
    const config = defaultPreparation();
    config.missing.fills["n"] = { strategy: "custom", value: 99 };
    const result = applyPreparation([row("r1", { n: 0 }), row("r2", { n: null })], columns2, config);
    assert.equal(result.rows[0]?.cells.n, 0, "zero is a legitimate value");
    assert.equal(result.rows[1]?.cells.n, 99);
  });
});

describe("duplicate detection and removal", () => {
  const columns = [col("name", "Name", "text"), col("phone", "Phone", "text"), col("city", "City", "text")];
  const dupRows = () => [
    row("r1", { name: "Asha", phone: "9999", city: "Srinagar" }),
    row("r2", { name: "Asha", phone: "9999", city: "Delhi" }),
    row("r3", { name: "Bilal", phone: "8888", city: "Srinagar" }),
    row("r4", { name: " bilal ", phone: "8888", city: "Srinagar" }),
  ];

  it("exact mode matches only identical records (case-sensitive, whitespace-normalized)", () => {
    const config = defaultPreparation();
    config.duplicates.mode = "exact";
    config.duplicates.keep = "first";
    const result = applyPreparation(dupRows(), columns, config);
    assert.equal(result.rows.length, 4, "r1/r2 differ in city; r3/r4 differ in case — neither is exact");
    assert.equal(result.stats.duplicatesRemoved, 0);
    const identical = [
      row("a", { name: "Asha", phone: "1", city: "x" }),
      row("b", { name: " Asha ", phone: "1", city: "x" }),
      row("c2", { name: "Asha", phone: "1", city: "x" }),
    ];
    const trimmed = applyPreparation(identical, columns, config);
    assert.equal(trimmed.rows.length, 1);
    assert.equal(trimmed.stats.duplicatesRemoved, 2);
    assert.deepEqual(trimmed.removedRowIds.sort(), ["b", "c2"]);
  });

  it("columns mode matches only on the selected identifier columns", () => {
    const config = defaultPreparation();
    config.duplicates.mode = "columns";
    config.duplicates.columnIds = ["name", "phone"];
    const result = applyPreparation(dupRows(), columns, config);
    // r1/r2 share Name+Phone; r3/r4 share them only after trimming — case differs,
    // so under columns mode with exact text comparison only r1/r2 collapse.
    assert.equal(result.rows.length, 3);
    assert.ok(result.rows.some((r) => r.id === "r1"));
    assert.ok(result.rows.some((r) => r.id === "r3") || result.rows.some((r) => r.id === "r4"));
  });

  it("hidden columns do not silently join selected-column matching", () => {
    const hiddenCity = { ...columns[2]!, included: false };
    const config = defaultPreparation();
    config.duplicates.mode = "columns";
    config.duplicates.columnIds = ["name", "phone"];
    const { groups } = findDuplicateGroups(dupRows(), [columns[0]!, columns[1]!, hiddenCity], config);
    // r1/r2 duplicate on Name+Phone (the hidden City differs and is ignored);
    // r3/r4 differ in case, which is "similar" but not a selected-column match.
    assert.equal(groups.length, 1);
    assert.deepEqual(groups[0]!.rows.map((row) => row.id).sort(), ["r1", "r2"]);
  });

  it("similar mode groups minor spelling variations and case differences", () => {
    const config = defaultPreparation();
    config.duplicates.mode = "similar";
    config.duplicates.columnIds = ["name"];
    config.duplicates.tolerance = "high";
    const rows = [
      row("r1", { name: "Kashmir Traders", phone: "1", city: "x" }),
      row("r2", { name: "Kashmir Traders ", phone: "1", city: "x" }),
      row("r3", { name: "kashmir traders", phone: "1", city: "x" }),
      row("r4", { name: "Kashmir Tradres", phone: "1", city: "x" }),
      row("r5", { name: "Delhi Supplies", phone: "1", city: "x" }),
    ];
    const result = applyPreparation(rows, columns, config);
    assert.equal(result.rows.length, 2, "four Kashmir variants collapse to one");
    assert.ok(result.rows.some((r) => r.id === "r5"));
  });

  it("similar matching is refused above the unique-key budget instead of producing partial results", () => {
    const config = defaultPreparation();
    config.duplicates.mode = "similar";
    config.duplicates.columnIds = ["name"];
    const many: DataRow[] = [];
    for (let i = 0; i < 1600; i += 1) many.push(row(`x${i}`, { name: `name ${i}`, phone: String(i), city: "c" }));
    const { groups, truncated } = findDuplicateGroups(many, columns, config);
    assert.equal(truncated, true);
    assert.equal(groups.length, 0);
  });

  it("keep policies: first, last, fewest missing, most complete", () => {
    const all = [columns[0]!, columns[1]!, columns[2]!];
    const trio = [
      row("a", { name: "Asha", phone: "1", city: "x" }),
      row("b", { name: "Asha", phone: "1", city: "x" }),
      row("c2", { name: "Asha", phone: "1", city: "x" }),
    ];
    const group = { representative: trio[0]!, rows: trio };
    assert.equal(selectKeptRows(group, "first", all, defaultMissingDetection()).id, "a");
    assert.equal(selectKeptRows(group, "last", all, defaultMissingDetection()).id, "c2");
    const withMissing = [
      row("a", { name: "Asha", phone: "9999", city: null }),
      row("b", { name: "Asha", phone: "9999", city: "Delhi" }),
    ];
    const group2 = { representative: withMissing[0]!, rows: withMissing };
    assert.equal(selectKeptRows(group2, "most_complete", all, defaultMissingDetection()).id, "b");
    assert.equal(selectKeptRows(group2, "fewest_missing", all, defaultMissingDetection()).id, "b");
  });

  it("never deletes approximate matches automatically in exact mode", () => {
    const config = defaultPreparation();
    config.duplicates.mode = "exact";
    const rows = [
      row("r1", { name: "Asha Khan", phone: "1", city: "x" }),
      row("r2", { name: "Asha  Khan", phone: "1", city: "x" }),
      row("r3", { name: "asha khan", phone: "1", city: "x" }),
    ];
    const result = applyPreparation(rows, columns, config);
    assert.equal(result.rows.length, 3, "case variants are not exact duplicates");
  });

  it("preserves record identity: removed rows keep their ids in removedRowIds", () => {
    const config = defaultPreparation();
    config.duplicates.mode = "exact";
    const identical = [
      row("a", { name: "Asha", phone: "1", city: "x" }),
      row("b", { name: "Asha", phone: "1", city: "x" }),
      row("c2", { name: "Asha", phone: "1", city: "x" }),
    ];
    const result = applyPreparation(identical, columns, config);
    assert.deepEqual(result.removedRowIds.sort(), ["b", "c2"]);
    assert.ok(result.rows.every((kept) => kept.id === "a"), "exactly one record survives with its original id");
  });
});

describe("text similarity", () => {
  it("scores similar and dissimilar names", () => {
    assert.ok(textSimilarity("Kashmir Traders", "Kasmir Traders") > 0.85, "deletion typos are similar");
    assert.ok(textSimilarity("Kashmir Traders", "Kashmir Tradres") > 0.7, "transposition typos are moderately similar");
    assert.ok(textSimilarity("Kashmir Traders", "kashmir   traders!!") === 1, "case, spacing and punctuation are normalized");
    assert.ok(textSimilarity("Asha", "Bilal") < 0.4);
    assert.equal(textSimilarity("", ""), 1);
  });
});

describe("preparation integration", () => {
  it("stage order: text → dates → phones → fills → removal → duplicates", () => {
    // Raw, uncoerced rows (import coerces dates to ISO; preparation handles the rest).
    const format = { decimals: 2, thousands: true, decimal: "dot" as const, currency: "", percent: "none" as const, negative: "minus" as const, datePattern: "iso" as const, dateCustom: "", textCase: "none" as const, textTrim: false, boolStyle: "text" as const, boolTrue: "Yes", boolFalse: "No", urlStyle: "full" as const };
    const columns = [
      { id: "n", name: "Name", sourceName: "Name", type: "text" as const, typeLocked: true, included: true, align: "left" as const, width: 120, emptyDisplay: "", format },
      { id: "d", name: "Joined", sourceName: "Joined", type: "date" as const, typeLocked: true, included: true, align: "left" as const, width: 120, emptyDisplay: "", format },
      { id: "a", name: "Amount", sourceName: "Amount", type: "number" as const, typeLocked: true, included: true, align: "left" as const, width: 120, emptyDisplay: "", format },
    ];
    const raw = [
      row("r1", { n: " Asha  Khan ", d: "17/11/2026", a: null }),
      row("r2", { n: "Asha Khan", d: "2026-11-17", a: null }),
      row("r3", { n: "Bilal", d: "18/11/2026", a: 20 }),
    ];
    const config = defaultPreparation();
    config.text.trim = true;
    config.text.collapseSpaces = true;
    config.dates.normalize = true;
    config.missing.fills["a"] = { strategy: "custom", value: 0 };
    config.duplicates.mode = "exact";
    const result = applyPreparation(raw, columns, config);
    assert.equal(result.rows.length, 2);
    assert.equal(result.stats.trimmedValues, 1);
    assert.equal(result.stats.normalizedDates, 2, "both raw day-first dates normalize");
    assert.equal(result.stats.filledMissing, 2);
    assert.equal(result.stats.duplicatesRemoved, 1);
    assert.equal(result.stats.recordsAffected, 3, "r1 (text+date+fill), r2 (fill+removed) and r3 (date) are touched");
    assert.deepEqual(result.rows.map((item) => item.cells.n), ["Asha Khan", "Bilal"]);
    assert.equal(result.rows[0]?.cells.d, "2026-11-17");
    assert.equal(result.rows[0]?.cells.a, 0);

    // The imported dataset itself is never mutated by preparation.
    const dataset = buildDatasetFromMatrix(
      [
        ["Name", "Joined", "Amount"],
        [" Asha  Khan ", "17/11/2026", null],
        ["Asha Khan", "2026-11-17", null],
        ["Bilal", "18/11/2026", 20],
      ],
      { fileName: "s.csv", format: "csv", size: 10, headerIndex: 0 },
    );
    assert.equal(dataset.rows[0]?.cells[dataset.columns[0]!.id], " Asha  Khan ", "source rows are never mutated");
  });
});

describe("configuration migration", () => {
  it("maps the legacy flat cleaning configuration onto the new shape", () => {
    const migrated = normalizePreparation({
      trimText: true,
      collapseWhitespace: true,
      normalizeDates: true,
      removeDuplicates: true,
      missingFill: { c1: 0, c2: "" },
    });
    assert.equal(migrated.text.trim, true);
    assert.equal(migrated.text.collapseSpaces, true);
    assert.equal(migrated.dates.normalize, true);
    assert.equal(migrated.duplicates.mode, "exact");
    assert.deepEqual(migrated.missing.fills.c1, { strategy: "custom", value: 0 });
    assert.equal(migrated.missing.fills.c2, undefined, "empty legacy fills are dropped");
  });

  it("round-trips the new shape unchanged", () => {
    const config = defaultPreparation();
    config.phones.enabled = true;
    config.phones.style = "spaced";
    config.duplicates.mode = "similar";
    config.duplicates.tolerance = "low";
    const migrated = normalizePreparation(config);
    assert.deepEqual(migrated, config);
  });
});
