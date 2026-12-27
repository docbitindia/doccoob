import assert from "node:assert/strict";
import test from "node:test";
import { aggregateColumn, aggregateValues, calculatePercentageChange, calculateRatio, calculateVariance, compareActualToTarget, derivePeriod, groupByPeriod, rankRecords } from "./analytics.ts";
import type { DataRow } from "./types.ts";

test("aggregations handle empty, invalid and numeric inputs explicitly", () => {
  assert.deepEqual(aggregateValues([10, "20", null, "bad", true], "sum"), { value: 30, inputCount: 5, validCount: 2, excludedCount: 3 });
  assert.equal(aggregateValues([1, 2, 2, null], "distinct_count").value, 2);
  assert.equal(aggregateValues([1, 2, 9], "median").value, 2);
  assert.equal(aggregateValues([1, 2, 9], "range").value, 8);
  assert.equal(aggregateValues([], "average").value, null);
  assert.equal(aggregateValues([7], "sample_variance").value, null);
});

test("period derivation is stable and ISO week is Monday-based", () => {
  assert.equal(derivePeriod("2026-11-18", "month"), "2026-11");
  assert.equal(derivePeriod("2026-11-18", "quarter"), "2026-Q4");
  assert.equal(derivePeriod("2021-01-01", "week"), "2020-W53");
  assert.equal(derivePeriod("31/02/2026", "day"), null);
});

test("period grouping sorts buckets and reports invalid dates", () => {
  const input = [{ date: "2026-02-01", amount: 5 }, { date: "2026-01-02", amount: 8 }, { date: "bad", amount: 9 }];
  const result = groupByPeriod(input, (row) => row.date, "month");
  assert.deepEqual(result.groups.map((group) => group.period), ["2026-01", "2026-02"]);
  assert.equal(result.excluded, 1);
});

test("ratios and comparisons never silently divide by zero", () => {
  assert.equal(calculateRatio(5, 0, 100), null);
  assert.equal(calculateRatio(25, 100, 100), 25);
  assert.equal(calculateVariance(120, 100), 20);
  assert.equal(calculatePercentageChange(120, 100), 20);
  assert.equal(calculatePercentageChange(5, 0), null);
  assert.deepEqual(compareActualToTarget(80, 100), { actual: 80, target: 100, variance: -20, variancePercent: -20 });
});

test("ranking is stable, supports ties and excludes invalid values", () => {
  const result = rankRecords([{ name: "A", score: 10 }, { name: "B", score: 10 }, { name: "C", score: 4 }, { name: "D", score: null }], (row) => row.score, "desc", 3);
  assert.deepEqual(result.map((row) => [row.record.name, row.rank, row.position]), [["A", 1, 1], ["B", 1, 2], ["C", 3, 3]]);
});

test("dataset adapter aggregates a selected column", () => {
  const rows = [{ id: "1", structural: false, cells: { amount: 5 } }, { id: "2", structural: false, cells: { amount: 7 } }] satisfies DataRow[];
  assert.equal(aggregateColumn(rows, "amount", "sum").value, 12);
});


test("numeric aggregations never emit Infinity or NaN for finite inputs", () => {
  const huge = [1e308, 1e308] as const;
  const sum = aggregateValues(huge, "sum");
  assert.equal(sum.value, null);
  assert.match(sum.warning ?? "", /supported numeric range/);

  const average = aggregateValues(huge, "average");
  assert.equal(average.value, 1e308);

  const deviation = aggregateValues([1e200, -1e200], "population_stddev");
  assert.equal(deviation.value, 1e200);

  const variance = aggregateValues([1e200, -1e200], "population_variance");
  assert.equal(variance.value, null);
  assert.match(variance.warning ?? "", /supported numeric range/);
});
