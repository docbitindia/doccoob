import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Calendar, ChevronDown, ChevronUp,
  FileQuestion, FileText, Layers, Phone, Replace, Search, Sparkles, Trash2, WandSparkles, X,
} from "lucide-react";

import {
  dateOperationColumns,
  MISSING_STRATEGY_LABELS,
  MODE_TIE_RULE,
  phoneOperationColumns,
  planMissingFills,
  strategySupported,
  textOperationColumns,
} from "@/lib/docbit/cleaning.ts";
import { missingValueCounts } from "@/lib/docbit/missing.ts";
import { ruleMatchMode, validateRule } from "@/lib/docbit/replacements.ts";
import { typeLabel } from "@/lib/docbit/format.ts";
import type {
  Column,
  ColumnType,
  DuplicateMode,
  DuplicateKeep,
  MissingStrategy,
  ReplaceRule,
  SimilarTolerance,
} from "@/lib/docbit/types.ts";
import { Button, Field, Input, Segmented, Select, TextArea, Toggle } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useStudio } from "@/store/studio";

import { useProcessed } from "./use-processed";

/* ------------------------------------------------------------------ */
/* Category model — one shared cleaning engine, two entry points:      */
/* this Clean tab (global scope) and column cleaning (scoped to the    */
/* column chosen from the datatable's column menu).                    */
/* ------------------------------------------------------------------ */

type CleanCategoryId = "text" | "format" | "missing" | "duplicates" | "replace";

const CATEGORIES: { id: CleanCategoryId; label: string; hint: string; icon: typeof FileText }[] = [
  { id: "text", label: "Text", hint: "Trim spaces, collapse repeats and standardize capitalization.", icon: FileText },
  { id: "format", label: "Format", hint: "Standardize recognizable dates and phone numbers.", icon: WandSparkles },
  { id: "missing", label: "Missing", hint: "Find blanks and fill values or remove incomplete records.", icon: FileQuestion },
  { id: "duplicates", label: "Duplicates", hint: "Find repeated records by matching full rows or selected columns.", icon: Layers },
  { id: "replace", label: "Replace", hint: "Rewrite values with ordered find-and-replace rules.", icon: Replace },
];

/** Which categories apply to a given column when cleaning is scoped to it. */
function categoriesForColumn(column: Column): CleanCategoryId[] {
  const available: CleanCategoryId[] = [];
  if (!column.calculated && ["text", "mixed", "url", "boolean"].includes(column.type)) available.push("text");
  if (!column.calculated && ["date", "text", "mixed", "number"].includes(column.type)) available.push("format");
  available.push("missing", "duplicates", "replace");
  return available;
}

function SectionCard({ icon, title, hint, badge, children, id }: {
  icon: ReactNode;
  title: string;
  hint: string;
  badge?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section id={id} className="scroll-mt-2 min-w-0 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground"><span className="text-primary">{icon}</span>{title}{badge}</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{hint}</p>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-3">{children}</div>
    </section>
  );
}

/** Fixed scope indicator shown when cleaning is scoped to one column. */
function ScopeChip({ column }: { column: Column }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-ring/40 bg-ring/5 px-3 py-2">
      <span className="flex min-w-0 items-center gap-2 text-xs">
        <span className="shrink-0 font-semibold uppercase tracking-wide text-muted-foreground">Scope</span>
        <span className="truncate font-semibold text-foreground">{column.name}</span>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{typeLabel(column.type)}</span>
      </span>
      <span className="shrink-0 text-[11px] text-muted-foreground">Only this column is affected</span>
    </div>
  );
}

/**
 * Column scope picker shared by the text, date and phone operations. An empty
 * selection means "all eligible columns" (the engine's semantics); the picker
 * materializes an explicit subset as soon as the user narrows the scope.
 */
function ColumnScope({ columns, selected, onChange, automaticIds }: { columns: { id: string; name: string; type: ColumnType }[]; selected: string[]; onChange: (ids: string[]) => void; automaticIds?: string[] }) {
  const [open, setOpen] = useState(false);
  const allMode = selected.length === 0;
  const activeIds = allMode ? automaticIds ?? columns.map((column) => column.id) : selected;
  return (
    <div className="rounded-lg border border-border bg-card">
      <button type="button" className="flex min-h-9 w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/40" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <span className="text-muted-foreground">
          <span className="font-medium text-foreground">{allMode ? automaticIds ? `Automatic phone columns (${activeIds.length})` : `All eligible columns (${columns.length})` : `${selected.length} selected column${selected.length === 1 ? "" : "s"}`}</span>
          {" · change scope"}
        </span>
        <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="border-t border-border p-2">
          <div className="mb-2 flex gap-1">
            <Button variant="outline" size="sm" onClick={() => onChange([])}>{automaticIds ? "Automatic selection" : "All columns"}</Button>
          </div>
          <div className="grid max-h-44 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
            {columns.map((column) => {
              const checked = activeIds.includes(column.id);
              return (
                <label key={column.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-muted">
                  <input
                    type="checkbox"
                    className="size-4 accent-blue-600"
                    checked={checked}
                    disabled={Boolean(automaticIds && checked && activeIds.length === 1)}
                    onChange={(event) => {
                      const base = activeIds;
                      const next = event.target.checked ? [...new Set([...base, column.id])] : base.filter((id) => id !== column.id);
                      if (automaticIds) {
                        onChange(next.length === automaticIds.length && next.every((id) => automaticIds.includes(id)) ? [] : next);
                        return;
                      }
                      // A full selection collapses back to the "all" representation.
                      onChange(next.length === columns.length ? [] : next);
                    }}
                    aria-label={`Apply to ${column.name}`}
                  />
                  <span className="min-w-0 flex-1 truncate text-foreground">{column.name}</span>
                  <span className="text-muted-foreground">{typeLabel(column.type)}</span>
                </label>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function CleanPanel() {
  const dataset = useStudio((s) => s.dataset);
  const preparation = useStudio((s) => s.preparation);
  const columnCleanTargetId = useStudio((s) => s.columnCleanTargetId);
  const setColumnCleanTarget = useStudio((s) => s.setColumnCleanTarget);
  const processed = useProcessed();
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<CleanCategoryId>("text");

  const targetColumn = dataset && columnCleanTargetId
    ? dataset.columns.find((column) => column.id === columnCleanTargetId && !column.calculated) ?? null
    : null;
  // If the pre-selected column disappeared (worksheet switch), fall back to global mode.
  useEffect(() => {
    if (columnCleanTargetId && dataset && !targetColumn) setColumnCleanTarget(null);
  }, [columnCleanTargetId, dataset, targetColumn, setColumnCleanTarget]);

  const available: CleanCategoryId[] = useMemo(() => {
    if (!dataset) return [];
    if (!targetColumn) return CATEGORIES.map((item) => item.id);
    return categoriesForColumn(targetColumn);
  }, [dataset, targetColumn]);

  // Default selection: Text cleaning is open, or the first applicable category.
  const activeCategory = available.includes(category) ? category : available[0] ?? "text";

  const detection = preparation.missing.detection;
  const sourceColumns = useMemo(
    () => dataset?.columns.filter((column) => !column.calculated) ?? [],
    [dataset?.columns],
  );
  const missing = useMemo(
    () => (dataset ? missingValueCounts(dataset.rows, sourceColumns, detection) : {}),
    [dataset, sourceColumns, detection],
  );

  if (!dataset || !processed) return null;

  const stats = processed.preparationStats;
  const affectedTotal = stats.recordsAffected;
  const missingCells = Object.values(missing).reduce<number>((sum, count) => sum + count, 0);
  const sourceColumnCount = sourceColumns.length;
  const targetMissing = targetColumn ? missing[targetColumn.id] ?? 0 : 0;

  return (
    <div className="flex flex-col gap-3">
      {targetColumn ? (
        /* Column-scoped cleaning: opened from a column's menu in the datatable. */
        <section className="rounded-2xl border border-ring/40 bg-card p-3.5 shadow-sm sm:p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><FileText className="size-[18px]" /></span>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-muted-foreground">Cleaning column</p>
                <h3 className="truncate text-sm font-semibold text-foreground">{targetColumn.name}</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">{typeLabel(targetColumn.type)} · {dataset.rows.length.toLocaleString("en-US")} values · {targetMissing.toLocaleString("en-US")} missing</p>
              </div>
            </div>
            <Button variant="outline" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => setColumnCleanTarget(null)}><X className="size-3.5" /> Whole dataset</Button>
          </div>
          <p className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            Changes apply to <strong className="font-semibold text-foreground">{targetColumn.name}</strong> only. Other columns are unchanged. Use History to undo a change.
          </p>
        </section>
      ) : error ? <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p> : null}

      {/* Category rail: choose a category to see only its options. */}
      <div role="group" aria-label="Cleaning categories" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {CATEGORIES.map((item) => {
          const Icon = item.icon;
          const enabled = available.includes(item.id);
          const selected = activeCategory === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={!enabled}
              aria-pressed={selected}
              title={enabled ? item.hint : `Not applicable to ${targetColumn?.name ?? "this column"}`}
              onClick={() => setCategory(item.id)}
              className={cn(
                "group flex flex-col items-center justify-center gap-1.5 rounded-xl border p-2.5 text-center transition-colors",
                selected ? "border-primary bg-primary/10" : "border-border bg-card hover:border-ring/40 hover:bg-muted/40",
                !enabled && "cursor-not-allowed opacity-40",
              )}
            >
              <span className={cn("grid size-8 place-items-center rounded-lg transition-colors", selected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground group-hover:text-foreground")}>
                <Icon className="size-4" />
              </span>
              <span className={cn("whitespace-nowrap text-[10px] font-medium leading-tight", selected ? "text-primary" : "text-foreground")}>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Only the selected category's options are shown. */}
      <div className="flex flex-col gap-3">
        {activeCategory === "text" ? <TextCleaningSection lockedColumnId={targetColumn?.id} /> : null}
        {activeCategory === "format" ? (
          <>
            <DateSection lockedColumnId={targetColumn?.id} />
            <PhoneSection lockedColumnId={targetColumn?.id} />
          </>
        ) : null}
        {activeCategory === "missing" ? <MissingValuesSection missing={missing} onError={setError} lockedColumnId={targetColumn?.id} /> : null}
        {activeCategory === "duplicates" ? <DuplicatesSection lockedColumnId={targetColumn?.id} /> : null}
        {activeCategory === "replace" ? <ReplaceSection lockedColumnId={targetColumn?.id} /> : null}
      </div>

    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/60 px-2.5 py-2.5">
      <span className="block text-[10px] font-medium leading-tight text-muted-foreground">{label}</span>
      <strong className="mt-1 block text-base font-semibold tabular-nums text-foreground">{value}</strong>
    </div>
  );
}

function Badge({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "primary" | "warn" | "danger" }) {
  return (
    <span className={cn(
      "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold leading-tight",
      tone === "primary" && "bg-primary/10 text-primary",
      tone === "warn" && "bg-amber-500/10 text-amber-700 dark:text-amber-300",
      tone === "danger" && "whitespace-nowrap rounded-full bg-red-600 px-1 py-0.5 text-[8px] leading-none text-white ring-1 ring-inset ring-red-700 dark:bg-red-600 dark:text-white dark:ring-red-700",
      tone === "muted" && "bg-muted text-muted-foreground",
    )}>{children}</span>
  );
}

/* ------------------------------ text cleaning ------------------------------ */

function TextCleaningSection({ lockedColumnId }: { lockedColumnId?: string }) {
  const dataset = useStudio((s) => s.dataset);
  const preparation = useStudio((s) => s.preparation);
  const setTextPreparation = useStudio((s) => s.setTextPreparation);
  if (!dataset) return null;
  const eligible = textOperationColumns(dataset.columns, preparation);
  const lockedColumn = lockedColumnId ? dataset.columns.find((column) => column.id === lockedColumnId) ?? null : null;
  return (
    <SectionCard id="clean-text" icon={<FileText className="size-4" />} title="Text cleaning" hint="Trim spaces and standardize capitalization.">
      {lockedColumn ? <ScopeChip column={lockedColumn} /> : null}
      <Toggle
        checked={preparation.text.trim}
        onCheckedChange={(trim) => setTextPreparation(lockedColumnId ? { trim, columnIds: [lockedColumnId] } : { trim })}
        label="Trim spaces at the start and end"
      />
      <Toggle
        checked={preparation.text.collapseSpaces}
        onCheckedChange={(collapseSpaces) => setTextPreparation(lockedColumnId ? { collapseSpaces, columnIds: [lockedColumnId] } : { collapseSpaces })}
        label="Collapse repeated spaces and line breaks"
      />
      <Field label="Capitalization">
        <Segmented
          label="Capitalization"
          value={preparation.text.caseMode}
          onChange={(caseMode) => setTextPreparation(lockedColumnId ? { caseMode, columnIds: [lockedColumnId] } : { caseMode })}
          options={[{ value: "none", label: "As-is" }, { value: "upper", label: "UPPER" }, { value: "lower", label: "lower" }, { value: "title", label: "Title" }]}
        />
      </Field>
      {!lockedColumnId ? <ColumnScope columns={eligible} selected={preparation.text.columnIds} onChange={(columnIds) => setTextPreparation({ columnIds })} /> : null}
    </SectionCard>
  );
}

/* ------------------------------ date cleaning ------------------------------ */

function DateSection({ lockedColumnId }: { lockedColumnId?: string }) {
  const dataset = useStudio((s) => s.dataset);
  const preparation = useStudio((s) => s.preparation);
  const setDatePreparation = useStudio((s) => s.setDatePreparation);
  if (!dataset) return null;
  const eligible = dateOperationColumns(dataset.columns, preparation);
  const lockedColumn = lockedColumnId ? dataset.columns.find((column) => column.id === lockedColumnId) ?? null : null;
  return (
    <SectionCard id="clean-dates" icon={<Calendar className="size-4" />} title="Date standardization" hint="Normalize dates to YYYY-MM-DD and retain any time.">
      {lockedColumn ? <ScopeChip column={lockedColumn} /> : null}
      <Toggle
        checked={preparation.dates.normalize}
        onCheckedChange={(normalize) => setDatePreparation(lockedColumnId ? { normalize, columnIds: [lockedColumnId] } : { normalize })}
        label="Normalize recognizable dates"
      />
      <Field label="Date order for ambiguous values like 03/04/2026" hint="Only used when a value could be either order; unambiguous dates are handled automatically.">
        <Segmented label="Date order" value={preparation.dates.order} onChange={(order) => setDatePreparation({ order })} options={[{ value: "dmy", label: "Day first" }, { value: "mdy", label: "Month first" }]} />
      </Field>
      {!lockedColumnId ? <ColumnScope columns={eligible} selected={preparation.dates.columnIds} onChange={(columnIds) => setDatePreparation({ columnIds })} /> : null}
      <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">Values that are not recognizable dates are left exactly as imported.</p>
    </SectionCard>
  );
}

/* ----------------------------- phone cleaning ------------------------------ */

function PhoneSection({ lockedColumnId }: { lockedColumnId?: string }) {
  const dataset = useStudio((s) => s.dataset);
  const preparation = useStudio((s) => s.preparation);
  const setPhonePreparation = useStudio((s) => s.setPhonePreparation);
  if (!dataset) return null;
  const lockedColumn = lockedColumnId ? dataset.columns.find((column) => column.id === lockedColumnId) ?? null : null;
  return (
    <SectionCard id="clean-phones" icon={<Phone className="size-4" />} title="Phone standardization" hint="Format phone numbers in phone-named columns. Existing country codes and extensions are preserved.">
      {lockedColumn ? <ScopeChip column={lockedColumn} /> : null}
      <Toggle
        checked={preparation.phones.enabled}
        onCheckedChange={(enabled) => setPhonePreparation(lockedColumnId ? { enabled, columnIds: [lockedColumnId] } : { enabled })}
        label="Standardize phone-style values"
      />
      <Field label="Style">
        <Segmented label="Phone style" value={preparation.phones.style} onChange={(style) => setPhonePreparation({ style })} options={[{ value: "compact", label: "9876543210" }, { value: "spaced", label: "98765 43210" }]} />
      </Field>
      <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">Spaced style splits 10-digit local numbers into two groups. International numbers keep their existing groups. Unrecognized values are left unchanged.</p>
      {!lockedColumnId ? <ColumnScope columns={dataset.columns.filter((column) => !column.calculated && ["text", "mixed", "number"].includes(column.type))} automaticIds={phoneOperationColumns(dataset.columns, { ...preparation, phones: { ...preparation.phones, columnIds: [] } }).map((column) => column.id)} selected={preparation.phones.columnIds} onChange={(columnIds) => setPhonePreparation({ columnIds })} /> : null}
    </SectionCard>
  );
}

/* ------------------------------ missing values ------------------------------ */

const STRATEGY_ORDER: MissingStrategy[] = ["leave", "custom", "zero", "mean", "median", "mode", "forward_fill", "backward_fill", "remove_rows"];

function MissingValuesSection({ missing, onError, lockedColumnId }: { missing: Record<string, number>; onError: (message: string | null) => void; lockedColumnId?: string }) {
  const dataset = useStudio((s) => s.dataset);
  const preparation = useStudio((s) => s.preparation);
  const setMissingDetection = useStudio((s) => s.setMissingDetection);
  const setMissingFillStrategy = useStudio((s) => s.setMissingFillStrategy);
  const clearMissingFill = useStudio((s) => s.clearMissingFill);
  const [markersText, setMarkersText] = useState(preparation.missing.detection.customMarkers.join(", "));
  const [customDraft, setCustomDraft] = useState<Record<string, string>>({});
  useEffect(() => {
    setMarkersText(preparation.missing.detection.customMarkers.join(", "));
  }, [preparation.missing.detection.customMarkers]);
  const datasetRows = dataset?.rows ?? [];
  const datasetColumns = dataset?.columns ?? [];
  const deferredPreparation = useDeferredValue(preparation);
  // Calculate proposed values for each selected fill strategy.
  const plan = useMemo(
    () => (dataset ? planMissingFills(datasetRows, datasetColumns, deferredPreparation) : null),
    [dataset, datasetRows, datasetColumns, deferredPreparation],
  );
  if (!dataset) return null;
  const rows = dataset.rows;
  const columns = dataset.columns.filter((column) => !column.calculated && (!lockedColumnId || column.id === lockedColumnId));
  const fillable = columns.filter((column) => (missing[column.id] ?? 0) > 0);
  const proposed = (columnId: string): string => {
    const rule = preparation.missing.fills[columnId];
    if (!rule || rule.strategy === "leave") return "—";
    if (plan) {
      for (const row of rows) {
        const fill = plan.fills.get(`${row.id}\u0000${columnId}`);
        if (fill !== undefined) return typeof fill === "string" ? `“${fill}”` : String(fill);
      }
      if (rule.strategy === "remove_rows") {
        const affected = rows.filter((row) => plan.removeRowIds.has(row.id)).length;
        return `removes ${affected.toLocaleString("en-US")} record${affected === 1 ? "" : "s"}`;
      }
    }
    if (rule.strategy === "custom") return rule.value === undefined || rule.value === null ? "enter a value below" : String(rule.value);
    if (rule.strategy === "zero") return "0";
    if (rule.strategy === "mode") return "(most frequent value)";
    if (rule.strategy === "forward_fill") return "(value from the record above)";
    if (rule.strategy === "backward_fill") return "(value from the record below)";
    return "—";
  };
  return (
    <SectionCard
      id="clean-missing"
      icon={<FileQuestion className="size-4" />}
      title="Missing values"
      hint="Blank cells, whitespace-only cells and configured markers. Zero and “No” are never treated as missing."
      badge={<Badge tone={fillable.length ? "danger" : "muted"}>{fillable.length ? `${fillable.length} column${fillable.length === 1 ? "" : "s"}` : "None found"}</Badge>}
    >
      {lockedColumnId ? null : (
        <div className="rounded-lg border border-border p-3">
          <Toggle
            checked={preparation.missing.detection.useStandardMarkers}
            onCheckedChange={(useStandardMarkers) => setMissingDetection({ useStandardMarkers })}
            label="Recognize standard markers (NULL, N/A, None, #N/A, …)"
          />
          <div className="mt-2">
            <Field label="Extra markers (comma-separated, exact match)" hint="Example: —, unknown, TBD. Values like 0, false or a plain hyphen are never assumed missing.">
              <Input
                value={markersText}
                onChange={(event) => setMarkersText(event.target.value)}
                onBlur={() => setMissingDetection({ customMarkers: markersText.split(",").map((marker) => marker.trim()).filter(Boolean) })}
                placeholder="—, unknown, TBD"
              />
            </Field>
          </div>
        </div>
      )}

      {fillable.length ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">{MODE_TIE_RULE}</p>
          {fillable.map((column) => {
            const count = missing[column.id] ?? 0;
            const percent = rows.length ? Math.round((count / rows.length) * 100) : 0;
            const rule = preparation.missing.fills[column.id];
            const strategy = rule?.strategy ?? "leave";
            const support = strategySupported(strategy, column);
            return (
              <div key={column.id} className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">{column.name}</span>
                    <span className="text-xs text-muted-foreground">{typeLabel(column.type)} · {count.toLocaleString("en-US")} missing ({percent}%) · {count.toLocaleString("en-US")} record(s) affected</span>
                  </div>
                  {rule ? <Badge tone="primary">{MISSING_STRATEGY_LABELS[strategy]}</Badge> : null}
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Replacement strategy">
                    <Select
                      aria-label={`Strategy for ${column.name}`}
                      value={strategy}
                      onChange={(event) => {
                        const next = event.target.value as MissingStrategy;
                        onError(setMissingFillStrategy(column.id, next, next === "custom" ? customDraft[column.id] : undefined));
                      }}
                    >
                      {STRATEGY_ORDER.map((option) => (
                        <option key={option} value={option}>{MISSING_STRATEGY_LABELS[option]}</option>
                      ))}
                    </Select>
                  </Field>
                  {strategy === "custom" ? (
                    <Field label="Replacement value">
                      <Input
                        aria-label={`Replacement value for ${column.name}`}
                        value={customDraft[column.id] ?? String(rule?.value ?? "")}
                        placeholder={column.type === "number" ? "e.g. 0" : "Replacement value"}
                        onChange={(event) => setCustomDraft((draft) => ({ ...draft, [column.id]: event.target.value }))}
                        onBlur={() => {
                          onError(setMissingFillStrategy(column.id, "custom", customDraft[column.id] ?? ""));
                        }}
                      />
                    </Field>
                  ) : (
                    <Field label="Proposed replacement"><div className="rounded-md bg-muted/60 px-3 py-2 text-sm text-foreground">{proposed(column.id)}</div></Field>
                  )}
                </div>
                {!support.ok && support.reason ? <p role="alert" className="mt-1 text-xs text-destructive">{support.reason}</p> : null}
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground">Applied on top of the current record order.</span>
                  {rule ? <Button variant="ghost" size="sm" onClick={() => { clearMissingFill(column.id); onError(null); }}>Clear rule</Button> : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-muted/60 px-3 py-5 text-center">
          <p className="text-sm font-medium text-foreground">No missing values detected</p>
          <p className="mt-1 text-xs text-muted-foreground">{lockedColumnId ? "This column has no blanks under the current marker settings." : "All source columns are populated under the current marker settings."}</p>
        </div>
      )}
    </SectionCard>
  );
}

function trimNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10000) / 10000);
}

/* -------------------------------- duplicates -------------------------------- */

function DuplicatesSection({ lockedColumnId }: { lockedColumnId?: string }) {
  const dataset = useStudio((s) => s.dataset);
  const preparation = useStudio((s) => s.preparation);
  const setDuplicates = useStudio((s) => s.setDuplicates);
  if (!dataset) return null;
  const mode = preparation.duplicates.mode;
  const columns = dataset.columns.filter((column) => !column.calculated);
  const lockedColumn = lockedColumnId ? dataset.columns.find((column) => column.id === lockedColumnId) ?? null : null;
  return (
    <SectionCard
      id="clean-duplicates"
      icon={<Layers className="size-4" />}
      title="Duplicate records"
      hint="Match full records, selected columns, or similar text."
    >
      {lockedColumn ? <ScopeChip column={lockedColumn} /> : null}
      <Field label="Matching mode">
        <Segmented
          label="Duplicate matching mode"
          value={mode}
          onChange={(value: DuplicateMode) => setDuplicates({ mode: value, ...(value === "exact" ? { columnIds: [] } : lockedColumnId ? { columnIds: [lockedColumnId] } : {}) })}
          options={[{ value: "off", label: "Off" }, { value: "exact", label: "Whole record" }, { value: "columns", label: "Chosen columns" }, { value: "similar", label: "Similar text" }]}
        />
      </Field>
      {mode === "columns" || mode === "similar" ? (
        lockedColumnId ? (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">Comparing on <strong className="font-semibold text-foreground">{lockedColumn?.name}</strong> only.</p>
        ) : (
          <ColumnScope
            columns={columns}
            selected={preparation.duplicates.columnIds}
            onChange={(columnIds) => setDuplicates({ columnIds })}
          />
        )
      ) : null}
      {mode === "similar" ? (
        <>
          <Field label="How similar must records be?">
            <Segmented label="Similarity tolerance" value={preparation.duplicates.tolerance} onChange={(tolerance: SimilarTolerance) => setDuplicates({ tolerance })} options={[{ value: "low", label: "Strict" }, { value: "medium", label: "Balanced" }, { value: "high", label: "Loose" }]} />
          </Field>
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">Similar matching ignores case, spaces, and punctuation. Changes can be undone in History.</p>
        </>
      ) : null}
      {mode !== "off" ? (
        <Field label="Which record to keep in each duplicate group">
          <Select aria-label="Keep policy" value={preparation.duplicates.keep} onChange={(event) => setDuplicates({ keep: event.target.value as DuplicateKeep })}>
            <option value="first">Keep the first record</option>
            <option value="last">Keep the last record</option>
            <option value="fewest_missing">Keep the record with the fewest missing values</option>
            <option value="most_complete">Keep the most complete record</option>
          </Select>
        </Field>
      ) : null}
    </SectionCard>
  );
}

/* ------------------------------ find & replace ------------------------------ */

function parseMapping(text: string): { from: string; to: string }[] | null {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return null;
  const entries: { from: string; to: string }[] = [];
  for (const line of lines) {
    const separator = line.includes("\t") ? "\t" : line.includes("=") ? "=" : line.includes(",") ? "," : null;
    if (!separator) return null;
    const index = line.indexOf(separator);
    const from = line.slice(0, index).trim();
    const to = line.slice(index + 1).trim();
    if (!from) return null;
    entries.push({ from, to });
  }
  return entries;
}

function ReplaceSection({ lockedColumnId }: { lockedColumnId?: string }) {
  const dataset = useStudio((s) => s.dataset);
  const rules = useStudio((s) => s.replacements);
  const addReplacement = useStudio((s) => s.addReplacement);
  const updateReplacement = useStudio((s) => s.updateReplacement);
  const removeReplacement = useStudio((s) => s.removeReplacement);
  const moveReplacement = useStudio((s) => s.moveReplacement);
  const setReplacementEnabled = useStudio((s) => s.setReplacementEnabled);
  const [mappingDraft, setMappingDraft] = useState<Record<string, string>>({});
  if (!dataset) return null;
  const columns = dataset.columns;
  const lockedColumn = lockedColumnId ? columns.find((column) => column.id === lockedColumnId) ?? null : null;
  const visibleRules = lockedColumnId
    ? rules.filter((rule) => rule.columnId === lockedColumnId || rule.columnId === "*")
    : rules;
  return (
    <SectionCard
      id="clean-replace"
      icon={<Replace className="size-4" />}
      title="Find and replace"
      hint="Ordered rules with exact, contains, prefix, suffix and regular-expression matching."
      badge={<Badge tone={rules.length ? "primary" : "muted"}>{lockedColumnId ? `${visibleRules.length} for this column` : `${rules.length} rule${rules.length === 1 ? "" : "s"}`}</Badge>}
    >
      {lockedColumn ? <ScopeChip column={lockedColumn} /> : null}
      <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
        Rules run top to bottom. Rules for calculated columns are applied after formulas and rewrite the calculated result.
      </p>
      {visibleRules.map((rule) => {
        const index = rules.findIndex((item) => item.id === rule.id);
        const validation = validateRule(rule, columns);
        const error = validation.ok ? null : validation.error;
        const mode = ruleMatchMode(rule);
        const mappingText = mappingDraft[rule.id] ?? (rule.mapping ?? []).map((entry) => `${entry.from} = ${entry.to}`).join("\n");
        const isCalculatedTarget = rule.columnId !== "*" && columns.find((column) => column.id === rule.columnId)?.calculated;
        return (
          <div key={rule.id} className={cn("rounded-xl border bg-card p-3.5 shadow-sm", error ? "border-destructive/50" : "border-border")}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Rule {index + 1}</span>
              <span className="flex items-center gap-1">
                <button type="button" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40" disabled={index === 0} onClick={() => moveReplacement(rule.id, -1)} aria-label={`Move rule ${index + 1} earlier`}><ChevronUp className="size-4" /></button>
                <button type="button" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-40" disabled={index === rules.length - 1} onClick={() => moveReplacement(rule.id, 1)} aria-label={`Move rule ${index + 1} later`}><ChevronDown className="size-4" /></button>
                <button type="button" className="inline-flex size-8 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors" onClick={() => removeReplacement(rule.id)} aria-label={`Remove replacement rule ${index + 1}`}><Trash2 className="size-4" /></button>
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Match mode">
                <Select
                  aria-label={`Match mode for rule ${index + 1}`}
                  value={mode}
                  onChange={(event) => updateReplacement(rule.id, { matchMode: event.target.value as Exclude<ReplaceRule["matchMode"], undefined>, wholeCell: event.target.value === "exact" })}
                >
                  <option value="contains">Contains</option>
                  <option value="exact">Exact cell</option>
                  <option value="starts">Starts with</option>
                  <option value="ends">Ends with</option>
                  <option value="regex">Regular expression</option>
                </Select>
              </Field>
              <Field label="Apply to column">
                {lockedColumnId ? (
                  <div className="flex h-9 w-full items-center rounded-lg border border-border bg-muted/50 px-3 text-sm text-foreground">{lockedColumn?.name}</div>
                ) : (
                  <Select aria-label={`Column for rule ${index + 1}`} value={rule.columnId} onChange={(event) => updateReplacement(rule.id, { columnId: event.target.value })}>
                    <option value="*">All columns</option>
                    {columns.map((column) => <option key={column.id} value={column.id}>{column.name}{column.calculated ? " (calculated)" : ""}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Find"><Input aria-label={`Find text for rule ${index + 1}`} value={rule.find} onChange={(event) => updateReplacement(rule.id, { find: event.target.value })} /></Field>
              <Field label="Replace with"><Input aria-label={`Replacement for rule ${index + 1}`} value={rule.replace} onChange={(event) => updateReplacement(rule.id, { replace: event.target.value })} /></Field>
            </div>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              <div className="rounded-lg bg-muted/60 px-3 py-2.5"><Toggle checked={rule.caseSensitive} onCheckedChange={(caseSensitive) => updateReplacement(rule.id, { caseSensitive })} label="Match letter case" /></div>
              <div className="rounded-lg bg-muted/60 px-3 py-2.5"><Toggle checked={rule.enabled !== false} onCheckedChange={(enabled) => setReplacementEnabled(rule.id, enabled)} label="Rule active" /></div>
            </div>
            <details className="mt-3 rounded-lg border border-border px-3 py-2.5">
              <summary className="cursor-pointer text-xs font-medium text-foreground">Mapping table (optional)</summary>
              <p className="mt-1.5 text-[11px] text-muted-foreground">One entry per line: <code>old = new</code>. Replaces the Find/Replace fields above.</p>
              <TextArea
                className="mt-2 min-h-16"
                aria-label={`Mapping table for rule ${index + 1}`}
                value={mappingText}
                placeholder={"Pending = Open\nCompleted = Done"}
                onChange={(event) => setMappingDraft((draft) => ({ ...draft, [rule.id]: event.target.value }))}
                onBlur={() => {
                  const parsed = parseMapping(mappingText);
                  if (parsed) updateReplacement(rule.id, { mapping: parsed });
                  else if (mappingText.trim() === "") updateReplacement(rule.id, { mapping: undefined });
                }}
              />
            </details>
            {error ? <p role="alert" className="mt-2.5 text-xs text-destructive">{error}</p> : null}
            {isCalculatedTarget ? <p className="mt-2.5 text-xs text-amber-700 dark:text-amber-400">This rule rewrites a calculated column's results after formulas run.</p> : null}
          </div>
        );
      })}
      {lockedColumnId ? (
        visibleRules.length === 0 ? <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">No rules target this column yet.</p> : null
      ) : null}
      <Button variant="outline" className="h-10 w-full border-dashed" onClick={() => addReplacement(lockedColumnId)}>
        {lockedColumnId ? `Add rule for ${lockedColumn?.name ?? "this column"}` : "Add replacement rule"}
      </Button>
    </SectionCard>
  );
}

export { SectionCard, Badge };
