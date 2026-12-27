import type { Column } from "./types.ts";

/**
 * Move selected visible columns one visible position left or right.
 * Hidden columns keep their exact slots and relative order; they are never
 * treated as neighbours and are never moved by this operation.
 * Selected visible columns keep their relative order as a block/group.
 */
export function moveVisibleColumns(
  columns: Column[],
  selectedIds: string[],
  direction: -1 | 1,
): Column[] {
  const selected = new Set(selectedIds);
  const visibleSlots = columns.flatMap((column, index) => column.included ? [index] : []);
  const visible = visibleSlots.map((index) => columns[index]!).filter(Boolean);
  if (visible.length < 2 || !visible.some((column) => selected.has(column.id))) return columns;

  const reordered = visible.slice();
  if (direction < 0) {
    // Left-to-right lets each selected run advance exactly one visible slot.
    for (let index = 1; index < reordered.length; index += 1) {
      if (!selected.has(reordered[index]!.id) || selected.has(reordered[index - 1]!.id)) continue;
      [reordered[index - 1], reordered[index]] = [reordered[index]!, reordered[index - 1]!];
    }
  } else {
    // Right-to-left preserves the order of each selected run while moving it right.
    for (let index = reordered.length - 2; index >= 0; index -= 1) {
      if (!selected.has(reordered[index]!.id) || selected.has(reordered[index + 1]!.id)) continue;
      [reordered[index], reordered[index + 1]] = [reordered[index + 1]!, reordered[index]!];
    }
  }

  if (reordered.every((column, index) => column.id === visible[index]?.id)) return columns;
  const next = columns.slice();
  visibleSlots.forEach((slot, index) => { next[slot] = reordered[index]!; });
  return next;
}
