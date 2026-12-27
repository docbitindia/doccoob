import { useState } from "react";
import { Plus, Save, Trash2, X } from "lucide-react";

import { conditionIsRanged, conditionNeedsValue, opsFor } from "@/lib/docbit/filters.ts";
import type { FilterOp } from "@/lib/docbit/types.ts";
import { Button, Field, Input, Segmented, Select, SearchableSelect } from "@/components/ui/primitives";
import { DatePicker } from "@/components/ui/date-picker";
import { useStudio } from "@/store/studio";

import { useProcessed } from "./use-processed";
import { arrangeColumnOptions, arrangeOptionLabel, useArrangeColumns } from "./arrange-shared";

/**
 * Filter panel. Missing-value handling is explicit per condition: by default a
 * missing cell never satisfies a value condition (including negations); the
 * per-condition toggle opts into treating missing values as matches.
 */
export function FilterPanel() {
  const dataset = useStudio((s) => s.dataset);
  const filters = useStudio((s) => s.filters);
  const filterPresets = useStudio((s) => s.filterPresets);
  const setFilterLogic = useStudio((s) => s.setFilterLogic);
  const addCondition = useStudio((s) => s.addCondition);
  const updateCondition = useStudio((s) => s.updateCondition);
  const removeCondition = useStudio((s) => s.removeCondition);
  const clearFilters = useStudio((s) => s.clearFilters);
  const saveFilterPreset = useStudio((s) => s.saveFilterPreset);
  const applyFilterPreset = useStudio((s) => s.applyFilterPreset);
  const removeFilterPreset = useStudio((s) => s.removeFilterPreset);
  const processed = useProcessed();
  const arrangeColumns = useArrangeColumns();
  const [presetName, setPresetName] = useState("");
  const [presetsOpen, setPresetsOpen] = useState(false);
  if (!dataset || !processed) return null;
  const matchCount = processed.rows.length;
  const sourceCount = processed.sourceRecords;
  const excludedCount = Math.max(sourceCount - matchCount, 0);
  return (
    <div className="flex flex-col gap-3">
      <Segmented label="How conditions combine" value={filters.logic} onChange={setFilterLogic} options={[{ value: "and", label: "Match all" }, { value: "or", label: "Match any" }]} />
      <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/60 px-3 py-2.5 text-sm">
        <span className="tabular-nums text-foreground"><strong>{matchCount.toLocaleString("en-US")}</strong> <span className="text-muted-foreground">of {sourceCount.toLocaleString("en-US")} records match</span></span>
        <span className="text-xs tabular-nums text-muted-foreground">{excludedCount.toLocaleString("en-US")} excluded</span>
      </div>
      {filters.conditions.map((condition) => {
        const column = dataset.columns.find((item) => item.id === condition.columnId) ?? dataset.columns[0];
        const ops = opsFor(column?.type ?? "text");
        const needsValue = conditionNeedsValue(condition);
        const ranged = conditionIsRanged(condition);
        const dateOp = condition.op.startsWith("date");
        const valueAgnostic = condition.op === "empty" || condition.op === "not_empty" || condition.op === "bool_true" || condition.op === "bool_false";
        return (
          <div key={condition.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-sm">
            <SearchableSelect
              ariaLabel="Column"
              value={condition.columnId}
              options={arrangeColumns.map((option) => ({ value: option.column.id, label: arrangeOptionLabel(option) }))}
              placeholder="Choose a column"
              onValueChange={(columnId) => {
                const next = dataset.columns.find((item) => item.id === columnId);
                const nextOps = opsFor(next?.type ?? "text");
                const op = nextOps.some((item) => item.value === condition.op) ? condition.op : nextOps[0]?.value ?? "eq";
                updateCondition(condition.id, { columnId, op });
              }}
            />
            <Select aria-label="Condition" value={condition.op} onChange={(event) => updateCondition(condition.id, { op: event.target.value as FilterOp })}>
              {ops.map((op) => (
                <option key={op.value} value={op.value}>{op.label}</option>
              ))}
            </Select>
            {needsValue && dateOp ? <DatePicker label="Value" value={condition.value} onChange={(value) => updateCondition(condition.id, { value })} /> : needsValue ? (
              <Input
                aria-label="Value"
                type={dateOp ? "date" : "text"}
                value={condition.value}
                placeholder={condition.op === "in_list" || condition.op === "not_in_list" ? "Kashmir, Delhi" : ""}
                onChange={(event) => updateCondition(condition.id, { value: event.target.value })}
              />
            ) : null}
            {ranged ? (
              dateOp ? <DatePicker label="Second value" value={condition.value2} onChange={(value) => updateCondition(condition.id, { value2: value })} /> : <Input aria-label="Second value" type="text" value={condition.value2} onChange={(event) => updateCondition(condition.id, { value2: event.target.value })} />
            ) : null}
            {!valueAgnostic ? (
              <label className="flex items-start justify-between gap-3 rounded-lg bg-muted/60 px-3 py-2.5 text-xs text-muted-foreground">
                <span>
                  <span className="block font-medium text-foreground">Include missing values</span>
                  Off: blank cells and missing markers never match — even “does not equal”.
                </span>
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-blue-600"
                  checked={condition.includeMissing === true}
                  onChange={(event) => updateCondition(condition.id, { includeMissing: event.target.checked })}
                  aria-label={`Include missing values in ${condition.op}`}
                />
              </label>
            ) : null}
            <Button variant="danger" size="sm" onClick={() => removeCondition(condition.id)}>
              <Trash2 className="size-4" /> Remove
            </Button>
          </div>
        );
      })}
      <Button variant="outline" onClick={addCondition}>
        <Plus className="size-4" /> Add condition
      </Button>
      {filters.conditions.length ? (
        <Button variant="ghost" onClick={clearFilters}><X className="size-4" /> Clear all filters</Button>
      ) : null}

      <details className="rounded-xl border border-border bg-card px-3.5 py-3" open={presetsOpen}>
        <summary className="cursor-pointer text-sm font-medium text-foreground">Filter presets ({filterPresets.length})</summary>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Save the current conditions under a name and reapply them later.</p>
        <div className="mt-3 flex flex-col gap-2">
          {filterPresets.map((preset) => (
            <div key={preset.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/60 px-3 py-2.5">
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">{preset.name}</span>
              <span className="text-[11px] text-muted-foreground">{preset.filters.conditions.length} condition(s)</span>
              <Button size="sm" variant="outline" onClick={() => applyFilterPreset(preset.id)}>Apply</Button>
              <Button size="sm" variant="ghost" onClick={() => removeFilterPreset(preset.id)} aria-label={`Delete preset ${preset.name}`}><Trash2 className="size-4" /></Button>
            </div>
          ))}
          <div className="flex gap-2">
            <Input value={presetName} onChange={(event) => setPresetName(event.target.value)} placeholder="Preset name" aria-label="Preset name" />
            <Button
              variant="outline"
              disabled={!filters.conditions.length || !presetName.trim()}
              onClick={() => { saveFilterPreset(presetName.trim()); setPresetName(""); }}
            >
              <Save className="size-4" /> Save current
            </Button>
          </div>
        </div>
      </details>
    </div>
  );
}
