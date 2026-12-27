import { Plus, Trash2 } from "lucide-react";

import { describeSortRule } from "@/lib/docbit/sorting.ts";
import type { SortRule } from "@/lib/docbit/types.ts";
import { Button, Field, Input, Segmented, Select, SearchableSelect } from "@/components/ui/primitives";
import { useStudio } from "@/store/studio";

import { useProcessed } from "./use-processed";
import { arrangeOptionLabel, useArrangeColumns } from "./arrange-shared";

/**
 * Type-aware sorting: natural text order by default, explicit blank
 * placement, case sensitivity, custom value order, and multiple priorities.
 */
export function SortPanel() {
  const dataset = useStudio((s) => s.dataset);
  const sorts = useStudio((s) => s.sorts);
  const addSort = useStudio((s) => s.addSort);
  const updateSort = useStudio((s) => s.updateSort);
  const removeSort = useStudio((s) => s.removeSort);
  const moveSort = useStudio((s) => s.moveSort);
  const clearSorts = useStudio((s) => s.clearSorts);
  const arrangeColumns = useArrangeColumns();
  const processed = useProcessed();
  if (!dataset) return null;
  const resolved = processed ? describeActiveSorts(sorts, processed.columns) : [];
  return (
    <div className="flex flex-col gap-3">
      {resolved.length ? (
        <div className="rounded-lg bg-muted/60 px-3 py-2.5 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Order applied:</span> {resolved.join(" → ")}
        </div>
      ) : null}
      {sorts.map((rule, index) => (
        <SortRuleCard key={rule.id} rule={rule} index={index} total={sorts.length} arrangeColumns={arrangeColumns} onUpdate={(patch) => updateSort(rule.id, patch)} onRemove={() => removeSort(rule.id)} onMove={(dir) => moveSort(rule.id, dir)} />
      ))}
      <Button variant="outline" onClick={addSort}><Plus className="size-4" /> Add sort</Button>
      {sorts.length ? <Button variant="ghost" onClick={clearSorts}>Clear all sorting</Button> : null}
    </div>
  );
}

function describeActiveSorts(sorts: SortRule[], columns: { id: string; name: string }[]): string[] {
  const byId = new Map(columns.map((column) => [column.id, column] as const));
  return sorts.flatMap((rule) => {
    const column = byId.get(rule.columnId);
    if (!column) return [];
    const direction = rule.direction === "asc" ? "A → Z" : "Z → A";
    const extras: string[] = [];
    if (rule.empty === "first") extras.push("blanks first");
    if (rule.caseMode === "sensitive") extras.push("case-sensitive");
    if (rule.customOrder?.length) extras.push("custom order");
    return [`${column.name} · ${direction}${extras.length ? ` · ${extras.join(" · ")}` : ""}`];
  });
}

function SortRuleCard({ rule, index, total, arrangeColumns, onUpdate, onRemove, onMove }: {
  rule: SortRule;
  index: number;
  total: number;
  arrangeColumns: ReturnType<typeof useArrangeColumns>;
  onUpdate: (patch: Partial<SortRule>) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const column = arrangeColumns.find((option) => option.column.id === rule.columnId)?.column;
  const isText = column ? column.type === "text" || column.type === "mixed" : true;
  const customText = (rule.customOrder ?? []).join(", ");
  void describeSortRule;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-sm">
      <SearchableSelect ariaLabel="Sort column" value={rule.columnId} options={arrangeColumns.map((option) => ({ value: option.column.id, label: arrangeOptionLabel(option) }))} onValueChange={(columnId) => onUpdate({ columnId, customOrder: undefined })} />
      <Field label="Direction">
        <Segmented label="Direction" value={rule.direction} onChange={(direction) => onUpdate({ direction })} options={[{ value: "asc", label: "Ascending" }, { value: "desc", label: "Descending" }]} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Blank cells">
          <Segmented label="Blank placement" value={rule.empty ?? "last"} onChange={(empty) => onUpdate({ empty })} options={[{ value: "last", label: "At the end" }, { value: "first", label: "At the start" }]} />
        </Field>
        {isText ? (
          <Field label="Text comparison">
            <Select aria-label="Text comparison mode" value={rule.mode === "literal" ? "literal" : rule.caseMode === "sensitive" ? "sensitive" : "default"} onChange={(event) => {
              const value = event.target.value;
              if (value === "literal") onUpdate({ mode: "literal", caseMode: rule.caseMode ?? "default" });
              else onUpdate({ mode: "smart", caseMode: value === "sensitive" ? "sensitive" : "default" });
            }}>
              <option value="default">Smart (natural: Item 2 before Item 10)</option>
              <option value="sensitive">Case-sensitive</option>
              <option value="literal">Exact character order</option>
            </Select>
          </Field>
        ) : null}
      </div>
      {isText ? (
        <Field label="Custom order (optional)" hint="Comma-separated values first in this order, e.g. High, Medium, Low. Other values follow in natural order.">
          <Input
            value={customText}
            onChange={(event) => {
              const parts = event.target.value.split(",").map((part) => part.trim()).filter(Boolean);
              onUpdate({ customOrder: parts.length ? parts : undefined });
            }}
            placeholder="High, Medium, Low"
            aria-label={`Custom order for ${column?.name ?? "column"}`}
          />
        </Field>
      ) : null}
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" disabled={index === 0} onClick={() => onMove(-1)}>Earlier</Button>
        <Button variant="ghost" size="sm" disabled={index === total - 1} onClick={() => onMove(1)}>Later</Button>
        <Button variant="danger" size="sm" onClick={onRemove}><Trash2 className="size-4" /> Remove</Button>
      </div>
    </div>
  );
}
