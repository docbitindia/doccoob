import type { Column, DataRow, ReportSummaryCard } from "./types.ts";
import { formatCell, formatNumber } from "./format.ts";
import { aggregateValues } from "./analytics.ts";
import { groupDisplayLabel, groupIdentity } from "./group-keys.ts";

/** Resolve automatic summary cards against the processed rows passed to PDF generation. */
export function resolveReportSummaryCards(cards: readonly ReportSummaryCard[] | undefined, rows: readonly DataRow[], columns: readonly Column[]): ReportSummaryCard[] {
  return (cards ?? []).slice(0, 6).map((card) => {
    if (card.mode !== "automatic") return card;
    const column = columns.find((item) => item.id === card.columnId);
    let value = "—";
    if (card.operation === "top_group") {
      const groupColumn = columns.find((item) => item.id === card.groupByColumnId);
      if (groupColumn) {
        // Identity comes from the original value; the label is display only.
        const groups = new Map<string, { label: string; values: (string | number | boolean | null)[]; count: number }>();
        for (const row of rows) {
          const raw = row.cells[groupColumn.id] ?? null;
          const identity = groupIdentity(raw);
          const entry = groups.get(identity) ?? { label: groupDisplayLabel(raw, groupColumn), values: [], count: 0 };
          entry.count += 1;
          if (column) entry.values.push(row.cells[column.id] ?? null);
          groups.set(identity, entry);
        }
        const ranked = [...groups.values()].map((entry) => ({
          ...entry,
          metric: column ? aggregateValues(entry.values, "sum").value : entry.count,
        })).filter((entry) => entry.metric !== null && Number.isFinite(entry.metric));
        ranked.sort((a, b) => (card.direction === "asc" ? a.metric! - b.metric! : b.metric! - a.metric!) || a.label.localeCompare(b.label));
        const top = ranked[0];
        if (top) value = `${top.label} · ${column ? formatNumber(top.metric!, column.format) : top.count.toLocaleString()}`;
      }
    } else {
      const operation = card.operation ?? "row_count";
      const result = operation === "row_count"
        ? aggregateValues(rows.map(() => 1), "row_count")
        : column
          ? aggregateValues(rows.map((row) => row.cells[column.id] ?? null), operation)
          : null;
      if (result?.value !== null && result?.value !== undefined) {
        value = operation === "count_values" || operation === "distinct_count" || operation === "row_count"
          ? result.value.toLocaleString()
          : formatNumber(result.value, column?.format ?? { decimals: 2, thousands: true, decimal: "dot", currency: "", percent: "none", negative: "minus", datePattern: "iso", dateCustom: "", textCase: "none", textTrim: true, boolStyle: "text", boolTrue: "Yes", boolFalse: "No", urlStyle: "full" });
      }
    }
    return { ...card, value };
  });
}
