import { buildDatasetFromMatrix } from "./table.ts";
import type { DateOrder } from "./format.ts";
import type { Dataset } from "./types.ts";

/** Creates an empty, editable dataset without inventing sample records. */
export function createBlankDataset(dateOrder: DateOrder = "dmy"): Dataset {
  const dataset = buildDatasetFromMatrix([["Column A", "Column B", "Column C"]], {
    fileName: "Untitled dataset",
    format: "csv",
    size: 0,
    dateOrder,
  });
  // Start Blank is immediately editable: three empty columns and two empty records.
  dataset.rows = [0, 1].map((index) => ({
    id: `blank-${index + 1}`,
    cells: Object.fromEntries(dataset.columns.map((column) => [column.id, null])),
    structural: false,
  }));
  dataset.meta.notes.push("Blank dataset created in DocBit with three columns and two empty rows.");
  return dataset;
}
