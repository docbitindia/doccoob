import type { Column } from "./types.ts";

export type ArrangeColumnOption = { column: Column; hidden: boolean };

/**
 * Columns offered by Group, Sort and Filter selectors. Only included
 * (visible) columns are offered by default. Hidden columns appear when the
 * user opts in, and are always kept when an existing rule still uses them, so
 * hiding a column never silently deletes or obscures a rule.
 */
export function arrangeColumnOptions(columns: readonly Column[], options: { showHidden: boolean; inUse?: Iterable<string> }): ArrangeColumnOption[] {
  const used = new Set(options.inUse ?? []);
  return columns
    .filter((column) => column.included || options.showHidden || used.has(column.id))
    .map((column) => ({ column, hidden: !column.included }));
}

export function arrangeOptionLabel(option: ArrangeColumnOption): string {
  return option.hidden ? `${option.column.name} (hidden)` : option.column.name;
}

export function hiddenColumnCount(columns: readonly Column[]): number {
  return columns.filter((column) => !column.included).length;
}
