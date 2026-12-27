import { formatCell, formatDate, parseDate } from "./format.ts";
import type { Cell, Column } from "./types.ts";

/**
 * Type-aware, stable identity of a group value. The identity is derived from
 * the original cell value, never from its formatted label, so that:
 *  - an empty cell and the literal text "(Blank)" stay different groups;
 *  - numbers that format identically (rounding) stay different groups;
 *  - the number 1 and the text "1" stay different groups.
 */
export function groupIdentity(value: Cell): string {
  if (value === null || value === undefined || value === "") return "blank";
  if (typeof value === "number") return `n:${Object.is(value, -0) ? 0 : value}`;
  if (typeof value === "boolean") return `b:${value}`;
  return `s:${value}`;
}

/** Human-readable group heading. Only used for display, never for identity. */
export function groupDisplayLabel(value: Cell, column: Column | undefined): string {
  if (!column || value === null || value === undefined || value === "") return "(Blank)";
  return formatCell(value, column) || "(Blank)";
}

/** Date grouping uses calendar days or full local timestamps, independent of display formatting. */
export function groupValue(value: Cell, column: Column | undefined, mode: "day" | "timestamp" = "day"): { identity: string; label: string } {
  const normalized = column?.type === "date" && typeof value === "string" ? parseDate(value) : null;
  if (!normalized || !column) return { identity: groupIdentity(value), label: groupDisplayLabel(value, column) };
  const day = normalized.slice(0, 10);
  const time = normalized.includes("T") ? normalized.slice(11).padEnd(8, ":00") : "";
  const dateFormat = { ...column.format, datePattern: column.format.datePattern === "datetime" || (column.format.datePattern === "custom" && /HH|mm|ss/.test(column.format.dateCustom)) ? "dmy" as const : column.format.datePattern };
  const label = formatDate(day, dateFormat);
  return {
    identity: `date:${day}${mode === "timestamp" && time ? `T${time}` : ""}`,
    label: `${label}${mode === "timestamp" && time ? ` ${time}` : ""}`,
  };
}

/** Stable key for a group at the end of a path of identities (parent → child). */
export function groupPathKey(identities: readonly string[]): string {
  return JSON.stringify(identities);
}
