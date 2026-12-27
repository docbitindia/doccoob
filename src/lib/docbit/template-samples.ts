import { defaultFormat } from "./format.ts";
import type { Column, DataRow, ProcessResult } from "./types.ts";
import type { ReportTemplateId } from "./templates.ts";

/** Deterministic, synthetic records used only for template demonstrations. */
export function createTemplateSample(templateId: ReportTemplateId): ProcessResult {
  const definitions: Array<{ id: string; name: string; type: Column["type"]; values: Array<string | number | boolean> }> = [
    { id: "sample_date", name: "Date", type: "date", values: ["2026-01-05", "2026-01-12", "2026-02-03", "2026-02-17", "2026-03-02"] },
    { id: "sample_category", name: "Category", type: "text", values: ["North", "South", "North", "West", "South"] },
    { id: "sample_item", name: "Item", type: "text", values: ["Orchid", "Cedar", "Maple", "Willow", "Cedar"] },
    { id: "sample_value", name: "Amount", type: "number", values: [1250, 980, 1640, 720, 1430] },
    { id: "sample_quantity", name: "Quantity", type: "number", values: [12, 9, 16, 7, 14] },
    { id: "sample_status", name: "Status", type: "text", values: ["Complete", "Pending", "Complete", "Review", "Complete"] },
  ];
  const columns: Column[] = definitions.map((item) => ({
    id: item.id, sourceName: item.name, name: item.name, type: item.type, typeLocked: true,
    included: true, align: "left", width: item.type === "number" ? 88 : 112,
    emptyDisplay: "—", format: { ...defaultFormat(), currency: item.type === "number" && item.id === "sample_value" ? "₹" : "" },
  }));
  const rows: DataRow[] = Array.from({ length: 5 }, (_, index) => ({
    id: `sample_${templateId}_${index + 1}`, structural: false,
    cells: Object.fromEntries(definitions.map((column) => [column.id, column.values[index] ?? null])),
  }));
  return {
    columns, included: columns, rows,
    view: rows.map((row, index) => ({ kind: "row", key: row.id, row, n: index + 1 })),
    sourceRecords: rows.length, formulaErrors: {}, replacementHits: 0,
    preparationStats: { trimmedValues: 0, caseChanges: 0, normalizedDates: 0, standardizedPhones: 0, filledMissing: 0, rowsRemovedForMissing: 0, duplicatesRemoved: 0, recordsAffected: 0 },
    matchCount: 0,
    excludedCount: 0,
    summaries: [], groupKeys: [], grand: [],
  };
}
