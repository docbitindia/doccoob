import { parseBool, parseDate, parseLooseNumber } from "./format.ts";
import type { Cell, Column } from "./types.ts";

export type CellParseResult = { ok: true; value: Cell } | { ok: false; error: string };

/** Parse an inline correction strictly against the imported column type. */
export function parseEditedCell(raw: string, column: Column): CellParseResult {
  const text = raw;
  if (text.trim() === "") return { ok: true, value: null };

  switch (column.type) {
    case "number": {
      const value = parseLooseNumber(text);
      return value === null
        ? { ok: false, error: `Enter a valid number for “${column.name}”.` }
        : { ok: true, value };
    }
    case "date": {
      const value = parseDate(text);
      return value === null
        ? { ok: false, error: `Enter a valid date for “${column.name}” (for example, 2026-11-17).` }
        : { ok: true, value };
    }
    case "boolean": {
      const value = parseBool(text);
      return value === null
        ? { ok: false, error: `Enter Yes/No or True/False for “${column.name}”.` }
        : { ok: true, value };
    }
    case "url": {
      const candidate = /^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`;
      try {
        const parsed = new URL(candidate);
        if (!parsed.hostname.includes(".")) throw new Error("Invalid host");
        return { ok: true, value: candidate };
      } catch {
        return { ok: false, error: `Enter a valid web address for “${column.name}”.` };
      }
    }
    case "text":
    case "mixed":
    case "empty":
      return { ok: true, value: text };
  }
}

export function cellsEqual(a: Cell, b: Cell): boolean {
  return Object.is(a, b);
}
