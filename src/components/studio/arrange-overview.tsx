import { AlertTriangle, ChevronsDownUp, ChevronsUpDown, Eye, ListFilter, SortAsc, Trash2, Layers } from "lucide-react";

import { OP_LABEL } from "@/lib/docbit/filters.ts";
import { normalizeLevels } from "@/lib/docbit/group-levels.ts";
import type { Column, FilterCondition, SortRule } from "@/lib/docbit/types.ts";
import { Button } from "@/components/ui/primitives";
import { useStudio } from "@/store/studio";

import { useProcessed } from "./use-processed";
import { useArrangeColumns, arrangeOptionLabel } from "./arrange-shared";

/**
 * Arrange overview: one coordinated view of the active filters, sorting rules
 * and grouping levels with live record counts, individual resets and clear-all.
 * The data grid next to it is the live preview of the resulting dataset.
 */
export function ArrangeOverview() {
  const dataset = useStudio((s) => s.dataset);
  const filters = useStudio((s) => s.filters);
  const sorts = useStudio((s) => s.sorts);
  const groups = useStudio((s) => s.groups);
  const updateCondition = useStudio((s) => s.updateCondition);
  const removeCondition = useStudio((s) => s.removeCondition);
  const updateSort = useStudio((s) => s.updateSort);
  const removeSort = useStudio((s) => s.removeSort);
  const setGroupColumn = useStudio((s) => s.setGroupColumn);
  const removeGroupLevel = useStudio((s) => s.removeGroupLevel);
  const clearFilters = useStudio((s) => s.clearFilters);
  const clearSorts = useStudio((s) => s.clearSorts);
  const setCollapsedGroups = useStudio((s) => s.setCollapsedGroups);
  const collapsedGroupKeys = useStudio((s) => s.collapsedGroupKeys);
  const setArrangeShowHidden = useStudio((s) => s.setArrangeShowHidden);
  const arrangeShowHidden = useStudio((s) => s.arrangeShowHidden);
  const arrangeColumns = useArrangeColumns();
  const processed = useProcessed();
  if (!dataset || !processed) return null;
  const conditions = filters.conditions;
  const groupIds = normalizeLevels(groups.columnIds).filter(Boolean);
  const groupCount = processed.groupKeys.length;
  const hasAny = conditions.length > 0 || sorts.length > 0 || groupIds.length > 0;

  return (
    <section className="rounded-2xl border border-border bg-card shadow-sm">
      <div className="flex items-center gap-3 border-b border-border px-3.5 py-3 sm:px-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-blue-500/10 text-blue-700 dark:text-blue-300"><Layers className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-foreground">What is applied right now</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">Filters, sorting and grouping act together; the grid shows the exact result used by the PDF.</p>
        </div>
        {hasAny ? (
          <Button size="sm" variant="ghost" onClick={() => { clearFilters(); clearSorts(); groupIds.forEach((_, index) => removeGroupLevel(0)); setCollapsedGroups([]); }}>
            <Trash2 className="size-4" /> Clear all
          </Button>
        ) : null}
      </div>
      <div className="flex flex-col gap-3 p-3.5 sm:p-4">
        <div className="grid grid-cols-3 divide-x divide-border border-y border-border py-2 text-center">
          <Count label="Final records" value={processed.rows.length} />
          <Count label="Excluded" value={Math.max(processed.sourceRecords - processed.rows.length, 0)} />
          <Count label="Groups" value={groupCount} />
        </div>

        {!hasAny ? (
          <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-xs text-muted-foreground">Nothing is filtered, sorted or grouped yet. Every imported record is shown in its original order.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {conditions.length ? (
              <div className="border-b border-border pb-3">
                <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-foreground"><ListFilter className="size-3.5" /> Filters · {filters.logic === "and" ? "match all" : "match any"}</p>
                <ul className="flex flex-col gap-1.5">
                  {conditions.map((condition) => (
                    <li key={condition.id} className="flex items-center justify-between gap-2 border-t border-border py-1.5 text-xs">
                      <span className="min-w-0 flex-1 truncate text-foreground">{describeCondition(condition, dataset.columns)}</span>
                      <Button size="sm" variant="ghost" onClick={() => removeCondition(condition.id)} aria-label="Remove this filter">✕</Button>
                    </li>
                  ))}
                </ul>
                <Button size="sm" variant="ghost" className="mt-2" onClick={clearFilters}>Clear filters</Button>
              </div>
            ) : null}

            {sorts.length ? (
              <div className="border-b border-border pb-3">
                <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-foreground"><SortAsc className="size-3.5" /> Sorting · {sorts.length} rule(s)</p>
                <ul className="flex flex-col gap-1.5">
                  {sorts.map((rule, index) => {
                    const column = dataset.columns.find((item) => item.id === rule.columnId);
                    return (
                      <li key={rule.id} className="flex items-center justify-between gap-2 border-t border-border py-1.5 text-xs">
                        <span className="min-w-0 flex-1 truncate text-foreground">
                          {index + 1}. {column?.name ?? "?"} · {rule.direction === "asc" ? "A → Z" : "Z → A"}{rule.empty === "first" ? " · blanks first" : ""}
                        </span>
                        <Button size="sm" variant="ghost" onClick={() => updateSort(rule.id, { direction: rule.direction === "asc" ? "desc" : "asc" })} aria-label="Reverse direction">⇅</Button>
                        <Button size="sm" variant="ghost" onClick={() => removeSort(rule.id)} aria-label="Remove this sort">✕</Button>
                      </li>
                    );
                  })}
                </ul>
                <Button size="sm" variant="ghost" className="mt-2" onClick={clearSorts}>Clear sorting</Button>
              </div>
            ) : null}

            {groupIds.length ? (
              <div className="border-b border-border pb-3">
                <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-foreground"><Layers className="size-3.5" /> Grouping · {groupIds.length} level(s)</p>
                <ul className="flex flex-col gap-1.5">
                  {groupIds.map((columnId, index) => {
                    const column = dataset.columns.find((item) => item.id === columnId);
                    const sortRule = sorts.find((rule) => rule.columnId === columnId);
                    return (
                      <li key={`${index}:${columnId}`} className="flex items-center justify-between gap-2 border-t border-border py-1.5 text-xs">
                        <span className="min-w-0 flex-1 truncate text-foreground">
                          Level {index + 1}: {column?.name ?? "?"} · {sortRule?.direction === "desc" ? "Z → A" : "A → Z"}
                        </span>
                        <Button size="sm" variant="ghost" onClick={() => removeGroupLevel(index)} aria-label="Remove this group level">✕</Button>
                      </li>
                    );
                  })}
                </ul>
                {collapsedGroupKeys.length ? (
                  <p className="mt-2 text-[11px] text-muted-foreground">{collapsedGroupKeys.length} of {groupCount} groups collapsed in the workspace (a PDF setting controls the PDF separately).</p>
                ) : null}
              </div>
            ) : null}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setCollapsedGroups([])} disabled={collapsedGroupKeys.length === 0}><ChevronsUpDown className="size-4" /> Expand all</Button>
          <Button size="sm" variant="outline" onClick={() => setCollapsedGroups(processed.groupKeys)} disabled={!processed.groupKeys.length || collapsedGroupKeys.length >= processed.groupKeys.length}><ChevronsDownUp className="size-4" /> Collapse all</Button>
          {dataset.columns.some((column) => !column.included) ? (
            <label className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              <input type="checkbox" className="size-4 accent-blue-600" checked={arrangeShowHidden} onChange={(event) => setArrangeShowHidden(event.target.checked)} aria-label="Show hidden columns in Arrange options" />
              <Eye className="size-3.5" /> Show hidden columns in these lists
            </label>
          ) : null}
        </div>
          <p className="flex items-start gap-2 border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          Grouping orders records by the group columns first; your sort rules then apply inside and after them. Blank group values form their own “(Blank)” section.
        </p>
      </div>
    </section>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="px-2 py-1">
      <span className="block text-[10px] font-medium text-muted-foreground">{label}</span>
      <strong className="mt-0.5 block text-base font-semibold tabular-nums text-foreground">{value.toLocaleString("en-US")}</strong>
    </div>
  );
}

function describeCondition(condition: FilterCondition, columns: Column[]): string {
  const column = columns.find((item) => item.id === condition.columnId);
  const name = column?.name ?? "?";
  const label = OP_LABEL[condition.op] ?? condition.op;
  if (condition.op === "empty" || condition.op === "not_empty" || condition.op === "bool_true" || condition.op === "bool_false") return `${name} ${label.toLowerCase()}`;
  if (condition.op === "between" || condition.op === "date_between") return `${name} ${label.toLowerCase()} ${condition.value} and ${condition.value2}`;
  return `${name} ${label.toLowerCase()} “${condition.value}”${condition.includeMissing ? " (missing included)" : ""}`;
}

