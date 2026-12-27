import { useId, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";

import { Select } from "@/components/ui/primitives";
import { parseLooseNumber } from "@/lib/docbit/format.ts";
import { cn } from "@/lib/utils";
import { useStudio } from "@/store/studio";

import { useProcessed } from "./use-processed";

const formatNumber = (value: number | null | undefined) =>
  value === null || value === undefined
    ? "—"
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);

function InsightStat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-muted px-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-base font-medium tabular-nums text-foreground">{value}</dd>
      {detail ? <p className="mt-0.5 text-[0.7rem] leading-snug text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

/**
 * Compact descriptive statistics for the active dataset. Migrated from the
 * former Analyze destination so no insight is lost: numeric summary per column
 * and category frequency. Calculated from the currently processed records
 * (respects filter, sort and cleaning; grouping does not change the metrics).
 */
export function ColumnInsights() {
  const dataset = useStudio((state) => state.dataset);
  const processed = useProcessed();
  const [open, setOpen] = useState(true);
  const [columnId, setColumnId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const panelId = useId();

  const numericColumns = useMemo(
    () => dataset?.columns.filter((column) => column.included && column.type === "number") ?? [],
    [dataset?.columns],
  );
  const categoryColumns = useMemo(
    () => dataset?.columns.filter((column) => column.included && (column.type === "text" || column.type === "boolean")) ?? [],
    [dataset?.columns],
  );

  const activeColumn = numericColumns.find((column) => column.id === columnId) ?? numericColumns[0];
  const category = categoryColumns.find((column) => column.id === categoryId) ?? categoryColumns[0];

  const numeric = useMemo(() => {
    if (!processed || !activeColumn) return null;
    const rows = processed.rows;
    const colId = activeColumn.id;
    let validCount = 0;
    let sum = 0;
    let mean = 0;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < rows.length; i += 1) {
      const raw = rows[i]!.cells[colId];
      let n: number | null = null;
      if (typeof raw === "number") {
        n = Number.isFinite(raw) ? raw : null;
      } else if (typeof raw === "string" && raw.trim() !== "") {
        const parsed = parseLooseNumber(raw);
        if (parsed !== null && Number.isFinite(parsed)) n = parsed;
      }
      if (n === null) continue;
      sum += n;
      mean = mean * (validCount / (validCount + 1)) + n / (validCount + 1);
      if (n < min) min = n;
      if (n > max) max = n;
      validCount += 1;
    }
    const excludedCount = rows.length - validCount;
    if (validCount === 0) {
      const warning = "No valid numeric values were available.";
      const empty = { value: null, validCount: 0, excludedCount, warning };
      return { sum: empty, average: empty, minimum: empty, maximum: empty };
    }
    return {
      sum: {
        value: Number.isFinite(sum) ? sum : null,
        validCount,
        excludedCount,
        warning: Number.isFinite(sum) ? undefined : "The sum exceeds the supported numeric range.",
      },
      average: {
        value: Number.isFinite(mean) ? mean : null,
        validCount,
        excludedCount,
        warning: Number.isFinite(mean) ? undefined : "The result exceeds the supported numeric range.",
      },
      minimum: { value: min, validCount, excludedCount, warning: undefined },
      maximum: { value: max, validCount, excludedCount, warning: undefined },
    };
  }, [processed, activeColumn]);

  const distribution = useMemo(() => {
    if (!processed || !category) return [] as [string, number][];
    const counts = new Map<string, number>();
    for (const row of processed.rows) {
      const raw = row.cells[category.id];
      const label = raw === null || raw === "" ? "(Blank)" : String(raw);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8);
  }, [processed, category]);

  if (!dataset || !processed) return null;
  const largest = Math.max(1, ...distribution.map(([, count]) => count));
  const warning = numeric?.average.warning ?? numeric?.sum.warning;

  return (
    <section aria-labelledby={`${panelId}-title`} className="rounded-xl border border-border bg-card shadow-sm">
      <h3 id={`${panelId}-title`} className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span>
            Column insights
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              {numericColumns.length} numeric · {categoryColumns.length} category
            </span>
          </span>
          <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
      </h3>
      <div id={panelId} hidden={!open} className="flex flex-col gap-4 border-t border-border px-3 py-3">
        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">Numeric summary</p>
          {numericColumns.length ? (
            <>
              <Select aria-label="Numeric column" value={activeColumn?.id ?? ""} onChange={(event) => setColumnId(event.target.value)}>
                {numericColumns.map((column) => <option key={column.id} value={column.id}>{column.name}</option>)}
              </Select>
              {numeric ? (
                <dl className="grid grid-cols-2 gap-2">
                  <InsightStat label="Sum" value={formatNumber(numeric.sum.value)} detail={`${numeric.sum.validCount} valid values`} />
                  <InsightStat label="Average" value={formatNumber(numeric.average.value)} detail={`${numeric.average.excludedCount} excluded values`} />
                  <InsightStat label="Minimum" value={formatNumber(numeric.minimum.value)} />
                  <InsightStat label="Maximum" value={formatNumber(numeric.maximum.value)} />
                </dl>
              ) : null}
              {warning ? <p role="status" className="text-xs text-amber-700 dark:text-amber-400">{warning}</p> : null}
            </>
          ) : (
            <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
              No included numeric columns. Change a column's detected type in Edit → Manage columns if the source values are numeric.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-xs font-medium text-muted-foreground">Category frequency · top 8</p>
          {categoryColumns.length ? (
            <>
              <Select aria-label="Category column" value={category?.id ?? ""} onChange={(event) => setCategoryId(event.target.value)}>
                {categoryColumns.map((column) => <option key={column.id} value={column.id}>{column.name}</option>)}
              </Select>
              {distribution.length ? (
                <ul className="flex flex-col gap-2.5">
                  {distribution.map(([label, count]) => (
                    <li key={label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
                      <span className="truncate text-sm" title={label}>{label}</span>
                      <span className="text-xs tabular-nums text-muted-foreground">{count.toLocaleString()}</span>
                      <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <span className="block h-full rounded-full bg-ring" style={{ width: `${(count / largest) * 100}%` }} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">No category values in the processed records.</p>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">No included text or boolean columns for frequency analysis.</p>
          )}
        </div>

        <p className="text-[0.7rem] leading-snug text-muted-foreground">
          Based on the current filter, sort and cleaning rules. Grouping does not change these metrics.
        </p>
      </div>
    </section>
  );
}
