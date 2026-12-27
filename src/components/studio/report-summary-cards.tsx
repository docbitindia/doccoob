import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Activity,
  AreaChart,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart2,
  BarChart3,
  BarChartHorizontal,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Gauge,
  GitCommitHorizontal,
  LayoutGrid,
  LineChart,
  PieChart,
  Plus,
  ScatterChart,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  Column,
  DataRow,
  ReportVisual,
  ReportVisualAgg,
  ReportVisualDateGranularity,
  ReportVisualPalette,
  ReportVisualType,
} from "@/lib/docbit/types.ts";
import {
  createVisual,
  MAX_REPORT_VISUALS,
  PDF_VISUAL_CATALOG,
  PDF_VISUAL_PALETTES,
  suggestReportVisuals,
  type VisualCatalogGroup,
} from "@/lib/docbit/pdf-visuals.ts";
import { Button, SearchableSelect, Segmented, Select, Toggle } from "@/components/ui/primitives";
import { VisualSvgPreview } from "./visual-svg-preview";

type Props = {
  visuals: ReportVisual[];
  visualsPosition: "before_table" | "after_table";
  brandColor?: string;
  columns: Column[];
  rows: DataRow[];
  onApply: (visuals: ReportVisual[], visualsPosition: "before_table" | "after_table") => void;
};

type MobileTab = "list" | "editor" | "catalog";

const TYPE_ICONS: Record<ReportVisualType, typeof BarChart3> = {
  bar: BarChart3,
  horizontal_bar: BarChartHorizontal,
  grouped_bar: BarChart2,
  line: LineChart,
  area: AreaChart,
  donut: PieChart,
  pie: PieChart,
  waterfall: GitCommitHorizontal,
  histogram: BarChart3,
  scatter: ScatterChart,
  gauge: Gauge,
  kpi_sparkline: Activity,
};

const CATALOG_GROUPS: readonly VisualCatalogGroup[] = [
  "Comparison",
  "Trend",
  "Composition",
  "Distribution",
  "KPIs",
];

const AGG_OPTIONS: { value: ReportVisualAgg; label: string }[] = [
  { value: "sum", label: "Sum" },
  { value: "average", label: "Average" },
  { value: "count", label: "Record count" },
  { value: "minimum", label: "Minimum" },
  { value: "maximum", label: "Maximum" },
  { value: "median", label: "Median" },
];

export function ReportSummaryCards({
  visuals,
  visualsPosition,
  brandColor,
  columns,
  rows,
  onApply,
}: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ReportVisual[]>(visuals.slice(0, MAX_REPORT_VISUALS));
  const [draftPosition, setDraftPosition] = useState<"before_table" | "after_table">(visualsPosition);
  const [selectedId, setSelectedId] = useState<string | null>(visuals[0]?.id ?? null);
  const [confirmExit, setConfirmExit] = useState(false);
  const [showCatalog, setShowCatalog] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>("list");
  const editorScrollRef = useRef<HTMLDivElement>(null);

  const enabledVisuals = useMemo(() => visuals.filter((v) => v.enabled), [visuals]);
  const baselineSnapshot = useMemo(() => JSON.stringify(visuals.slice(0, MAX_REPORT_VISUALS)), [visuals]);
  const dirty = useMemo(
    () => JSON.stringify(draft) !== baselineSnapshot || draftPosition !== visualsPosition,
    [draft, baselineSnapshot, draftPosition, visualsPosition],
  );

  useEffect(() => {
    if (!selectedId && draft.length > 0) {
      setSelectedId(draft[0]!.id);
    } else if (selectedId && !draft.some((v) => v.id === selectedId)) {
      setSelectedId(draft[0]?.id ?? null);
    }
  }, [draft, selectedId]);

  function openEditor() {
    const initial = visuals.slice(0, MAX_REPORT_VISUALS);
    setDraft(initial);
    setDraftPosition(visualsPosition);
    setSelectedId(initial[0]?.id ?? null);
    setConfirmExit(false);
    setShowCatalog(initial.length === 0);
    setMobileTab(initial.length === 0 ? "catalog" : "list");
    setOpen(true);
  }

  function requestClose() {
    if (dirty) setConfirmExit(true);
    else setOpen(false);
  }

  function apply() {
    onApply(draft.slice(0, MAX_REPORT_VISUALS), draftPosition);
    setConfirmExit(false);
    setOpen(false);
  }

  function autoBuildSuite() {
    const generated = suggestReportVisuals(columns, rows);
    setDraft(generated);
    setSelectedId(generated[0]?.id ?? null);
    setShowCatalog(false);
    setMobileTab("editor");
    editorScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  function addVisual(type: ReportVisualType) {
    if (draft.length >= MAX_REPORT_VISUALS) return;
    const item = createVisual(type, columns, draft.length);
    setDraft((prev) => [...prev, item]);
    setSelectedId(item.id);
    setShowCatalog(false);
    setMobileTab("editor");
    editorScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  function selectElement(id: string) {
    setSelectedId(id);
    setShowCatalog(false);
    setMobileTab("editor");
    editorScrollRef.current?.scrollTo({ top: 0 });
  }

  function updateVisual(id: string, patch: Partial<ReportVisual>) {
    setDraft((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function duplicateVisual(item: ReportVisual) {
    if (draft.length >= MAX_REPORT_VISUALS) return;
    const copy: ReportVisual = {
      ...item,
      id: `vis-copy-${globalThis.crypto?.randomUUID?.() ?? Date.now()}`,
      title: item.title ? `${item.title} (copy)` : "",
    };
    setDraft((prev) => {
      const idx = prev.findIndex((v) => v.id === item.id);
      if (idx < 0) return [...prev, copy];
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next.slice(0, MAX_REPORT_VISUALS);
    });
    setSelectedId(copy.id);
    setShowCatalog(false);
  }

  function moveVisual(id: string, dir: -1 | 1) {
    setDraft((prev) => {
      const idx = prev.findIndex((v) => v.id === id);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target]!, next[idx]!];
      return next;
    });
  }

  function removeVisual(id: string) {
    setDraft((prev) => {
      const next = prev.filter((v) => v.id !== id);
      if (next.length === 0) {
        setShowCatalog(true);
        setMobileTab("catalog");
      }
      return next;
    });
  }

  const selectedIndex = draft.findIndex((v) => v.id === selectedId);
  const selectedVisual = (selectedIndex >= 0 ? draft[selectedIndex] : draft[0]) ?? null;
  const effectiveSelectedIndex = selectedVisual ? draft.findIndex((v) => v.id === selectedVisual.id) : -1;
  const selectedMeta = selectedVisual
    ? PDF_VISUAL_CATALOG.find((c) => c.type === selectedVisual.type)
    : null;

  const numericColumns = useMemo(() => columns.filter((c) => c.type === "number"), [columns]);
  const allColumnOptions = useMemo(
    () => columns.map((c) => ({ value: c.id, label: c.name })),
    [columns],
  );
  const numericColumnOptions = useMemo(
    () => numericColumns.map((c) => ({ value: c.id, label: c.name })),
    [numericColumns],
  );

  const readyDataset = columns.length > 0 && rows.length > 0;
  const activeDraftCount = draft.filter((v) => v.enabled).length;

  function renderCatalogView() {
    return (
      <div className="mx-auto max-w-4xl space-y-3.5 sm:space-y-5">
        <div className="flex flex-col gap-2 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground">
              {draft.length === 0 ? "Choose a chart or KPI type" : "Add a report element"}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Tap any of the 12 vector visual types below to add it to your PDF.
            </p>
          </div>
          {draft.length > 0 ? (
            <div className="hidden shrink-0 items-center gap-2 md:flex">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowCatalog(false);
                  setMobileTab("editor");
                }}
                className="whitespace-nowrap"
              >
                <ArrowLeft size={14} />
                Back to editor
              </Button>
            </div>
          ) : (
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={!readyDataset}
                onClick={autoBuildSuite}
                className="whitespace-nowrap"
              >
                <Sparkles size={14} />
                Auto-build 10+ suite
              </Button>
            </div>
          )}
        </div>

        <div className="space-y-3.5 sm:space-y-4">
          {CATALOG_GROUPS.map((group) => {
            const items = PDF_VISUAL_CATALOG.filter((c) => c.group === group);
            if (!items.length) return null;
            return (
              <div key={group} className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <h4 className="text-xs font-semibold text-muted-foreground">{group}</h4>
                  <span className="text-[11px] text-muted-foreground tabular-nums">{items.length} types</span>
                </div>
                <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 sm:gap-2.5">
                  {items.map((item) => {
                    const Icon = TYPE_ICONS[item.type];
                    return (
                      <button
                        key={item.type}
                        type="button"
                        disabled={draft.length >= MAX_REPORT_VISUALS}
                        onClick={() => addVisual(item.type)}
                        className="group flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-border bg-card p-2.5 text-left transition-colors hover:border-primary/60 hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45 sm:p-3.5"
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground sm:size-8">
                            <Icon size={15} />
                          </span>
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-primary">
                            <Plus size={12} />
                            <span className="hidden sm:inline">Add</span>
                          </span>
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-baseline justify-between gap-1.5">
                            <span className="truncate text-xs font-semibold text-foreground sm:text-sm">{item.shortLabel}</span>
                            <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:inline">
                              {item.defaultSpan === "full" ? "Full" : "Half"}
                            </span>
                          </div>
                          <p className="mt-1 hidden line-clamp-2 text-xs leading-relaxed text-muted-foreground sm:block">
                            {item.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  function renderElementList() {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
          <div className="flex items-baseline gap-2">
            <h3 className="text-xs font-semibold text-foreground">Selected elements</h3>
            <span className="text-xs text-muted-foreground tabular-nums">
              {draft.length}/{MAX_REPORT_VISUALS}
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={draft.length >= MAX_REPORT_VISUALS}
            onClick={() => {
              setShowCatalog(true);
              setMobileTab("catalog");
            }}
            className="h-7 px-2.5 text-xs whitespace-nowrap"
          >
            <Plus size={13} />
            Add element
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3">
          {draft.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/20 p-4 text-center">
              <p className="text-xs font-medium text-foreground">No report elements yet</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Pick a visual from the catalog or use Auto-build 10+ to populate your report.
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-center">
                <Button
                  type="button"
                  size="sm"
                  disabled={!readyDataset}
                  onClick={autoBuildSuite}
                  className="whitespace-nowrap"
                >
                  <Sparkles size={13} />
                  Auto-build 10+
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowCatalog(true);
                    setMobileTab("catalog");
                  }}
                  className="whitespace-nowrap md:hidden"
                >
                  <LayoutGrid size={13} />
                  Browse 12 types
                </Button>
              </div>
            </div>
          ) : (
            draft.map((item, idx) => {
              const meta = PDF_VISUAL_CATALOG.find((c) => c.type === item.type);
              const Icon = TYPE_ICONS[item.type];
              const active = selectedVisual?.id === item.id && !showCatalog;
              const swatch = PDF_VISUAL_PALETTES[item.palette]?.colors[0] ?? brandColor ?? "#0062D0";
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border transition-colors ${
                    active
                      ? "border-primary bg-accent/30"
                      : "border-border bg-card hover:bg-muted/40"
                  } ${!item.enabled ? "opacity-60" : ""}`}
                >
                  <div className="flex items-center gap-2 p-2">
                    <button
                      type="button"
                      onClick={() => selectElement(item.id)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1 py-0.5 text-left"
                    >
                      <span
                        className="grid size-8 shrink-0 place-items-center rounded-lg text-white"
                        style={{ backgroundColor: swatch }}
                      >
                        <Icon size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-foreground">
                          {item.title || meta?.label || item.type}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                          {meta?.shortLabel} · {item.span === "full" ? "Full width" : "Half width"}
                          {!item.enabled ? " · Hidden" : ""}
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      aria-label={item.enabled ? "Hide element from PDF" : "Show element in PDF"}
                      title={item.enabled ? "Visible in PDF" : "Hidden from PDF"}
                      onClick={() => updateVisual(item.id, { enabled: !item.enabled })}
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      {item.enabled ? <Eye size={14} /> : <EyeOff size={14} />}
                    </button>
                  </div>

                  <div className="flex items-center justify-between border-t border-border/70 px-2.5 py-1 text-[11px] text-muted-foreground">
                    <span className="font-mono tabular-nums">#{String(idx + 1).padStart(2, "0")}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Move element ${idx + 1} up`}
                        disabled={idx === 0}
                        onClick={() => moveVisual(item.id, -1)}
                        className="grid size-7 place-items-center rounded-md hover:bg-muted hover:text-foreground disabled:opacity-25"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move element ${idx + 1} down`}
                        disabled={idx === draft.length - 1}
                        onClick={() => moveVisual(item.id, 1)}
                        className="grid size-7 place-items-center rounded-md hover:bg-muted hover:text-foreground disabled:opacity-25"
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Duplicate element ${idx + 1}`}
                        disabled={draft.length >= MAX_REPORT_VISUALS}
                        onClick={() => duplicateVisual(item)}
                        className="grid size-7 place-items-center rounded-md hover:bg-muted hover:text-foreground disabled:opacity-25"
                      >
                        <Copy size={12} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove element ${idx + 1}`}
                        onClick={() => removeVisual(item.id)}
                        className="grid size-7 place-items-center rounded-md text-destructive hover:bg-muted"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  function renderEditorView() {
    if (!selectedVisual || !selectedMeta) {
      return renderCatalogView();
    }

    return (
      <div className="mx-auto max-w-4xl space-y-4">
        {/* Compact pager bar on mobile / tablet */}
        {draft.length > 1 ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 md:hidden">
            <button
              type="button"
              disabled={effectiveSelectedIndex <= 0}
              onClick={() => {
                const prev = draft[effectiveSelectedIndex - 1];
                if (prev) selectElement(prev.id);
              }}
              aria-label="Previous report element"
              className="grid size-8 place-items-center rounded-lg border border-border text-foreground disabled:opacity-35"
            >
              <ChevronLeft size={15} />
            </button>
            <span className="min-w-0 truncate text-xs font-medium text-foreground tabular-nums">
              Element {effectiveSelectedIndex + 1} of {draft.length} · {selectedMeta.shortLabel}
            </span>
            <button
              type="button"
              disabled={effectiveSelectedIndex >= draft.length - 1}
              onClick={() => {
                const next = draft[effectiveSelectedIndex + 1];
                if (next) selectElement(next.id);
              }}
              aria-label="Next report element"
              className="grid size-8 place-items-center rounded-lg border border-border text-foreground disabled:opacity-35"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        ) : null}

        <VisualSvgPreview
          visual={selectedVisual}
          rows={rows}
          columns={columns}
          brandColor={brandColor}
        />

        <div className="grid min-w-0 gap-3.5 rounded-xl border border-border bg-card p-3.5 sm:grid-cols-2 sm:p-4">
          <div className="sm:col-span-2 border-b border-border pb-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Basics</h4>
          </div>
          <label className="grid min-w-0 gap-1.5 text-xs font-medium text-foreground">
            <span>Element type</span>
            <Select
              inline
              aria-label="Element type"
              value={selectedVisual.type}
              onChange={(event) => {
                const nextType = event.target.value as ReportVisualType;
                const nextMeta = PDF_VISUAL_CATALOG.find((c) => c.type === nextType);
                const wasScatter = selectedVisual.type === "scatter";
                updateVisual(selectedVisual.id, {
                  type: nextType,
                  span: nextMeta?.defaultSpan ?? selectedVisual.span,
                  // Series/X picks rarely transfer between chart families
                  // (scatter X must be numeric, grouped-bar series categorical).
                  seriesColumnId:
                    !nextMeta?.needsSeries || wasScatter !== (nextType === "scatter")
                      ? null
                      : selectedVisual.seriesColumnId,
                  categoryColumnId: nextMeta?.needsCategory ? selectedVisual.categoryColumnId : null,
                });
              }}
            >
              {PDF_VISUAL_CATALOG.map((item) => (
                <option key={item.type} value={item.type}>
                  {item.label}
                </option>
              ))}
            </Select>
          </label>

          <label className="grid gap-1.5 text-xs font-medium text-foreground">
            <span>PDF layout width</span>
            <Segmented
              label="PDF layout width"
              value={selectedVisual.span}
              onChange={(span) => updateVisual(selectedVisual.id, { span })}
              options={[
                { value: "half", label: "Half (2-col)" },
                { value: "full", label: "Full width" },
              ]}
            />
          </label>

          <label className="grid gap-1.5 text-xs font-medium text-foreground">
            <span>Element title (optional)</span>
            <input
              value={selectedVisual.title}
              onChange={(event) =>
                updateVisual(selectedVisual.id, { title: event.target.value.slice(0, 80) })
              }
              placeholder="Auto-generated from selected columns"
              className="h-10 rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
            />
          </label>

          <label className="grid gap-1.5 text-xs font-medium text-foreground">
            <span>Subtitle / caption (optional)</span>
            <input
              value={selectedVisual.subtitle ?? ""}
              onChange={(event) =>
                updateVisual(selectedVisual.id, { subtitle: event.target.value.slice(0, 100) })
              }
              placeholder="Auto-generated metric description"
              className="h-10 rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
            />
          </label>

          {selectedMeta.needsCategory ? (
            <div className="sm:col-span-2 -mb-1 border-b border-border pb-1.5">
              <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Data mapping</h4>
            </div>
          ) : null}

          {selectedMeta.needsCategory ? (
            <label className="grid gap-1.5 text-xs font-medium text-foreground">
              <span>
                {selectedVisual.type === "line" || selectedVisual.type === "area"
                  ? "X-axis / Date / Sequence column"
                  : "Category / Group column"}
              </span>
              <SearchableSelect
                inline
                ariaLabel="Category column"
                value={selectedVisual.categoryColumnId ?? ""}
                placeholder="Auto-detect column"
                options={[{ value: "", label: "Auto-detect" }, ...allColumnOptions]}
                onValueChange={(value) =>
                  updateVisual(selectedVisual.id, { categoryColumnId: value || null })
                }
              />
            </label>
          ) : null}

          {selectedMeta.needsValue ? (
            <label className="grid gap-1.5 text-xs font-medium text-foreground">
              <span>
                {selectedVisual.type === "scatter" ? "Y-axis numeric column" : "Measure column"}
              </span>
              <SearchableSelect
                inline
                ariaLabel="Measure column"
                value={selectedVisual.valueColumnId ?? ""}
                placeholder={numericColumns.length ? "Auto (or record count)" : "Record count"}
                options={[{ value: "", label: "Auto (or record count)" }, ...numericColumnOptions]}
                onValueChange={(value) =>
                  updateVisual(selectedVisual.id, { valueColumnId: value || null })
                }
              />
            </label>
          ) : null}

          {selectedMeta.needsSeries ? (
            <label className="grid gap-1.5 text-xs font-medium text-foreground">
              <span>
                {selectedVisual.type === "scatter" ? "X-axis numeric column" : "Series split column"}
              </span>
              <SearchableSelect
                inline
                ariaLabel="Series or X column"
                value={selectedVisual.seriesColumnId ?? ""}
                placeholder="Choose column"
                options={
                  selectedVisual.type === "scatter"
                    ? [{ value: "", label: "Auto-detect" }, ...numericColumnOptions]
                    : [{ value: "", label: "Auto-detect" }, ...allColumnOptions]
                }
                onValueChange={(value) =>
                  updateVisual(selectedVisual.id, { seriesColumnId: value || null })
                }
              />
            </label>
          ) : null}

          {selectedVisual.type !== "scatter" && selectedVisual.type !== "histogram" ? (
            <label className="grid gap-1.5 text-xs font-medium text-foreground">
              <span>Aggregation</span>
              <Select
                inline
                aria-label="Aggregation"
                value={selectedVisual.operation ?? "sum"}
                onChange={(event) =>
                  updateVisual(selectedVisual.id, {
                    operation: event.target.value as ReportVisualAgg,
                  })
                }
              >
                {AGG_OPTIONS.map((op) => (
                  <option key={op.value} value={op.value}>
                    {op.label}
                  </option>
                ))}
              </Select>
            </label>
          ) : null}

          {(selectedVisual.type === "bar" ||
            selectedVisual.type === "horizontal_bar" ||
            selectedVisual.type === "donut" ||
            selectedVisual.type === "pie" ||
            selectedVisual.type === "waterfall" ||
            selectedVisual.type === "grouped_bar") ? (
            <>
              <div className="sm:col-span-2 -mb-1 border-b border-border pb-1.5">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Refine &amp; limit</h4>
              </div>
              <label className="grid gap-1.5 text-xs font-medium text-foreground">
                <span>Sort order</span>
                <Select
                  inline
                  aria-label="Sort order"
                  value={selectedVisual.sort ?? "desc"}
                  onChange={(event) =>
                    updateVisual(selectedVisual.id, {
                      sort: event.target.value as "desc" | "asc" | "natural",
                    })
                  }
                >
                  <option value="desc">Highest first</option>
                  <option value="asc">Lowest first</option>
                  <option value="natural">Dataset order</option>
                </Select>
              </label>

              <label className="grid gap-1.5 text-xs font-medium text-foreground">
                <span>Max categories shown</span>
                <Select
                  inline
                  aria-label="Max categories"
                  value={String(selectedVisual.limit ?? 8)}
                  onChange={(event) =>
                    updateVisual(selectedVisual.id, { limit: Number(event.target.value) })
                  }
                >
                  <option value="4">Top 4</option>
                  <option value="6">Top 6</option>
                  <option value="8">Top 8</option>
                  <option value="10">Top 10</option>
                  <option value="12">Top 12</option>
                </Select>
              </label>
            </>
          ) : null}

          {(selectedVisual.type === "line" || selectedVisual.type === "area") ? (
            <label className="grid gap-1.5 text-xs font-medium text-foreground">
              <span>Date grouping</span>
              <Select
                inline
                aria-label="Date grouping"
                value={selectedVisual.dateGranularity ?? "auto"}
                onChange={(event) =>
                  updateVisual(selectedVisual.id, {
                    dateGranularity: event.target.value as ReportVisualDateGranularity,
                  })
                }
              >
                <option value="auto">Automatic</option>
                <option value="day">Daily</option>
                <option value="week">Weekly</option>
                <option value="month">Monthly</option>
                <option value="quarter">Quarterly</option>
                <option value="year">Yearly</option>
              </Select>
            </label>
          ) : null}

          {selectedVisual.type === "gauge" ? (
            <label className="grid gap-1.5 text-xs font-medium text-foreground">
              <span>Target goal (optional)</span>
              <input
                type="number"
                value={selectedVisual.targetValue ?? ""}
                onChange={(event) => {
                  const raw = event.target.value;
                  updateVisual(selectedVisual.id, {
                    targetValue: raw === "" ? null : Number(raw),
                  });
                }}
                placeholder="Auto-calculated target"
                className="h-10 rounded-lg border border-input bg-card px-3 text-sm text-foreground tabular-nums outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
              />
            </label>
          ) : null}

          {selectedVisual.type === "kpi_sparkline" ? (
            <label className="grid gap-1.5 text-xs font-medium text-foreground sm:col-span-2">
              <span>Element note (optional)</span>
              <input
                value={selectedVisual.note ?? ""}
                onChange={(event) =>
                  updateVisual(selectedVisual.id, { note: event.target.value.slice(0, 120) })
                }
                placeholder="Shown under the KPI card, e.g. source or caveats"
                className="h-10 rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
              />
            </label>
          ) : null}

          <div className="sm:col-span-2 -mb-1 mt-1 border-b border-border pb-1.5">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Appearance</h4>
          </div>

          <div className="min-w-0 sm:col-span-2">
            <span className="mb-2 block text-xs font-medium text-foreground">Color palette</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(Object.keys(PDF_VISUAL_PALETTES) as ReportVisualPalette[]).map((key) => {
                const pal = PDF_VISUAL_PALETTES[key];
                const selected = selectedVisual.palette === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => updateVisual(selectedVisual.id, { palette: key })}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                      selected
                        ? "border-primary bg-accent/35 text-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span className="truncate">{pal.label}</span>
                    <span className="flex shrink-0 items-center gap-0.5">
                      {pal.colors.slice(0, 3).map((hex) => (
                        <span
                          key={hex}
                          className="h-2.5 w-1.5 rounded-[2px]"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex min-w-0 flex-wrap gap-4 border-t border-border pt-3 sm:col-span-2 sm:gap-6">
            <div className="min-w-0 flex-1 basis-44">
              <Toggle
                checked={selectedVisual.showValues !== false}
                onCheckedChange={(showValues) =>
                  updateVisual(selectedVisual.id, { showValues })
                }
                label="Show data callouts"
              />
            </div>
            {selectedVisual.type === "scatter" ? (
              <div className="min-w-44 flex-1">
                <Toggle
                  checked={selectedVisual.showTrendline !== false}
                  onCheckedChange={(showTrendline) =>
                    updateVisual(selectedVisual.id, { showTrendline })
                  }
                  label="Show regression trendline"
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="flex min-w-0 flex-col gap-2.5">
        <button
          type="button"
          onClick={openEditor}
          className="group flex min-h-12 w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left shadow-sm transition-colors hover:border-primary/50 hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex min-w-0 flex-1 items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
              <BarChart3 size={18} />
            </span>
            <span className="block min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-foreground">
                Report Elements
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {enabledVisuals.length > 0
                  ? `${enabledVisuals.length} element${enabledVisuals.length === 1 ? "" : "s"} active · ${visualsPosition === "before_table" ? "before table" : "after table"}`
                  : "Charts, gauges & KPI visuals · 12 vector types"}
              </span>
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-primary whitespace-nowrap">
            <SlidersHorizontal size={14} />
            {enabledVisuals.length > 0 ? "Configure" : "Open builder"}
          </span>
        </button>

        {visuals.length === 0 ? (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-muted/25 px-3.5 py-2.5">
            <p className="min-w-0 flex-1 basis-48 text-xs text-muted-foreground">
              Auto-generate a 10+ chart and KPI suite tailored to your spreadsheet columns.
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!readyDataset}
              onClick={() => onApply(suggestReportVisuals(columns, rows), visualsPosition)}
              className="shrink-0 whitespace-nowrap"
            >
              <Sparkles size={13} />
              Auto-build 10+ elements
            </Button>
          </div>
        ) : (
          <div className="min-w-0 rounded-xl border border-border bg-card/70 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 text-xs">
              <span className="font-medium text-muted-foreground tabular-nums">
                {enabledVisuals.length} of {visuals.length} active in PDF
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={openEditor}
                  className="font-semibold text-primary hover:underline whitespace-nowrap"
                >
                  Edit elements
                </button>
                <button
                  type="button"
                  onClick={() => onApply([], visualsPosition)}
                  className="font-medium text-muted-foreground hover:text-destructive whitespace-nowrap"
                >
                  Clear all
                </button>
              </div>
            </div>
            <ul className="mt-2 grid min-w-0 grid-cols-1 gap-1.5 sm:grid-cols-2">
              {visuals.slice(0, 12).map((vis) => {
                const meta = PDF_VISUAL_CATALOG.find((c) => c.type === vis.type);
                const Icon = TYPE_ICONS[vis.type];
                const color = PDF_VISUAL_PALETTES[vis.palette]?.colors[0] ?? brandColor ?? "#0062D0";
                return (
                  <li
                    key={vis.id}
                    className={`flex min-w-0 items-center gap-2 text-xs ${vis.enabled ? "text-foreground" : "text-muted-foreground opacity-55"}`}
                  >
                    <Icon size={13} className="shrink-0" style={{ color }} />
                    <span className="min-w-0 truncate font-medium">
                      {vis.title || meta?.label || vis.type}
                    </span>
                    <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
                      {meta?.shortLabel ?? vis.type}
                    </span>
                  </li>
                );
              })}
            </ul>
            {visuals.length > 12 ? (
              <p className="mt-1.5 text-[11px] text-muted-foreground tabular-nums">
                +{visuals.length - 12} more in Report Elements
              </p>
            ) : null}
          </div>
        )}
      </div>

      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) requestClose();
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[70] bg-slate-950/55 backdrop-blur-[2px]" />
          <Dialog.Content className="fixed inset-0 z-[80] flex flex-col overflow-hidden bg-card outline-none sm:inset-auto sm:left-1/2 sm:top-1/2 sm:h-[min(90dvh,54rem)] sm:w-[min(1120px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:border-border sm:shadow-2xl">
            {/* Sheet Header: exclusively title + subtitle + close X so .docbit-sheet-header maintains crisp theme contrast */}
            <div className="docbit-sheet-header flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3.5 pt-[max(0.875rem,env(safe-area-inset-top,0px))] sm:px-5 sm:pt-3.5">
              <div className="min-w-0">
                <Dialog.Title className="text-base font-semibold leading-5">
                  Report Elements
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-xs leading-4 opacity-90">
                  Add up to {MAX_REPORT_VISUALS} vector charts, gauges, and KPI cards to your PDF report.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close Report Elements"
                  className="grid size-9 shrink-0 place-items-center rounded-lg"
                >
                  <X size={18} />
                </button>
              </Dialog.Close>
            </div>

            {/* Global Controls Bar: sits on semantic card/muted surface for full Light & Dark legibility */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/35 px-3 py-2.5 sm:gap-2.5 sm:px-5">
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
                <span className="hidden text-xs font-medium text-muted-foreground sm:inline whitespace-nowrap">
                  Placement
                </span>
                <div className="min-w-0 flex-1 sm:w-52 sm:flex-none">
                  <Segmented
                    label="Report elements placement in PDF"
                    value={draftPosition}
                    onChange={setDraftPosition}
                    options={[
                      { value: "before_table", label: "Before table" },
                      { value: "after_table", label: "After table" },
                    ]}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {draft.length > 0 ? (
                  <Button
                    type="button"
                    variant={showCatalog ? "primary" : "outline"}
                    size="sm"
                    onClick={() => {
                      const next = !showCatalog;
                      setShowCatalog(next);
                      setMobileTab(next ? "catalog" : "editor");
                    }}
                    className="hidden h-9 px-3 whitespace-nowrap md:inline-flex"
                  >
                    {showCatalog ? <ArrowLeft size={14} /> : <Plus size={14} />}
                    {showCatalog ? "Back to editor" : "Add element"}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!readyDataset}
                  onClick={autoBuildSuite}
                  className="h-9 px-3 whitespace-nowrap"
                >
                  <Sparkles size={14} />
                  Auto-build 10+
                </Button>
              </div>
            </div>

            {/* Mobile / Narrow-Screen Navigation Tabs (< md) */}
            <div className="shrink-0 border-b border-border bg-card px-3 py-2 md:hidden">
              <Segmented
                label="Report Elements view"
                value={mobileTab}
                onChange={(tab) => {
                  setMobileTab(tab);
                  if (tab === "catalog") setShowCatalog(true);
                  else if (tab === "editor") setShowCatalog(false);
                }}
                options={[
                  { value: "list", label: `Elements (${draft.length})` },
                  { value: "editor", label: "Design" },
                  { value: "catalog", label: "Catalog (12)" },
                ]}
              />
            </div>

            {/* Main Workspace Body */}
            <div className="flex min-h-0 flex-1 overflow-hidden">
              {/* Left Sidebar on md+, full view when mobileTab === 'list' */}
              <aside
                className={`${
                  mobileTab === "list" ? "flex flex-1" : "hidden"
                } min-h-0 flex-col overflow-hidden border-border bg-card md:flex md:w-[276px] md:flex-none md:border-r lg:w-[320px] xl:w-[348px]`}
              >
                {renderElementList()}
              </aside>

              {/* Main Stage on md+, active tab view on < md */}
              <section
                ref={editorScrollRef}
                aria-label="Report element editor"
                className={`${
                  mobileTab === "list" ? "hidden md:block" : "block flex-1"
                } min-h-0 min-w-0 overflow-y-auto overscroll-contain bg-background/60 p-4 sm:p-5`}
              >
                {mobileTab === "catalog" || showCatalog || !selectedVisual
                  ? renderCatalogView()
                  : renderEditorView()}
              </section>
            </div>

            {/* Footer */}
            {confirmExit ? (
              <div role="alert" className="shrink-0 space-y-3 border-t border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-5">
                <p className="text-sm font-semibold text-foreground">Apply report element changes before closing?</p>
                <p className="text-xs text-muted-foreground">Your updates have not been applied to the PDF yet.</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmExit(false)}
                    className="h-10 flex-1 rounded-lg border border-border px-3 text-sm font-medium text-foreground hover:bg-muted whitespace-nowrap"
                  >
                    Keep editing
                  </button>
                  <Button
                    type="button"
                    variant="danger"
                    onClick={() => {
                      setConfirmExit(false);
                      setOpen(false);
                    }}
                    className="h-10 flex-1 whitespace-nowrap"
                  >
                    Discard
                  </Button>
                  <Button type="button" onClick={apply} className="h-10 flex-1 whitespace-nowrap">
                    Apply elements
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
                <span className="text-xs text-muted-foreground tabular-nums">
                  {activeDraftCount} active · {draft.length}/{MAX_REPORT_VISUALS} elements
                </span>
                <div className="ml-auto flex items-center gap-2">
                  <Button type="button" variant="outline" onClick={requestClose} className="h-10 px-4 whitespace-nowrap">
                    Cancel
                  </Button>
                  <Button type="button" onClick={apply} className="h-10 px-5 whitespace-nowrap">
                    <Check size={15} />
                    Apply elements
                  </Button>
                </div>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
