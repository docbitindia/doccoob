import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { ShieldCheck } from "lucide-react";

import { analyzeQuality, SEVERITY_LABELS, SEVERITY_ORDER } from "@/lib/docbit/quality.ts";
import type { PreparationConfig, QualityIssue } from "@/lib/docbit/types.ts";
import { Button } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { useStudio } from "@/store/studio";
import { isLargeDataset, requestQualityScan, useProcessingStore } from "./processing-store";

/**
 * Unified data-quality section for the Overview. Issues are classified
 * (error / inconsistency / anomaly / info), explainable, and connected to an
 * explicit action — never a silent modification.
 */
export function QualitySection() {
  const dataset = useStudio((s) => s.dataset);
  const preparation = useStudio((s) => s.preparation);
  const dismissedIssues = useStudio((s) => s.dismissedIssues);
  const dismissIssue = useStudio((s) => s.dismissIssue);
  const restoreDismissedIssue = useStudio((s) => s.restoreDismissedIssue);
  const setTextPreparation = useStudio((s) => s.setTextPreparation);
  const setTool = useStudio((s) => s.setTool);
  const setOrganizeCategory = useStudio((s) => s.setOrganizeCategory);
  const [showDismissed, setShowDismissed] = useState(false);
  const deferredPreparation: PreparationConfig = useDeferredValue(preparation);
  const large = isLargeDataset(dataset);
  const asyncScan = useProcessingStore((s) => s.qualityScan);
  const scanning = useProcessingStore((s) => s.qualityScanning);

  useEffect(() => {
    if (!dataset || !large) return;
    requestQualityScan(dataset, deferredPreparation);
  }, [dataset, large, deferredPreparation]);

  const syncScan = useMemo(
    () => (dataset && !large ? analyzeQuality(dataset, deferredPreparation, { detection: deferredPreparation.missing.detection }) : null),
    [dataset, large, deferredPreparation],
  );
  const scan = large ? asyncScan : syncScan;
  const [confirmApply, setConfirmApply] = useState<QualityIssue | null>(null);
  if (!dataset) return null;
  if (!scan) {
    return (
      <section className="rounded-2xl border border-border bg-card p-3.5 shadow-sm">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-muted-foreground" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-foreground">Data quality</h3>
          <span className="rounded-full bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
            {scanning ? "Checking data…" : "Queued"}
          </span>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">Analyzing {dataset.rows.length.toLocaleString("en-US")} records in the background.</p>
      </section>
    );
  }

  const issues = scan.issues
    .filter((issue) => !dismissedIssues.includes(issue.id))
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.rowsAffected - a.rowsAffected);
  const dismissedCount = dismissedIssues.length;
  const errors = issues.filter((issue) => issue.severity === "error").length;

  function runAction(issue: QualityIssue) {
    const action = issue.action;
    if (!action) return;
    if (action.kind === "open") {
      if (action.tool === "clean" || action.tool === "formula") setOrganizeCategory("clean");
      if (action.tool === "filter" || action.tool === "sort" || action.tool === "groups") setOrganizeCategory("arrange");
      setTool(action.tool);
      return;
    }
    if (action.kind === "preparation") setConfirmApply(issue);
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-3.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className={cn("size-4", errors ? "text-rose-600" : "text-emerald-600")} aria-hidden="true" />
          <h3 className="text-sm font-semibold text-foreground">Data quality</h3>
          <span className={cn(
            "rounded-full px-2 py-1 text-[10px] font-semibold",
            errors ? "bg-rose-500/10 text-rose-700 dark:text-rose-300" : issues.length ? "bg-amber-500/10 text-amber-700 dark:text-amber-300" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
          )}>
            {errors ? `${errors} error${errors === 1 ? "" : "s"}` : issues.length ? `${issues.length} observation${issues.length === 1 ? "" : "s"}` : "No issues found"}
          </span>
        </div>
        {dismissedCount ? (
          <Button size="sm" variant="ghost" onClick={() => setShowDismissed((value) => !value)}>
            {showDismissed ? "Hide dismissed" : `${dismissedCount} dismissed`}
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">Observations only become changes when you apply them; every action is previewed and reversible.</p>

      {issues.length ? (
        <ul className="mt-3 flex flex-col gap-2">
          {issues.slice(0, 12).map((issue) => (
            <li key={issue.id} className="rounded-xl border border-border p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <span className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                      issue.severity === "error" && "bg-rose-500/10 text-rose-700 dark:text-rose-300",
                      issue.severity === "warning" && "bg-amber-500/10 text-amber-700 dark:text-amber-300",
                      issue.severity === "anomaly" && "bg-blue-500/10 text-blue-700 dark:text-blue-300",
                      issue.severity === "info" && "bg-muted text-muted-foreground",
                    )}>{SEVERITY_LABELS[issue.severity]}</span>
                    {issue.columnName ? <span className="truncate">{issue.columnName}</span> : null}
                  </p>
                  <p className="mt-1 text-xs text-foreground">{issue.description}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{issue.suggestion}</p>
                  {issue.confidence !== undefined ? <p className="mt-1 text-[10px] text-muted-foreground">Confidence {Math.round(issue.confidence * 100)}%.</p> : null}
                </div>
              </div>
              {issue.sample?.length ? (
                <p className="mt-1.5 truncate text-[11px] text-muted-foreground">e.g. {issue.sample.slice(0, 3).map((cell) => `“${cell.value === "" ? "blank" : cell.value}”`).join(", ")}</p>
              ) : null}
              <div className="mt-2 flex gap-2">
                {issue.action ? <Button size="sm" variant="outline" onClick={() => runAction(issue)}>{issue.action.kind === "preparation" ? "Prepare fix…" : "Open tool"}</Button> : null}
                <Button size="sm" variant="ghost" onClick={() => dismissIssue(issue.id)}>Dismiss</Button>
              </div>
            </li>
          ))}
          {issues.length > 12 ? <li className="text-[11px] text-muted-foreground">{(issues.length - 12).toLocaleString("en-US")} more observation(s) not listed.</li> : null}
        </ul>
      ) : (
        <p className="mt-3 rounded-lg bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">No missing values, duplicates, invalid values or inconsistencies detected in the current data.</p>
      )}

      {showDismissed && dismissedCount ? (
        <div className="mt-3 rounded-xl border border-dashed border-border p-3">
          <p className="text-xs font-medium text-foreground">Dismissed observations</p>
          <ul className="mt-1.5 flex flex-col gap-1">
            {dismissedIssues.slice(0, 10).map((id) => (
              <li key={id} className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="truncate">{id}</span>
                <Button size="sm" variant="ghost" onClick={() => restoreDismissedIssue(id)}>Restore</Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ApplyConfirm issue={confirmApply} onClose={() => setConfirmApply(null)} onApply={(issue) => {
        const action = issue.action;
        if (!action || action.kind !== "preparation") return;
        // The suggested patch is scoped text settings; applied explicitly and undoable from history.
        setTextPreparation(action.patch.text ?? { trim: false, collapseSpaces: false, caseMode: "none", columnIds: [] });
        setConfirmApply(null);
        setOrganizeCategory("clean");
        setTool("clean");
      }} />
    </section>
  );
}

function ApplyConfirm({ issue, onClose, onApply }: { issue: QualityIssue | null; onClose: () => void; onApply: (issue: QualityIssue) => void }) {
  if (!issue || issue.action?.kind !== "preparation") return null;
  const action = issue.action;
  return (
    <div className="fixed inset-0 z-[75]">
      <button type="button" aria-label="Close confirmation" tabIndex={-1} onClick={onClose} className="fade-in absolute inset-0 w-full bg-slate-950/40 backdrop-blur-[2px]" />
      <div className="sheet-in docbit-sheet-above-nav fixed inset-x-0 bottom-0 mx-auto w-full max-w-md rounded-t-2xl border border-b-0 border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] shadow-2xl">
        <p className="text-sm font-semibold text-foreground">{action.label}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Affects {issue.rowsAffected.toLocaleString("en-US")} value(s){issue.columnName ? ` in “${issue.columnName}”` : ""}. Nothing is applied until you confirm; the change is reversible from the preparation history.
        </p>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => onApply(issue)}>Apply in Clean tool</Button>
        </div>
      </div>
    </div>
  );
}
