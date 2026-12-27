import assert from "node:assert/strict";
import test from "node:test";
import { activeLevelCount, addLevel, moveLevel, normalizeLevels, removeLevel, setLevel } from "./group-levels.ts";
import { arrangeColumnOptions, arrangeOptionLabel } from "./arrange-columns.ts";
import { MAX_GROUP_LEVELS } from "./types.ts";
import type { Column } from "./types.ts";

test("levels can be added, removed and reordered without duplicates", () => {
  let ids = setLevel(["", ""], 0, "district");
  ids = setLevel(addLevel(ids), 1, "town");
  ids = setLevel(addLevel(ids), 2, "category");
  assert.deepEqual(ids, ["district", "town", "category"]);
  assert.deepEqual(setLevel(ids, 1, "district"), ids, "duplicate column is refused");
  assert.deepEqual(moveLevel(ids, 2, -1), ["district", "category", "town"]);
  assert.deepEqual(removeLevel(ids, 1), ["district", "category"]);
});

test("clearing a level drops it and keeps one pending slot at most", () => {
  assert.deepEqual(setLevel(["a", "b", "c"], 0, ""), ["b", "c"]);
  assert.deepEqual(normalizeLevels(["", ""]), [""]);
  assert.equal(activeLevelCount(["a", "", "b"]), 2);
});

test("the number of levels is capped", () => {
  let ids: string[] = [];
  for (let i = 0; i < 8; i += 1) ids = setLevel(addLevel(ids), ids.length, `c${i}`);
  assert.equal(ids.filter(Boolean).length, MAX_GROUP_LEVELS);
  assert.equal(addLevel(ids).length, MAX_GROUP_LEVELS);
});

const column = (id: string, included: boolean): Column => ({ id, sourceName: id, name: id, type: "text", typeLocked: false, included, align: "left", width: 100, emptyDisplay: "", format: {} as Column["format"] });

test("arrange selectors hide hidden columns unless opted in or still in use", () => {
  const columns = [column("a", true), column("b", false), column("c", false)];
  assert.deepEqual(arrangeColumnOptions(columns, { showHidden: false }).map((o) => o.column.id), ["a"]);
  assert.deepEqual(arrangeColumnOptions(columns, { showHidden: false, inUse: ["c"] }).map((o) => o.column.id), ["a", "c"]);
  const all = arrangeColumnOptions(columns, { showHidden: true });
  assert.equal(all.length, 3);
  assert.equal(arrangeOptionLabel(all[1]!), "b (hidden)");
});
