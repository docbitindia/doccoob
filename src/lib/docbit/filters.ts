import { formatCell, parseBool, parseDate, parseLooseNumber } from "./format.ts";
import { isMissingCell } from "./missing.ts";
import type { Cell, Column, FilterCondition, FilterOp, FilterState, MissingDetection } from "./types.ts";

/* ---------------------------------------------------------------------------
 * Filter engine.
 *
 * Missing-value semantics are explicit: a missing cell (blank, whitespace or a
 * configured marker) satisfies only "is blank" / "is not blank", and value
 * conditions — including negations such as "does not equal" — exclude missing
 * values unless the condition's includeMissing flag is on. This keeps
 * "Salary does not equal 5000" from silently counting blank salaries as
 * matches.
 * ------------------------------------------------------------------------- */

export const OP_LABEL: Record<FilterOp, string> = {
  eq: "Equals",
  neq: "Does not equal",
  contains: "Contains",
  not_contains: "Does not contain",
  starts: "Starts with",
  ends: "Ends with",
  gt: "Greater than",
  lt: "Less than",
  gte: "Greater than or equal",
  lte: "Less than or equal",
  between: "Between",
  date_eq: "On date",
  date_before: "Before",
  date_after: "After",
  date_between: "Date between",
  bool_true: "Is true",
  bool_false: "Is false",
  empty: "Is blank",
  not_empty: "Is not blank",
  in_list: "Is any of (multi-select)",
  not_in_list: "Is none of (multi-select)",
};

const TEXT_OPS: FilterOp[] = ["eq", "neq", "contains", "not_contains", "starts", "ends", "empty", "not_empty", "in_list", "not_in_list"];
const NUM_OPS: FilterOp[] = ["eq", "neq", "gt", "lt", "gte", "lte", "between", "empty", "not_empty", "in_list", "not_in_list"];
const DATE_OPS: FilterOp[] = ["date_eq", "date_before", "date_after", "date_between", "empty", "not_empty"];
const BOOL_OPS: FilterOp[] = ["bool_true", "bool_false", "eq", "neq", "empty", "not_empty"];

export function opsFor(type: Column["type"]): { value: FilterOp; label: string }[] {
  const ops =
    type === "number" ? NUM_OPS
      : type === "date" ? DATE_OPS
      : type === "boolean" ? BOOL_OPS
      : type === "mixed" ? [...NUM_OPS, ...TEXT_OPS.filter((op) => !NUM_OPS.includes(op))]
      : TEXT_OPS;
  return ops.map((value) => ({ value, label: OP_LABEL[value] }));
}

export function conditionNeedsValue(condition: FilterCondition): boolean {
  return condition.op !== "empty" && condition.op !== "not_empty" && condition.op !== "bool_true" && condition.op !== "bool_false";
}

export function conditionIsRanged(condition: FilterCondition): boolean {
  return condition.op === "between" || condition.op === "date_between";
}

/** A condition participates in matching only when it is complete enough to be meaningful. */
export function isActiveCondition(condition: FilterCondition, columns: readonly Column[]): boolean {
  if (!condition.columnId || !columns.some((column) => column.id === condition.columnId)) return false;
  if (condition.op === "empty" || condition.op === "not_empty" || condition.op === "bool_true" || condition.op === "bool_false") return true;
  if (conditionIsRanged(condition)) return condition.value.trim() !== "" && condition.value2.trim() !== "";
  return condition.value.trim() !== "";
}

export function activeConditions(filters: FilterState, columns: readonly Column[]): FilterCondition[] {
  return filters.conditions.filter((condition) => isActiveCondition(condition, columns));
}

const EQUALITY_COLLATOR = new Intl.Collator(undefined, { sensitivity: "accent" });

function equalsValue(cell: Cell, expected: string, column: Column): boolean {
  if (typeof cell === "boolean") {
    const bool = parseBool(expected);
    if (bool !== null) return cell === bool;
    return false;
  }
  if (typeof cell === "number") {
    const n = parseLooseNumber(expected);
    return n !== null ? cell === n : EQUALITY_COLLATOR.compare(String(cell), expected) === 0;
  }
  if (column.type === "date") {
    const left = String(cell ?? "").slice(0, 10);
    const right = parseDate(expected) ?? expected;
    return left === right.slice(0, 10);
  }
  return EQUALITY_COLLATOR.compare(String(cell ?? ""), expected) === 0;
}

function matchDate(value: string, condition: FilterCondition): boolean {
  const cell = value.slice(0, 10);
  if (!cell || !parseDate(cell)) return false; // invalid dates never satisfy date conditions
  const a = (parseDate(condition.value) ?? condition.value).slice(0, 10);
  const b = (parseDate(condition.value2) ?? condition.value2).slice(0, 10);
  if (condition.op === "date_eq") return cell === a;
  if (condition.op === "date_before") return cell < a;
  if (condition.op === "date_after") return cell > a;
  const low = a < b ? a : b;
  const high = a < b ? b : a;
  return cell >= low && cell <= high;
}

function matchNumber(cell: Cell, condition: FilterCondition): boolean {
  const n = typeof cell === "number" ? cell : parseLooseNumber(String(cell ?? ""));
  let a = parseLooseNumber(condition.value);
  let b = parseLooseNumber(condition.value2);
  if (n === null || a === null) return false;
  if (condition.op === "between" && b !== null && a > b) {
    const swap = a;
    a = b;
    b = swap;
  }
  if (condition.op === "gt") return n > a;
  if (condition.op === "lt") return n < a;
  if (condition.op === "gte") return n >= a;
  if (condition.op === "lte") return n <= a;
  if (condition.op === "between") return b !== null ? n >= a && n <= b : false;
  return false;
}

export type ConditionOutcome = {
  matched: boolean;
  missing: boolean;
  skippedByMissing: boolean;
};

/** Evaluates one condition with explicit missing-value bookkeeping. */
export function evaluateCondition(
  cells: Record<string, Cell>,
  condition: FilterCondition,
  column: Column | undefined,
  detection?: MissingDetection,
): ConditionOutcome {
  if (!column) return { matched: true, missing: false, skippedByMissing: false };
  const cell = cells[column.id] ?? null;
  const missing = isMissingCell(cell, detection);
  if (condition.op === "empty") return { matched: missing, missing, skippedByMissing: false };
  if (condition.op === "not_empty") return { matched: !missing, missing, skippedByMissing: false };
  if (missing) {
    // Explicit null handling: negations do not accidentally match missing values.
    return { matched: condition.includeMissing === true, missing, skippedByMissing: condition.includeMissing !== true };
  }
  switch (condition.op) {
    case "contains":
    case "not_contains": {
      const text = String(cell);
      const formatted = formatCell(cell, column);
      const hay = `${text}\n${formatted}`.toLowerCase();
      const matched = hay.includes(condition.value.toLowerCase());
      return { matched: condition.op === "contains" ? matched : !matched, missing, skippedByMissing: false };
    }
    case "starts": {
      const needle = condition.value.toLowerCase();
      const text = String(cell);
      const matched = text.toLowerCase().startsWith(needle) || formatCell(cell, column).toLowerCase().startsWith(needle);
      return { matched, missing, skippedByMissing: false };
    }
    case "ends": {
      const needle = condition.value.toLowerCase();
      const text = String(cell);
      const matched = text.toLowerCase().endsWith(needle) || formatCell(cell, column).toLowerCase().endsWith(needle);
      return { matched, missing, skippedByMissing: false };
    }
    case "in_list":
    case "not_in_list": {
      const list = condition.value.split(",").map((part) => part.trim()).filter(Boolean);
      const hit = list.some((part) => equalsValue(cell, part, column));
      return { matched: condition.op === "in_list" ? hit : !hit, missing, skippedByMissing: false };
    }
    case "bool_true": return { matched: cell === true, missing, skippedByMissing: false };
    case "bool_false": return { matched: cell === false, missing, skippedByMissing: false };
    case "eq": return { matched: equalsValue(cell, condition.value, column), missing, skippedByMissing: false };
    case "neq": return { matched: !equalsValue(cell, condition.value, column), missing, skippedByMissing: false };
    default:
      if (condition.op.startsWith("date")) return { matched: matchDate(String(cell), condition), missing, skippedByMissing: false };
      return { matched: matchNumber(cell, condition), missing, skippedByMissing: false };
  }
}

export function matchFilters(
  cells: Record<string, Cell>,
  conditions: readonly FilterCondition[],
  logic: "and" | "or",
  columns: readonly Column[],
  detection?: MissingDetection,
): boolean {
  if (conditions.length === 0) return true;
  const outcomes = conditions.map((condition) => evaluateCondition(cells, condition, columns.find((item) => item.id === condition.columnId), detection));
  return logic === "and" ? outcomes.every((outcome) => outcome.matched) : outcomes.some((outcome) => outcome.matched);
}

/** Convenience: does this row match? (cells of one row + columns) */
export function rowMatchesFilters(
  row: Record<string, Cell>,
  filters: FilterState,
  columns: readonly Column[],
  detection?: MissingDetection,
): boolean {
  return matchFilters(row, activeConditions(filters, columns), filters.logic, columns, detection);
}
