/** Resolve a requested worksheet without silently falling back to another sheet. */
export function resolveWorksheetName(sheetNames: string[], requestedName?: string): string {
  if (sheetNames.length === 0) throw new Error("This workbook has no sheets.");
  const selected = requestedName ?? sheetNames[0];
  if (!selected || !sheetNames.includes(selected)) {
    throw new Error("The selected worksheet is not present in this workbook. Reopen the file and try again.");
  }
  return selected;
}

/** Explain workbook content that the current single-sheet importer does not preserve. */
export function workbookImportNotes(
  sheetNames: string[],
  selectedSheetName: string,
  sheet: Record<string, unknown>,
): string[] {
  const notes: string[] = [];
  if (sheetNames.length > 1) {
    const otherSheets = sheetNames.filter((name) => name !== selectedSheetName);
    const preview = otherSheets.slice(0, 4).join(", ");
    const remainder = otherSheets.length > 4 ? `, and ${otherSheets.length - 4} more` : "";
    notes.push(
      `This workbook contains ${sheetNames.length} worksheets. DocBit imported only “${selectedSheetName}”; other worksheets were not imported: ${preview}${remainder}.`,
    );
  }

  let formulaCount = 0;
  let formulaWithoutCachedValue = 0;
  let errorCount = 0;
  for (const [address, rawCell] of Object.entries(sheet)) {
    if (address.startsWith("!") || !rawCell || typeof rawCell !== "object") continue;
    const cell = rawCell as Record<string, unknown>;
    if (typeof cell.f === "string" && cell.f.length > 0) {
      formulaCount += 1;
      if (cell.v === null || cell.v === undefined) formulaWithoutCachedValue += 1;
    }
    if (cell.t === "e") errorCount += 1;
  }

  if (formulaCount > 0) {
    const missing = formulaWithoutCachedValue > 0
      ? ` ${formulaWithoutCachedValue} formula ${formulaWithoutCachedValue === 1 ? "cell has" : "cells have"} no saved result and may appear blank.`
      : "";
    notes.push(
      `The imported worksheet contains ${formulaCount} formula ${formulaCount === 1 ? "cell" : "cells"}. DocBit reads saved formula results and does not recalculate workbook formulas.${missing}`,
    );
  }
  if (errorCount > 0) {
    notes.push(`The imported worksheet contains ${errorCount} Excel error ${errorCount === 1 ? "cell" : "cells"}. Review these values before relying on report calculations.`);
  }
  return notes;
}
