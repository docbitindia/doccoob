import { Calculator, Check, ChevronDown, ChevronUp, ChevronsDownUp, ChevronsUpDown, Pencil, Plus, Trash2, X, ListFilter, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";

import { formatCell, typeLabel } from "@/lib/docbit/format.ts";
import { FORMULA_FUNCTIONS, FUNCTION_CATEGORIES } from "@/lib/docbit/function-library.ts";
import { evalFormula, lintFormula } from "@/lib/docbit/formula.ts";
import { missingValueCounts } from "@/lib/docbit/missing.ts";
import type { AggOp, ColumnType, ToolId } from "@/lib/docbit/types.ts";
import type { OrganizeCategory, PrimarySection } from "@/lib/docbit/workspace.ts";
import { MAX_GROUP_LEVELS } from "@/lib/docbit/types.ts";
import { activeLevelCount, normalizeLevels } from "@/lib/docbit/group-levels.ts";
import { arrangeOptionLabel } from "@/lib/docbit/arrange-columns.ts";
import { Button, Field, Input, Segmented, Select, SearchableSelect, TextArea, Toggle } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useStudio } from "@/store/studio";

import { useIssues, useProcessed } from "./use-processed";
import { useArrangeColumns } from "./arrange-shared";
import { ColumnInsights } from "./column-insights";
import { CleanPanel } from "./clean-panel";
import { FilterPanel } from "./filter-panel";
import { SortPanel } from "./sort-panel";
import { TypeManagerPanel } from "./type-panel";
import { QualitySection } from "./quality-section";
import { commitActiveCellBeforeNavigation } from "./cell-edit-navigation";

const TOOLS: { id: ToolId; label: string; hint: string }[] = [
  { id: "overview", label: "Overview", hint: "What DocBit found in this file." },
  { id: "columns", label: "Columns", hint: "Choose, rename, reorder and manage column types. The file itself is unchanged." },
  { id: "filter", label: "Filter", hint: "Keep only the records you want in the report." },
  { id: "sort", label: "Sort", hint: "Order records. You can also click a column heading." },
  { id: "clean", label: "Clean", hint: "Previewed, reversible cleaning and preparation. The import stays as it was." },
  { id: "formula", label: "Formula", hint: "Add a column from values you already have." },
  { id: "groups", label: "Groups", hint: "Organize records into sections and configure summary rows." },
  { id: "format", label: "Format", hint: "Control how each column is written." },
  { id: "report", label: "PDF Studio", hint: "Open the visual document canvas to design and generate the PDF." },
];

export function toolMeta(id: ToolId) {
  return TOOLS.find((tool) => tool.id === id) ?? TOOLS[0];
}

/** Heading shown above the inspector — also used by the mobile bottom sheet. */
export function inspectorHeading(tool: ToolId, primarySection: PrimarySection, organizeCategory: OrganizeCategory): { label: string; hint: string } {
  if (primarySection === "organize" && organizeCategory === "arrange") return { label: "Arrange", hint: "Filter, sort, group and summarize records in one place." };
  if (primarySection === "organize" && organizeCategory === "calculate") return { label: "Calculate", hint: "Create calculated fields from your dataset." };
  if (primarySection === "overview" && tool === "columns") return { label: "Data", hint: "Manage columns, types and how they appear in the dataset and reports." };
  if (primarySection === "pdf-report" && tool === "report") return { label: "PDF Studio", hint: "Design the document visually and generate the finished PDF." };
  return toolMeta(tool);
}

export function Inspector({ sheet = false }: { sheet?: boolean }) {
  const tool = useStudio((s) => s.tool);
  const primarySection = useStudio((s) => s.primarySection);
  const organizeCategory = useStudio((s) => s.organizeCategory);
  const meta = inspectorHeading(tool, primarySection, organizeCategory);
  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      {/* In the mobile bottom sheet the title/subheading live in the sheet header. */}
      {sheet ? null : (
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold text-foreground">{meta.label}</h2>
          <p className="mt-0.5 text-[0.8rem] text-muted-foreground">{meta.hint}</p>
        </div>
      )}
      <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", primarySection === "overview" || tool === "clean" || (primarySection === "organize" && (organizeCategory === "arrange" || organizeCategory === "calculate")) ? "bg-background px-3 py-3" : "px-4 py-3")}>
        {tool === "overview" && <OverviewPanel />}
        {primarySection === "organize" && organizeCategory === "arrange" && <ArrangePanel />}
        {tool === "columns" && <ColumnsPanel />}
        {primarySection !== "organize" && tool === "sort" && <SortPanel />}
        {tool === "clean" && <CleanPanel />}
        {tool === "formula" && primarySection === "organize" && organizeCategory === "calculate" && <CalculatePanel />}
        {tool === "formula" && primarySection !== "organize" && <FormulaPanel />}
        {primarySection !== "organize" && tool === "groups" && <GroupsPanel />}
        {tool === "format" && <FormatPanel />}
        {tool === "report" && <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">PDF creation is handled in the visual PDF Studio. Use the PDF Studio destination to edit the document and generate its PDF.</div>}
      </div>
    </div>
  );
}

export function OverviewPanel() {
  const dataset = useStudio((s) => s.dataset);
  const includeStructural = useStudio((s) => s.includeStructural);
  const setIncludeStructural = useStudio((s) => s.setIncludeStructural);
  const replacements = useStudio((s) => s.replacements);
  const preparation = useStudio((s) => s.preparation);
  const filters = useStudio((s) => s.filters);
  const sorts = useStudio((s) => s.sorts);
  const groups = useStudio((s) => s.groups);
  const search = useStudio((s) => s.search);
  const setTool = useStudio((s) => s.setTool);
  const resetSteps = useStudio((s) => s.resetSteps);
  const applyPreset = useStudio((s) => s.applyPreset);
  const processed = useProcessed();
  const issues = useIssues();
  if (!dataset || !processed) return null;

  const errors = issues.filter((issue) => issue.level === "error");
  const warnings = issues.filter((issue) => issue.level === "warning");
  const missing = missingValueCounts(processed.rows, processed.columns);
  const missingCells = Object.values(missing).reduce<number>((sum, count) => sum + count, 0);
  const visibleCount = processed.included.length;
  const hiddenCount = dataset.columns.length - visibleCount;
  const calculatedCount = processed.columns.filter((column) => column.calculated).length;
  const activeSteps = [
    replacements.length > 0
      || preparation.text.trim || preparation.text.collapseSpaces || preparation.text.caseMode !== "none"
      || preparation.dates.normalize || preparation.phones.enabled
      || preparation.duplicates.mode !== "off"
      || Object.keys(preparation.missing.fills).length > 0
      ? "Cleaning" : "",
    calculatedCount > 0 ? "Calculated" : "",
    filters.conditions.length > 0 || Boolean(search.trim()) ? "Filtering" : "",
    sorts.length > 0 ? "Sorting" : "",
    groups.columnIds.filter(Boolean).length > 0 ? "Grouping" : "",
  ].filter(Boolean);
  const preset = dataset.meta.sampleId === "sales" ? "Apply the Kashmir example" : dataset.meta.sampleId === "exams" ? "Add percentages and group" : dataset.meta.sampleId === "inventory" ? "Clean status and summarize" : "";
  const stats = processed.preparationStats;
  const preparationActions = stats.trimmedValues + stats.caseChanges + stats.normalizedDates + stats.standardizedPhones + stats.filledMissing + stats.rowsRemovedForMissing + stats.duplicatesRemoved;

  const goTo = (tool: string) => { if (commitActiveCellBeforeNavigation()) setTool(tool as never); };

  return <div className="flex flex-col gap-3 text-foreground">
    {/* Compact dataset summary — single source of truth at a glance */}
    <div className="rounded-2xl bg-gradient-to-br from-[#10213E] to-[#1C477A] p-4 text-white shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-blue-200">Workspace overview</p>
          <h3 className="mt-1 truncate text-base font-semibold">{dataset.meta.fileName}</h3>
        </div>
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-card/10"><Calculator className="size-4"/></span>
      </div>
      <div className="mt-3.5 grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-card/10 p-2.5"><p className="text-[10px] text-blue-100/80">Source rows</p><p className="mt-1 text-lg font-semibold tabular-nums">{dataset.rows.length.toLocaleString("en-US")}</p></div>
        <div className="rounded-xl bg-card/10 p-2.5"><p className="text-[10px] text-blue-100/80">Matching rows</p><p className="mt-1 text-lg font-semibold tabular-nums">{processed.matchCount.toLocaleString("en-US")}</p></div>
        <div className="rounded-xl bg-card/10 p-2.5"><p className="text-[10px] text-blue-100/80">Visible fields</p><p className="mt-1 text-lg font-semibold tabular-nums">{visibleCount}<span className="text-xs font-normal text-blue-100/70">/{dataset.columns.length}</span></p></div>
      </div>
    </div>

    {/* Quick actions — fastest path to the essential tools */}
    <section className="rounded-2xl border border-border bg-card p-3.5 shadow-sm">
      <h3 className="text-sm font-semibold">Quick actions</h3>
      <p className="mt-0.5 text-[11px] text-muted-foreground">Jump to a tool without losing your dataset.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => goTo("clean")} className="group rounded-xl border border-border p-3 text-left transition hover:border-ring/40 hover:bg-muted/40"><Sparkles className="size-4 text-blue-600 dark:text-blue-400"/><span className="mt-2 block text-xs font-semibold">Clean data</span><span className="mt-0.5 block text-[10px] text-muted-foreground">Missing values, duplicates, text</span></button>
        <button type="button" onClick={() => goTo("filter")} className="group rounded-xl border border-border p-3 text-left transition hover:border-ring/40 hover:bg-muted/40"><ListFilter className="size-4 text-blue-600 dark:text-blue-400"/><span className="mt-2 block text-xs font-semibold">Filter &amp; arrange</span><span className="mt-0.5 block text-[10px] text-muted-foreground">Select and order records</span></button>
        <button type="button" onClick={() => goTo("formula")} className="group rounded-xl border border-border p-3 text-left transition hover:border-ring/40 hover:bg-muted/40"><Calculator className="size-4 text-blue-600 dark:text-blue-400"/><span className="mt-2 block text-xs font-semibold">Calculate</span><span className="mt-0.5 block text-[10px] text-muted-foreground">Create derived fields</span></button>
        <button type="button" onClick={() => goTo("report")} className="group rounded-xl border border-border p-3 text-left transition hover:border-ring/40 hover:bg-muted/40"><Check className="size-4 text-blue-600 dark:text-blue-400"/><span className="mt-2 block text-xs font-semibold">Generate PDF</span><span className="mt-0.5 block text-[10px] text-muted-foreground">Review and export</span></button>
      </div>
    </section>

    {/* Status strip — what is active and what needs attention */}
    <section className="rounded-2xl border border-border bg-card p-3.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Status</h3>
        {errors.length ? <span className="rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">{errors.length} blocking</span> : <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">Ready</span>}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {activeSteps.length ? activeSteps.map((step) => <span key={step} className="rounded-full bg-blue-500/10 px-2.5 py-1 text-[10px] font-semibold text-blue-700 dark:text-blue-300">{step}</span>) : <span className="rounded-full bg-muted px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">No steps active</span>}
        {missingCells > 0 ? <span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300">{missingCells.toLocaleString("en-US")} missing cells</span> : null}
        {hiddenCount > 0 ? <span className="rounded-full bg-muted px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">{hiddenCount} hidden field{hiddenCount === 1 ? "" : "s"}</span> : null}
      </div>
      {warnings.length ? <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{warnings.length} non-blocking observation{warnings.length === 1 ? "" : "s"} — see Data quality below.</p> : null}
    </section>

    <QualitySection />

    {/* Collapsible preparation detail — available on demand, not always expanded */}
    <details className="rounded-2xl border border-border bg-card px-3.5 py-3 shadow-sm">
      <summary className="cursor-pointer text-sm font-semibold text-foreground">Preparation activity</summary>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Only active operations are listed; no changes are inferred.</p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg bg-muted/50 p-2.5"><span className="block text-muted-foreground">Replacement rules</span><strong className="mt-1 block text-sm tabular-nums">{replacements.length} <span className="text-[10px] font-normal text-muted-foreground">· {processed.replacementHits} matches</span></strong></div>
        <div className="rounded-lg bg-muted/50 p-2.5"><span className="block text-muted-foreground">Preparation changes</span><strong className="mt-1 block text-sm tabular-nums">{preparationActions.toLocaleString("en-US")}</strong></div>
      </div>
      <p className="mt-2.5 text-[11px] leading-relaxed text-muted-foreground">
        {stats.trimmedValues.toLocaleString("en-US")} trimmed · {stats.normalizedDates.toLocaleString("en-US")} dates · {stats.standardizedPhones.toLocaleString("en-US")} phones · {stats.filledMissing.toLocaleString("en-US")} filled · {stats.rowsRemovedForMissing.toLocaleString("en-US")} removed for missing · {stats.duplicatesRemoved.toLocaleString("en-US")} duplicates removed.
      </p>
      {dataset.meta.structuralCount > 0 ? (
        <label className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 text-xs">
          <span><strong className="block text-foreground">Heading / structural rows</strong><span className="text-muted-foreground">{dataset.meta.structuralCount} detected in the source</span></span>
          <Toggle checked={includeStructural} onCheckedChange={setIncludeStructural} label="Include"/>
        </label>
      ) : null}
    </details>

    {errors.length ? (
      <section className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-3.5 shadow-sm">
        <h3 className="text-sm font-semibold text-foreground">Blocking issues</h3>
        <ul className="mt-2 flex flex-col gap-1.5">
          {errors.slice(0, 4).map((issue, index) => <li key={index} className="text-sm text-destructive">{issue.message}</li>)}
        </ul>
      </section>
    ) : null}

    <details className="rounded-2xl border border-border bg-card px-3.5 py-3 shadow-sm">
      <summary className="cursor-pointer text-sm font-semibold text-foreground">Column insights</summary>
      <div className="mt-3"><ColumnInsights/></div>
    </details>

    <div className="flex flex-col gap-2">
      {preset ? <Button variant="outline" onClick={applyPreset}>{preset}</Button> : null}
      <Button variant="ghost" onClick={() => { if (window.confirm("Reset filters, formulas, cleaning rules and grouping for this workspace? Your source file will remain unchanged.")) resetSteps(); }}>Reset preparation steps</Button>
    </div>
  </div>;
}

function ColumnsPanel() {
  const dataset = useStudio((s) => s.dataset);
  const updateColumn = useStudio((s) => s.updateColumn);
  const moveColumn = useStudio((s) => s.moveColumn);
  const showAllColumns = useStudio((s) => s.showAllColumns);
  const [showTypes, setShowTypes] = useState(true);
  if (!dataset) return null;
  const visibleColumns = dataset.columns.filter((item) => item.included);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Button variant="outline" onClick={showAllColumns}>Show all columns</Button>
        <Button variant={showTypes ? "primary" : "outline"} onClick={() => setShowTypes((value) => !value)} aria-expanded={showTypes}>Column types</Button>
      </div>
      {showTypes ? <TypeManagerPanel /> : null}
      {dataset.columns.map((column) => {
        const visibleIndex = visibleColumns.findIndex((item) => item.id === column.id);
        return (
        <div key={column.id} className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
          <div className="flex items-center gap-2">
            <Toggle checked={column.included} onCheckedChange={(included) => updateColumn(column.id, { included })} label={column.included ? "In report" : "Hidden"} />
          </div>
          <div className="mt-3">
            <Input aria-label={`Name for ${column.sourceName}`} value={column.name} onChange={(event) => updateColumn(column.id, { name: event.target.value })} />
          </div>
          <div className="mt-2.5 flex items-center justify-between text-xs text-muted-foreground">
            <span>{typeLabel(column.type)}{column.calculated ? " · calculated" : ""}</span>
            <span className="flex gap-1">
              <button type="button" aria-label="Move up" disabled={!column.included || visibleIndex <= 0} className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40" onClick={() => moveColumn(column.id, -1)}>
                <ChevronUp className="size-4" />
              </button>
              <button type="button" aria-label="Move down" disabled={!column.included || visibleIndex < 0 || visibleIndex === visibleColumns.length - 1} className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40" onClick={() => moveColumn(column.id, 1)}>
                <ChevronDown className="size-4" />
              </button>
            </span>
          </div>
        </div>
      );
      })}
    </div>
  );
}

export function ArrangePanel() {
  const tool = useStudio((state) => state.tool);
  const setTool = useStudio((state) => state.setTool);
  const filters = useStudio((s) => s.filters);
  const sorts = useStudio((s) => s.sorts);
  const groups = useStudio((s) => s.groups);
  const totals = useStudio((s) => s.totals);
  const routeSelected = tool === "sort" ? "sort" : tool === "groups" ? "groups" : "filter";
  const [selected, setSelected] = useState<"filter" | "sort" | "groups" | "summaries">(routeSelected);
  useEffect(() => setSelected(routeSelected), [routeSelected]);
  const counts = {
    filter: filters.conditions.length,
    sort: sorts.length,
    groups: groups.columnIds.filter(Boolean).length,
    summaries: totals.aggs.length + (totals.includeRecordCount ? 1 : 0),
  };
  const labels = {
    filter: "Filter",
    sort: "Sort",
    groups: "Group",
    summaries: "Totals",
  } as const;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3">
        {/* Single entry point for Filter / Sort / Group: one inline sub-tab
            switcher with live counts, shared by desktop and the mobile sheet. */}
        <div className="flex items-center gap-1 border-b border-border">
          {(["filter", "sort", "groups", "summaries"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => { if (!commitActiveCellBeforeNavigation()) return; setSelected(value); if (value === "filter" || value === "sort" || value === "groups") setTool(value); }}
              aria-pressed={selected === value}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 border-b-2 px-2 py-2.5 text-xs font-medium transition-colors",
                selected === value ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {labels[value]}
              {counts[value] > 0 ? <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums", selected === value ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground")}>{counts[value]}</span> : null}
            </button>
          ))}
        </div>
        <div className="pt-3">
          <div>{selected === "sort" ? <SortPanel /> : selected === "groups" ? <GroupsPanel /> : selected === "summaries" ? <SummaryTotalsPanel /> : <FilterPanel />}</div>
        </div>
      </div>
    </div>
  );
}

function FormulaPanel() {
  const dataset = useStudio((s) => s.dataset);
  const addCalc = useStudio((s) => s.addCalc);
  const updateCalc = useStudio((s) => s.updateCalc);
  const removeCalc = useStudio((s) => s.removeCalc);
  const calculationSourceColumnId = useStudio((s) => s.calculationSourceColumnId);
  const setCalculationSourceColumn = useStudio((s) => s.setCalculationSourceColumn);
  const processed = useProcessed();
  const [name, setName] = useState("");
  const [formula, setFormula] = useState("");
  const [mode, setMode] = useState<"guided" | "advanced">("guided");
  const [operation, setOperation] = useState("multiply");
  const [firstId, setFirstId] = useState("");
  const [secondId, setSecondId] = useState("");
  useEffect(() => {
    if (!calculationSourceColumnId || !dataset) return;
    const source = dataset.columns.find((column) => column.id === calculationSourceColumnId && !column.calculated);
    if (source) {
      setMode("guided");
      setFirstId(source.id);
      const next = dataset.columns.find((column) => !column.calculated && column.id !== source.id);
      setSecondId(next?.id ?? "");
    }
    setCalculationSourceColumn(null);
  }, [calculationSourceColumnId, dataset, setCalculationSourceColumn]);
  if (!dataset || !processed) return null;
  const calculated = dataset.columns.filter((column) => column.calculated);
  const firstColumn = dataset.columns.find((column) => column.id === firstId) ?? dataset.columns.find((column) => !column.calculated);
  const secondColumn = dataset.columns.find((column) => column.id === secondId && column.id !== firstColumn?.id) ?? dataset.columns.find((column) => !column.calculated && column.id !== firstColumn?.id);
  const ref = (column: typeof firstColumn) => column ? `[${column.name}]` : "";
  const guidedFormula = (() => {
    if (!firstColumn || !secondColumn) return "";
    const a = ref(firstColumn);
    const b = ref(secondColumn);
    switch (operation) {
      case "add": return `${a} + ${b}`;
      case "subtract": return `${a} - ${b}`;
      case "divide": return `${a} / ${b}`;
      case "percentage": return `IF(${b} = 0, 0, (${a} / ${b}) * 100)`;
      case "concatenate": return `CONCAT(${a}, " ", ${b})`;
      case "if_greater": return `IF(${a} > ${b}, "Yes", "No")`;
      default: return `${a} * ${b}`;
    }
  })();
  const activeFormula = mode === "guided" ? guidedFormula : formula;
  const formulaIssue = activeFormula ? lintFormula(activeFormula, dataset.columns) : "Choose the columns and calculation first.";
  const previewRow = processed.rows[0];
  let previewValue: string = "Not available";
  if (previewRow && !formulaIssue) {
    try {
      const value = evalFormula(activeFormula, (columnName) => {
        const column = dataset.columns.find((item) => item.name.toLowerCase() === columnName.toLowerCase() || item.sourceName.toLowerCase() === columnName.toLowerCase());
        return column ? previewRow.cells[column.id] ?? null : null;
      });
      previewValue = value === null ? "Blank" : String(value);
    } catch (error) { previewValue = error instanceof Error ? error.message : "Preview failed"; }
  }
  function createFormula() {
    if (!name.trim() || !activeFormula || formulaIssue) return;
    addCalc(name, activeFormula);
    setName("");
    setFormula("");
  }
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2">
        <div className="flex flex-col gap-1">
          <div role="group" aria-label="Formula mode" className="grid grid-cols-2 border-b border-border">
            {([{ value: "guided", label: "Easy builder" }, { value: "advanced", label: "Advanced" }] as const).map((item) => <button key={item.value} type="button" aria-pressed={mode === item.value} onClick={() => setMode(item.value)} className={cn("min-h-10 border-b-2 px-3 text-xs font-medium transition-colors", mode === item.value ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>{item.label}</button>)}
          </div>
        </div>
        <Field label="New column name"><Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Total revenue" /></Field>
        {mode === "guided" ? (
          <div className="flex flex-col gap-3">
            <Field label="Calculation">
              <Select value={operation} onChange={(event) => setOperation(event.target.value)}>
                <option value="multiply">Multiply (quantity × price)</option>
                <option value="add">Add two values</option>
                <option value="subtract">Subtract values</option>
                <option value="divide">Divide values</option>
                <option value="percentage">Calculate percentage</option>
                <option value="concatenate">Join text values</option>
                <option value="if_greater">Compare two values</option>
              </Select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="First column">
                <SearchableSelect ariaLabel="First calculation column" value={firstColumn?.id ?? ""} searchPlaceholder="Search columns…" placeholder="Choose a column" options={dataset.columns.filter((column) => !column.calculated).map((column) => ({ value: column.id, label: column.name }))} onValueChange={setFirstId} />
              </Field>
              <Field label="Second column">
                <SearchableSelect ariaLabel="Second calculation column" value={secondColumn?.id ?? ""} searchPlaceholder="Search columns…" placeholder="Choose a column" options={dataset.columns.filter((column) => !column.calculated && column.id !== firstColumn?.id).map((column) => ({ value: column.id, label: column.name }))} onValueChange={setSecondId} />
              </Field>
            </div>
            <div className="rounded-lg bg-muted/60 p-3">
              <p className="text-[0.68rem] font-semibold uppercase tracking-wide text-muted-foreground">Generated formula</p>
              <code className="mt-1 block break-words text-xs text-foreground">{guidedFormula || "Select two columns"}</code>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Field label="Formula" hint="Reference columns using square brackets, for example [Quantity] * [Unit Price].">
              <TextArea value={formula} onChange={(event) => setFormula(event.target.value)} placeholder="[Quantity] * [Unit Price]" />
            </Field>
            <div className="flex flex-wrap gap-1.5">
              {dataset.columns.slice(0, 20).map((column) => (
                <button key={column.id} type="button" className="rounded-md bg-muted px-2 py-1 text-xs text-foreground hover:bg-accent transition-colors" onClick={() => setFormula((current) => `${current}${current && !current.endsWith(" ") ? " " : ""}[${column.name}]`)}>{column.name}</button>
              ))}
            </div>
          </div>
        )}
        {formulaIssue ? <p role="alert" className="text-xs text-destructive">{formulaIssue}</p> : <p className="text-xs text-muted-foreground">First-row preview: <strong className="text-foreground">{previewValue}</strong></p>}
        <Button disabled={!name.trim() || Boolean(formulaIssue)} onClick={createFormula}>Add calculated column</Button>
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Calculated columns</h3>
        {calculated.length ? calculated.map((column) => {
          const error = processed.formulaErrors[column.id];
          const samples = processed.rows.slice(0, 3).map((row) => formatCell(row.cells[column.id] ?? null, processed.columns.find((item) => item.id === column.id) ?? column));
          return (
            <div key={column.id} className="flex flex-col gap-2.5 border-t border-border py-3">
              <div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{column.name}</span><span className="text-[0.68rem] text-muted-foreground">Read-only result</span></div>
              <TextArea aria-label={`Formula for ${column.name}`} value={column.calculated?.formula ?? ""} onChange={(event) => updateCalc(column.id, event.target.value)} />
              {error ? <p className="text-xs text-destructive">{error}</p> : <p className="text-xs text-muted-foreground">Preview: {samples.filter(Boolean).join(", ") || "blank"}</p>}
              <Button variant="danger" size="sm" onClick={() => removeCalc(column.id)}>Remove calculation</Button>
            </div>
          );
        }) : <p className="text-xs text-muted-foreground">No calculated columns yet.</p>}
      </section>
      <details className="rounded-xl border border-border bg-card px-3.5 py-3">
        <summary className="cursor-pointer text-sm font-medium text-foreground">Formula function library ({FORMULA_FUNCTIONS.length})</summary>
        <div className="mt-3 flex flex-col gap-3">
          {FUNCTION_CATEGORIES.map((category) => (
            <div key={category}>
              <h4 className="mb-1.5 text-xs font-semibold text-foreground">{category}</h4>
              <div className="flex flex-col gap-2">
                {FORMULA_FUNCTIONS.filter((item) => item.category === category).map((item) => (
                  <button key={item.name} type="button" className="rounded-lg bg-muted p-2.5 text-left hover:bg-accent transition-colors" onClick={() => { setMode("advanced"); setFormula(item.example); }}>
                    <code className="text-xs font-semibold text-foreground">{item.syntax}</code>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{item.description}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </details>
      <p className="text-xs text-muted-foreground">Calculated columns are generated from the current dataset. They cannot be edited directly in the data grid.</p>
    </div>
  );
}

export function CalculatePanel() {
  return (
    <div className="flex flex-col gap-3">
      <div className="mb-1 flex items-center gap-2"><Calculator className="size-4 text-primary"/><div><h3 className="text-sm font-semibold text-foreground">Calculated fields</h3><p className="text-[11px] text-muted-foreground">Create new columns from values already in your dataset.</p></div></div>
      <FormulaPanel />
    </div>
  );
}

const TOTAL_OPERATIONS: { value: AggOp; label: string }[] = [
  { value: "sum", label: "Sum" },
  { value: "avg", label: "Average" },
  { value: "min", label: "Minimum" },
  { value: "max", label: "Maximum" },
  { value: "median", label: "Median" },
  { value: "range", label: "Range" },
  { value: "stddev", label: "Population standard deviation" },
  { value: "count_values", label: "Count values" },
  { value: "distinct_count", label: "Count unique values" },
];

function EditableTotalLabel({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const unchanged = draft.trim() === (value || label);
  function save() {
    if (!unchanged) onChange(draft.trim() || label);
    setEditing(false);
  }
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      {editing ? (
        <>
          <Input autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") save(); if (event.key === "Escape") setEditing(false); }} className="h-8 max-w-48 text-sm" />
          {!unchanged ? <><button type="button" title="Save label" aria-label="Save label" onClick={save} className="rounded-md p-1.5 text-primary hover:bg-primary/10"><Check className="size-4"/></button><button type="button" title="Cancel label edit" aria-label="Cancel label edit" onClick={() => { setDraft(value || label); setEditing(false); }} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"><X className="size-4"/></button></> : null}
        </>
      ) : (
        <>
          <span className="truncate text-sm font-semibold text-foreground">{value || label}</span>
          <button type="button" title={`Edit ${label.toLowerCase()} label`} aria-label={`Edit ${label.toLowerCase()} label`} onClick={() => { setDraft(value || label); setEditing(true); }} className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><Pencil className="size-3.5"/></button>
        </>
      )}
    </div>
  );
}

function SummaryTotalsPanel() {
  const dataset = useStudio((state) => state.dataset);
  const totals = useStudio((state) => state.totals);
  const groups = useStudio((state) => state.groups);
  const updateTotals = useStudio((state) => state.updateTotals);
  const setTotalAgg = useStudio((state) => state.setTotalAgg);
  const processed = useProcessed();
  if (!dataset || !processed) return null;
  // The processing engine infers each column's type from the complete cleaned
  // dataset before filters are applied. Use that stable type so numeric options
  // remain available even when the current filter temporarily returns zero rows.
  const numericColumns = processed.included.filter((column) => column.type === "number");
  const activeGroupCount = activeLevelCount(groups.columnIds);
  const selectedCount = totals.aggs.length;
  const hasTotals = selectedCount > 0;
  const changeTotalColumn = (columnId: string, enabled: boolean) => {
    setTotalAgg(columnId, enabled ? "sum" : "none");
    if (!enabled && selectedCount === 1) {
      updateTotals({ showSubtotals: false, showGrandTotal: false, includeRecordCount: false });
    }
  };
  return (
      <div className="min-w-0 px-3">
        <div className="pt-0 pb-3">
          <div className="grid grid-cols-1 gap-2 sm:flex sm:items-start sm:justify-between sm:gap-3">
            <div className="min-w-0 flex-1">
              <EditableTotalLabel label="Subtotal" value={totals.subtotalLabel} onChange={(subtotalLabel) => updateTotals({ subtotalLabel })}/>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Add a subtotal row after each group.</p>
            </div>
            <Toggle checked={totals.showSubtotals} onCheckedChange={(showSubtotals) => updateTotals({ showSubtotals })} disabled={activeGroupCount === 0 || !hasTotals} label="Show subtotals" />
          </div>
          {activeGroupCount === 0 ? <p className="border-l-2 border-amber-500 pl-2.5 text-xs leading-5 text-muted-foreground">Add a group to enable subtotals.</p> : null}
        </div>
        <div className="grid grid-cols-1 gap-2 border-t border-border py-3 sm:flex sm:items-start sm:justify-between sm:gap-3">
            <div className="min-w-0 flex-1">
              <EditableTotalLabel label="Grand total" value={totals.grandLabel} onChange={(grandLabel) => updateTotals({ grandLabel })}/>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Add one final total row.</p>
              <p className="mt-1 text-[11px] text-muted-foreground">{selectedCount} {selectedCount === 1 ? "column" : "columns"} selected</p>
            </div>
            <Toggle checked={totals.showGrandTotal} onCheckedChange={(showGrandTotal) => updateTotals({ showGrandTotal })} disabled={!hasTotals} label="Show grand total" />
          </div>
        <label className="flex items-center justify-between gap-2 border-y border-border py-3 text-sm font-medium text-foreground">
          <span>Include record count</span>
          <input type="checkbox" checked={totals.includeRecordCount} disabled={!hasTotals} onChange={(event) => updateTotals({ includeRecordCount: event.target.checked })} className="size-4 accent-blue-600 disabled:cursor-not-allowed disabled:opacity-40"/>
        </label>
        <div className="space-y-2 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Columns to total</h4>
            <span className="text-[10px] text-muted-foreground">{selectedCount} of {numericColumns.length}</span>
          </div>
          <p className="text-xs text-muted-foreground">Choose numeric columns and how to aggregate them.</p>
          {numericColumns.length ? <div className="divide-y divide-border border-y border-border">
            {numericColumns.map((column) => {
              const current = totals.aggs.find((agg) => agg.columnId === column.id);
              return <div key={column.id} className="flex min-w-0 items-center gap-2.5 py-2.5">
                <input type="checkbox" aria-label={`Include ${column.name} in totals`} checked={Boolean(current)} onChange={(event) => changeTotalColumn(column.id, event.target.checked)} className="size-4 shrink-0 accent-blue-600"/>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{column.name}</span>
                <Select aria-label={`${column.name} aggregation`} value={current?.op ?? "sum"} disabled={!current} onChange={(event) => setTotalAgg(column.id, event.target.value as AggOp)} className="h-9 w-36 min-w-36 text-xs">
                  {TOTAL_OPERATIONS.map((operation) => <option key={operation.value} value={operation.value}>{operation.label}</option>)}
                </Select>
              </div>;
            })}
          </div> : <p className="border-y border-border py-3 text-xs text-muted-foreground">No numeric columns available.</p>}
        </div>
        <p className="border-t border-border pt-3 text-xs leading-5 text-muted-foreground">
          {totals.showSubtotals && totals.showGrandTotal
            ? "Totals use the filtered records and appear in the workspace and PDF."
            : "Choose columns and turn on the totals you need. PDF summary cards are configured separately in PDF settings."}
        </p>
      </div>
  );
}

function GroupsPanel() {
  const dataset = useStudio((s) => s.dataset);
  const groups = useStudio((s) => s.groups);
  const updateGroups = useStudio((s) => s.updateGroups);
  const sorts = useStudio((s) => s.sorts);
  const setGroupColumn = useStudio((s) => s.setGroupColumn);
  const addGroupLevel = useStudio((s) => s.addGroupLevel);
  const removeGroupLevel = useStudio((s) => s.removeGroupLevel);
  const moveGroupLevel = useStudio((s) => s.moveGroupLevel);
  const collapsedGroupKeys = useStudio((s) => s.collapsedGroupKeys);
  const setCollapsedGroups = useStudio((s) => s.setCollapsedGroups);
  const updateSort = useStudio((s) => s.updateSort);
  const addSort = useStudio((s) => s.addSort);
  const processed = useProcessed();
  const arrangeColumns = useArrangeColumns();
  if (!dataset) return null;
  const levels = normalizeLevels(groups.columnIds);
  const activeGroupCount = activeLevelCount(levels);
  const canAdd = activeGroupCount < MAX_GROUP_LEVELS && levels[levels.length - 1] !== "";
  const levelLabel = (index: number) => index === 0 ? "First group" : `Then by (level ${index + 1})`;
  const directionFor = (columnId: string) => sorts.find((rule) => rule.columnId === columnId)?.direction ?? "asc";
  function setDirection(columnId: string, direction: "asc" | "desc") {
    const existing = sorts.find((rule) => rule.columnId === columnId);
    if (existing) { updateSort(existing.id, { direction }); return; }
    addSort();
    const added = useStudio.getState().sorts.at(-1);
    if (added) updateSort(added.id, { columnId, direction });
  }
  return (
    <div className="flex flex-col gap-3">
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-border px-3.5 py-2.5 sm:px-4">
          <p className="text-xs text-muted-foreground">Nested sections, outermost first. Up to {MAX_GROUP_LEVELS} levels.</p>
          <span className="rounded-full bg-primary/10 px-2 py-1 text-[10px] font-semibold text-primary" aria-label={`${activeGroupCount} of ${MAX_GROUP_LEVELS} levels in use`}>{activeGroupCount}/{MAX_GROUP_LEVELS}</span>
        </div>
        <div className="grid gap-3 p-3.5 sm:p-4">
          {levels.map((columnId, index) => {
            const usedElsewhere = new Set(levels.filter((id, i) => id && i !== index));
            const options = arrangeColumns.filter((option) => !usedElsewhere.has(option.column.id));
            const previousEmpty = index > 0 && !levels[index - 1];
            return (
              <div key={`${index}:${columnId}`} className={index === 0 ? "py-0" : "border-t border-border py-3"}>
                <Field label={levelLabel(index)}>
                  <SearchableSelect ariaLabel={levelLabel(index)} value={columnId} disabled={previousEmpty} placeholder={index === 0 ? "No grouping" : "Choose a column"} options={[{ value: "", label: index === 0 ? "No grouping" : "Choose a column" }, ...options.map((option) => ({ value: option.column.id, label: arrangeOptionLabel(option) }))]} onValueChange={(value) => setGroupColumn(index, value)} />
                </Field>
                {columnId ? (
                  <><div className="mt-3 flex flex-wrap items-center gap-2">
                    <Segmented label={`Order of level ${index + 1}`} value={directionFor(columnId)} onChange={(direction) => setDirection(columnId, direction)} options={[{ value: "asc", label: "A → Z" }, { value: "desc", label: "Z → A" }]} />
                    <Button variant="ghost" size="sm" disabled={index === 0} onClick={() => moveGroupLevel(index, -1)} aria-label={`Move level ${index + 1} up`}><ChevronUp className="size-4"/></Button>
                    <Button variant="ghost" size="sm" disabled={index >= activeGroupCount - 1} onClick={() => moveGroupLevel(index, 1)} aria-label={`Move level ${index + 1} down`}><ChevronDown className="size-4"/></Button>
                    <Button variant="danger" size="sm" onClick={() => removeGroupLevel(index)}><Trash2 className="size-4"/> Remove</Button>
                  </div>
                  {dataset.columns.find((column) => column.id === columnId)?.type === "date" ? <div className="mt-3">
                    <Segmented label={`Date grouping for level ${index + 1}`} value={groups.dateModes?.[columnId] ?? "day"} onChange={(mode) => updateGroups({ dateModes: { ...groups.dateModes, [columnId]: mode } })} options={[{ value: "day", label: "By day" }, { value: "timestamp", label: "Date and time" }]} />
                    <p className="mt-1.5 text-xs text-muted-foreground">By day combines all times on the same date. Date and time separates distinct timestamps. Both apply to the workspace and PDF.</p>
                  </div> : null}</>
                ) : index > 0 ? <div className="mt-3"><Button variant="ghost" size="sm" onClick={() => removeGroupLevel(index)}>Cancel this level</Button></div> : null}
              </div>
            );
          })}
          <Button variant="outline" disabled={!canAdd} onClick={addGroupLevel}><Plus className="size-4"/> Add grouping level</Button>
          {activeGroupCount > 0 ? (
            <div className="grid gap-2 rounded-xl bg-muted/60 px-3 py-2.5">
              <span className="text-xs text-muted-foreground">{(processed?.groupKeys.length ?? 0).toLocaleString("en-US")} groups · {collapsedGroupKeys.length > 0 ? `${collapsedGroupKeys.length.toLocaleString("en-US")} collapsed` : "all expanded"}</span>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" size="sm" onClick={() => setCollapsedGroups([])} disabled={collapsedGroupKeys.length === 0}><ChevronsUpDown className="size-4"/> Expand all</Button>
                <Button variant="outline" size="sm" onClick={() => setCollapsedGroups(processed?.groupKeys ?? [])} disabled={(processed?.groupKeys.length ?? 0) === 0 || collapsedGroupKeys.length >= (processed?.groupKeys.length ?? 0)}><ChevronsDownUp className="size-4"/> Collapse all</Button>
              </div>
            </div>
          ) : null}
          <p className="rounded-xl bg-muted/60 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">Collapsing only changes what the workspace shows; no records are filtered or deleted. A separate setting in PDF Studio controls whether the PDF shows groups expanded or collapsed. Group columns order the data first; blank values form their own section.</p>
        </div>
      </section>
    </div>
  );
}

const TYPES: ColumnType[] = ["text", "number", "date", "boolean", "url", "mixed"];

function FormatPanel() {
  const dataset = useStudio((s) => s.dataset);
  const updateColumn = useStudio((s) => s.updateColumn);
  const setTool = useStudio((s) => s.setTool);
  const processed = useProcessed();
  const [focus, setFocus] = useState("");
  if (!dataset || !processed) return null;
  const selectedId = dataset.columns.some((column) => column.id === focus) ? focus : dataset.columns[0]?.id ?? "";
  const stored = dataset.columns.find((column) => column.id === selectedId);
  const effective = processed.columns.find((column) => column.id === selectedId);
  if (!stored || !effective) return null;
  const shown = stored.calculated && !stored.typeLocked ? effective : stored;
  const fmt = stored.format;
  return (
    <div className="flex flex-col gap-3">
      <Button variant="ghost" className="self-start" onClick={() => { if (commitActiveCellBeforeNavigation()) setTool("columns"); }}>Back to data</Button>
      <Field label="Column">
        <Select value={selectedId} onChange={(event) => setFocus(event.target.value)}>
          {dataset.columns.map((column) => (
            <option key={column.id} value={column.id}>{column.name}</option>
          ))}
        </Select>
      </Field>
      <Field label="Type" hint="Changing the type here adjusts sorting, totals and formatting. Use Edit → Manage columns → Column types to convert the stored values with a preview.">
        <Select value={shown.type} onChange={(event) => updateColumn(stored.id, { type: event.target.value as ColumnType })}>
          {TYPES.map((type) => (
            <option key={type} value={type}>{typeLabel(type)}</option>
          ))}
        </Select>
      </Field>
      {stored.calculated && stored.typeLocked ? (
        <Button variant="ghost" onClick={() => updateColumn(stored.id, { typeLocked: false })}>Use the detected type</Button>
      ) : null}
      <Segmented label="Alignment" value={stored.align} onChange={(align) => updateColumn(stored.id, { align })} options={[{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }]} />
      <Field label={`Width ${stored.width}px`}>
        <input type="range" min={96} max={420} step={8} value={stored.width} onChange={(event) => updateColumn(stored.id, { width: Number(event.target.value) })} />
      </Field>
      <Field label="Empty cells">
        <Input value={stored.emptyDisplay} placeholder="Leave blank" onChange={(event) => updateColumn(stored.id, { emptyDisplay: event.target.value })} />
      </Field>
      {shown.type === "number" ? (
        <>
          <Field label="Decimal places">
            <Select value={String(fmt.decimals)} onChange={(event) => updateColumn(stored.id, { format: { decimals: Number(event.target.value) } })}>
              {[0, 1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          </Field>
          <Toggle checked={fmt.thousands} onCheckedChange={(thousands) => updateColumn(stored.id, { format: { thousands } })} label="Thousands separator" />
          <Segmented label="Decimal mark" value={fmt.decimal} onChange={(decimal) => updateColumn(stored.id, { format: { decimal } })} options={[{ value: "dot", label: "1,000.00" }, { value: "comma", label: "1.000,00" }]} />
          <Field label="Currency symbol">
            <Input value={fmt.currency} placeholder="₹" onChange={(event) => updateColumn(stored.id, { format: { currency: event.target.value.slice(0, 4) } })} />
          </Field>
          <Field label="Percentage">
            <Select value={fmt.percent} onChange={(event) => updateColumn(stored.id, { format: { percent: event.target.value as typeof fmt.percent } })}>
              <option value="none">No</option>
              <option value="suffix">Add % sign</option>
              <option value="ratio">Value is a ratio (0.15 → 15%)</option>
            </Select>
          </Field>
          <Segmented label="Negative numbers" value={fmt.negative} onChange={(negative) => updateColumn(stored.id, { format: { negative } })} options={[{ value: "minus", label: "−100" }, { value: "parens", label: "(100)" }]} />
        </>
      ) : null}
      {shown.type === "date" ? (
        <Field label="Date format">
          <Select value={fmt.datePattern} onChange={(event) => updateColumn(stored.id, { format: { datePattern: event.target.value as typeof fmt.datePattern } })}>
            <option value="dmy">14/11/2026</option>
            <option value="mdy">11/14/2026</option>
            <option value="iso">2026-11-14</option>
            <option value="long">14 Nov 2026</option>
            <option value="datetime">14/11/2026 18:00:00</option>
            <option value="custom">Custom</option>
          </Select>
          {fmt.datePattern === "custom" ? (
            <Input className="mt-2" value={fmt.dateCustom} onChange={(event) => updateColumn(stored.id, { format: { dateCustom: event.target.value } })} />
          ) : null}
        </Field>
      ) : null}
      {(shown.type === "text" || shown.type === "mixed") ? (
        <>
          <Field label="Letter case">
            <Select value={fmt.textCase} onChange={(event) => updateColumn(stored.id, { format: { textCase: event.target.value as typeof fmt.textCase } })}>
              <option value="none">As imported</option>
              <option value="upper">UPPERCASE</option>
              <option value="lower">lowercase</option>
              <option value="title">Title Case</option>
            </Select>
          </Field>
          <Toggle checked={fmt.textTrim} onCheckedChange={(textTrim) => updateColumn(stored.id, { format: { textTrim } })} label="Collapse extra spaces" />
        </>
      ) : null}
      {shown.type === "boolean" ? (
        <>
          <Segmented label="Boolean style" value={fmt.boolStyle} onChange={(boolStyle) => updateColumn(stored.id, { format: { boolStyle } })} options={[{ value: "text", label: "Words" }, { value: "check", label: "Checkbox" }]} />
          <Field label="True label"><Input value={fmt.boolTrue} onChange={(event) => updateColumn(stored.id, { format: { boolTrue: event.target.value } })} /></Field>
          <Field label="False label"><Input value={fmt.boolFalse} onChange={(event) => updateColumn(stored.id, { format: { boolFalse: event.target.value } })} /></Field>
        </>
      ) : null}
      {shown.type === "url" ? (
        <Segmented label="Link style" value={fmt.urlStyle} onChange={(urlStyle) => updateColumn(stored.id, { format: { urlStyle } })} options={[{ value: "full", label: "Full" }, { value: "path", label: "Domain and path" }, { value: "domain", label: "Domain" }]} />
      ) : null}
    </div>
  );
}
