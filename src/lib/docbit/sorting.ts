import { parseBool, parseDate, parseLooseNumber } from "./format.ts";
import type { Cell, Column, DataRow, SortRule } from "./types.ts";

/* ---------------------------------------------------------------------------
 * Type-aware sorting engine.
 *
 * Text uses a natural (numeric-aware) collator by default so "Item 2" sorts
 * before "Item 10". Mixed-type columns order deterministically by value kind:
 * numbers, then text, then booleans. Missing values go first or last by
 * configuration, independent of direction. Sorting is stable: equal values
 * keep their current order (Array.prototype.sort is stable per spec).
 * ------------------------------------------------------------------------- */

export const NATURAL_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: "accent" });
export const SENSITIVE_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: "variant", caseFirst: "upper" });
const KIND_ORDER: Record<string, number> = { number: 0, text: 1, boolean: 2, blank: 3 };

export type ResolvedSortRule = { column: Column; direction: "asc" | "desc"; empty: "last" | "first"; caseMode: "default" | "insensitive" | "sensitive"; mode: "smart" | "natural" | "literal"; customOrder: string[] | null };

export function resolveSortRules(sorts: readonly SortRule[], columns: readonly Column[]): ResolvedSortRule[] {
  const byId = new Map(columns.map((column) => [column.id, column] as const));
  return sorts.flatMap((rule) => {
    const column = byId.get(rule.columnId);
    if (!column) return [];
    return [{
      column,
      direction: rule.direction,
      empty: rule.empty ?? "last",
      caseMode: rule.caseMode ?? "default",
      mode: rule.mode ?? "smart",
      customOrder: rule.customOrder && rule.customOrder.length ? rule.customOrder : null,
    }];
  });
}

function kindOf(value: Cell): "number" | "text" | "boolean" | "blank" {
  if (value === null || value === undefined || value === "") return "blank";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return "text";
}

function compareValues(a: Cell, b: Cell, rule: ResolvedSortRule): number {
  const column = rule.column;
  // Custom order applies to text values the user listed; unlisted values keep
  // their relative order after all listed ones.
  if (rule.customOrder && (typeof a === "string" || typeof b === "string")) {
    const indexA = indexOfCustom(rule.customOrder, String(a ?? ""), rule.caseMode);
    const indexB = indexOfCustom(rule.customOrder, String(b ?? ""), rule.caseMode);
    if (indexA !== -1 || indexB !== -1) {
      const normalizedA = indexA === -1 ? Number.MAX_SAFE_INTEGER : indexA;
      const normalizedB = indexB === -1 ? Number.MAX_SAFE_INTEGER : indexB;
      return normalizedA === normalizedB ? 0 : normalizedA - normalizedB;
    }
    return 0;
  }
  // Type-aware columns compare by their data type even when individual values
  // are stored as text; unparseable leftovers sort after valid values.
  if (column.type === "number") {
    const na = numericValue(a);
    const nb = numericValue(b);
    if (na !== null && nb !== null) return na - nb;
    if (na !== null) return -1;
    if (nb !== null) return 1;
    return compareText(a, b, rule);
  }
  if (column.type === "date") {
    const va = parseDate(String(a ?? "").trim());
    const vb = parseDate(String(b ?? "").trim());
    if (va && vb) return va < vb ? -1 : va > vb ? 1 : 0;
    if (va) return -1;
    if (vb) return 1;
    // Two invalid dates keep their current (stable) order: they are grouped,
    // never silently treated as valid dates.
    return 0;
  }
  if (column.type === "boolean") {
    const ba = booleanValue(a);
    const bb = booleanValue(b);
    if (ba !== null && bb !== null) return Number(ba) - Number(bb);
    if (ba !== null) return -1;
    if (bb !== null) return 1;
    return compareText(a, b, rule);
  }
  const kindA = kindOf(a);
  const kindB = kindOf(b);
  if (kindA !== kindB) {
    // Mixed-type columns group by value kind so ordering is predictable.
    if (kindA === "blank" || kindB === "blank") return kindA === "blank" ? 1 : -1;
    return KIND_ORDER[kindA]! - KIND_ORDER[kindB]!;
  }
  if (kindA === "number") {
    const na = numericValue(a);
    const nb = numericValue(b);
    if (na !== null && nb !== null) return na - nb;
    return 0;
  }
  if (kindA === "boolean") return Number(a === true) - Number(b === true);
  return compareText(a, b, rule);
}

function numericValue(value: Cell): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = parseLooseNumber(value);
    return parsed !== null && Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function booleanValue(value: Cell): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return parseBool(value);
  return null;
}

function compareText(a: Cell, b: Cell, rule: ResolvedSortRule): number {
  const column = rule.column;
  if (rule.mode === "literal") return String(a).localeCompare(String(b));
  if (rule.mode === "natural") return NATURAL_COLLATOR.compare(String(a), String(b));
  if (rule.caseMode === "sensitive") return SENSITIVE_COLLATOR.compare(String(a), String(b));
  if (rule.caseMode === "insensitive") return String(a).toLowerCase().localeCompare(String(b).toLowerCase(), undefined, { numeric: true });
  return NATURAL_COLLATOR.compare(String(a), String(b));
}

function indexOfCustom(order: readonly string[], value: string, caseMode: ResolvedSortRule["caseMode"]): number {
  if (caseMode === "sensitive") return order.indexOf(value);
  const lower = value.toLowerCase();
  return order.findIndex((entry) => entry.toLowerCase() === lower);
}

/** Compares two rows across resolved rules. Missing values honour the per-rule empty placement. */
export function compareRows(a: DataRow, b: DataRow, rules: readonly ResolvedSortRule[], readCell: (row: DataRow, columnId: string) => Cell): number {
  for (const rule of rules) {
    const left = readCell(a, rule.column.id);
    const right = readCell(b, rule.column.id);
    const leftEmpty = left === null || left === undefined || left === "";
    const rightEmpty = right === null || right === undefined || right === "";
    if (leftEmpty || rightEmpty) {
      if (leftEmpty && rightEmpty) continue;
      // Missing values keep their configured position regardless of direction.
      const emptySide = leftEmpty ? 1 : -1;
      return (rule.empty === "first" ? -1 : 1) * emptySide;
    }
    const order = compareValues(left, right, rule);
    if (order !== 0) return rule.direction === "asc" ? order : -order;
  }
  return 0;
}

/** Description used in the Arrange overview and sort panel previews. */
export function describeSortRule(rule: ResolvedSortRule): string {
  const direction = rule.direction === "asc" ? "A → Z" : "Z → A";
  const extras: string[] = [];
  if (rule.empty === "first") extras.push("blanks first");
  if (rule.caseMode === "sensitive") extras.push("case-sensitive");
  if (rule.customOrder?.length) extras.push(`custom order (${rule.customOrder.length} values)`);
  return `${rule.column.name} · ${direction}${extras.length ? ` · ${extras.join(" · ")}` : ""}`;
}
