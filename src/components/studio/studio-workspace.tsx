import { Lock } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";

import { processDataset } from "@/lib/docbit/process.ts";
import { currentPath, parseRoute, workspacePath, type WorkspacePage } from "@/lib/app-router";
import { subscribeRoute } from "@/lib/app-router";
import { useStudio } from "@/store/studio";

import { setSavedCells } from "./autosave";
import { commitActiveCellBeforeNavigation } from "./cell-edit-navigation";
import { ProcessingBanner } from "./processing-banner";
import { ToastViewport, showToast } from "./toast";
import { useIssues, useProcessed, useProcessingBridge } from "./use-processed";
import { WorkspaceHeader } from "./workspace-header";
import { WorkspaceNavigation } from "./workspace-navigation";

const DataGrid = lazy(() => import("./grid").then((m) => ({ default: m.DataGrid })));
const ArrangePanel = lazy(() => import("./inspector").then((m) => ({ default: m.ArrangePanel })));
const CalculatePanel = lazy(() => import("./inspector").then((m) => ({ default: m.CalculatePanel })));
const CleanPanel = lazy(() => import("./clean-panel").then((m) => ({ default: m.CleanPanel })));
const PdfQuickPanel = lazy(() => import("./pdf-quick-panel").then((m) => ({ default: m.PdfQuickPanel })));

const ACCEPT = ".csv,.tsv,.xlsx,.xls,.xlsm,.json,text/csv,application/json";
const DESKTOP = "(min-width: 1024px)";

function useDesktop() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(DESKTOP);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia(DESKTOP).matches,
    () => false,
  );
}

export function Studio() {
  const dataset = useStudio((s) => s.dataset);
  const workspaceId = useStudio((s) => s.workspaceId);
  const pathname = useSyncExternalStore(subscribeRoute, currentPath, () => "/");
  const route = parseRoute(pathname);
  const page: WorkspacePage = route.kind === "workspace" ? route.page : "edit";
  const importError = useStudio((s) => s.importError);
  const setTool = useStudio((s) => s.setTool);
  const importFile = useStudio((s) => s.importFile);
  const setBusy = useStudio((s) => s.setBusy);
  const undoEdit = useStudio((s) => s.undoEdit);
  const redoEdit = useStudio((s) => s.redoEdit);
  const desktop = useDesktop();
  const [navigationVisible, setNavigationVisible] = useState(true);
  useProcessingBridge();
  const processed = useProcessed();
  const issues = useIssues();
  const inputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const state = useStudio.getState();
    setSavedCells(state.dataset ? state : null);
  }, [workspaceId, Boolean(dataset)]);

  useEffect(() => () => { setSavedCells(null); }, []);

  useEffect(() => {
    if (route.kind !== "workspace") return;
    switch (route.page) {
      case "edit": setTool("columns"); break;
      case "arrange": if (useStudio.getState().primarySection !== "organize" || useStudio.getState().organizeCategory !== "arrange") setTool("filter"); break;
      case "clean": setTool("clean"); break;
      case "calculate": setTool("formula"); break;
      case "pdf-generation": setTool("report"); break;
    }
  }, [pathname, route.kind, route, setTool]);

  useEffect(() => {
    function onHistoryShortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      event.preventDefault();
      if (event.shiftKey) redoEdit();
      else undoEdit();
    }
    function onRedoShortcut(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "y") return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      event.preventDefault();
      redoEdit();
    }
    window.addEventListener("keydown", onHistoryShortcut);
    window.addEventListener("keydown", onRedoShortcut);
    return () => {
      window.removeEventListener("keydown", onHistoryShortcut);
      window.removeEventListener("keydown", onRedoShortcut);
    };
  }, [undoEdit, redoEdit]);

  const errors = issues.filter((issue) => issue.level === "error");
  const message = notice || importError || errors[0]?.message;
  useEffect(() => {
    if (message) showToast({ message: message.length > 90 ? `${message.slice(0, 87)}…` : message, kind: "error" });
  }, [message]);

  if (!dataset) return null;

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    if (!commitActiveCellBeforeNavigation()) { event.target.value = ""; return; }
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setNotice(null);
    void importFile(file);
  }

  async function download(kind: "csv" | "xlsx" | "json") {
    const state = useStudio.getState();
    if (!state.dataset) return;
    setNotice(null);
    setBusy("export");
    try {
      // Allow the UI busy indicator to paint before serializing large files.
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      const { useProcessingStore, isLargeDataset } = await import("./processing-store");
      const procState = useProcessingStore.getState();
      const result = isLargeDataset(state.dataset) && procState.result && !procState.processing && !procState.cancelled
        ? procState.result
        : processDataset(state.dataset, {
            filters: state.filters,
            sorts: state.sorts,
            replacements: state.replacements,
            groups: state.groups,
            totals: state.totals,
            search: state.search,
            includeStructural: state.includeStructural,
            preparation: state.preparation,
          });
      const transfer = await import("@/lib/docbit/transfer.ts");
      if (kind === "csv") {
        transfer.saveBlob(transfer.buildCsv(result), transfer.safeFilename(state.report.title || state.dataset.meta.fileName, "csv"));
      } else if (kind === "xlsx") {
        const blob = await transfer.buildXlsx(result);
        transfer.saveBlob(blob, transfer.safeFilename(state.report.title || state.dataset.meta.fileName, "xlsx"));
      } else {
        transfer.saveBlob(transfer.buildJson(result, state.dataset.meta), transfer.safeFilename(state.report.title || state.dataset.meta.fileName, "json"));
      }
      showToast("Exported successfully");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not prepare that download.");
    } finally {
      setBusy(null);
    }
  }

  const pageTitle: Record<WorkspacePage, [string, string]> = {
    edit: ["Edit", "Edit records and manage the columns in your dataset."],
    arrange: ["Arrange records", "Manage how records are filtered, ordered, grouped and summarized."],
    clean: ["Clean data", "Choose a cleaning category and review its effect before applying changes."],
    calculate: ["Calculate fields", "Create calculated columns from values already in your dataset."],
    "pdf-generation": ["PDF Generation", "Configure and generate a report from this workspace."],
  };
  const isPdf = page === "pdf-generation";
  return (
    <div className="flex h-dvh min-h-0 flex-col bg-background">
      <ToastViewport />
      <WorkspaceHeader navigationVisible={navigationVisible} onToggleNavigation={() => setNavigationVisible((visible) => !visible)} onDownload={(kind) => { if (commitActiveCellBeforeNavigation()) void download(kind); }} />
      <ProcessingBanner />

      <div className="px-safe flex min-h-0 flex-1">
        {desktop && navigationVisible ? <WorkspaceNavigation desktop /> : null}

        <div className="workspace-content-column flex min-h-0 min-w-0 flex-1 flex-col">
          {!processed ? (
            <div role="status" className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              <p className="text-sm font-medium text-foreground">Preparing {dataset.rows.length.toLocaleString("en-US")} records…</p>
              <p className="text-xs text-muted-foreground">Large tables stay interactive while background processing finishes.</p>
            </div>
          ) : (
            <Suspense fallback={<p role="status" className="p-6 text-sm text-muted-foreground">Loading workspace tools…</p>}>
              {page === "edit" ? <DataGrid /> : null}
              {page === "arrange" ? <RoutePage title={pageTitle.arrange[0]} subtitle={pageTitle.arrange[1]} hideHeading><ArrangePanel /></RoutePage> : null}
              {page === "clean" ? <RoutePage title={pageTitle.clean[0]} subtitle={pageTitle.clean[1]} hideHeading><CleanPanel /></RoutePage> : null}
              {page === "calculate" ? <RoutePage title={pageTitle.calculate[0]} subtitle={pageTitle.calculate[1]} hideHeading><CalculatePanel /></RoutePage> : null}
              {isPdf ? <PdfQuickPanel /> : null}
            </Suspense>
          )}
          {!desktop && navigationVisible ? <WorkspaceNavigation desktop={false} /> : null}
          {desktop ? (
            <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-card px-3 py-1.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="size-3" aria-hidden="true" />
                Processed on this device. Your file is never uploaded or changed.
              </span>
            </footer>
          ) : null}
        </div>
      </div>

      <input ref={inputRef} type="file" accept={ACCEPT} className="sr-only" aria-label="Open another file" onChange={onFile} />
    </div>
  );
}

function RoutePage({ title, subtitle, children, hideHeading = false }: { title: string; subtitle: string; children: React.ReactNode; hideHeading?: boolean }) {
  const dataset = useStudio((state) => state.dataset);
  return (
    <main className="min-h-0 flex-1 touch-pan-y overflow-y-auto bg-background px-4 py-5 pb-[calc(5.75rem+30px+env(safe-area-inset-bottom,0px))] sm:px-6 sm:pt-7 lg:px-8 lg:pb-8">
      <div className="mx-auto max-w-5xl">
        {!hideHeading ? (
          <header className="workspace-page-heading mb-5 overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-sm sm:mb-6 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[.17em] text-blue-700 dark:text-blue-300">Data workspace <span className="px-1 text-border">/</span> Prepare</p>
                <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{title}</h1>
                <p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground sm:text-sm sm:leading-6">{subtitle}</p>
              </div>
              {dataset ? (
                <div className="flex shrink-0 gap-2">
                  <span className="rounded-xl border border-border bg-background px-2.5 py-2 text-[10px] font-medium text-muted-foreground"><strong className="mr-1 text-foreground">{dataset.rows.length.toLocaleString()}</strong>rows</span>
                  <span className="rounded-xl border border-border bg-background px-2.5 py-2 text-[10px] font-medium text-muted-foreground"><strong className="mr-1 text-foreground">{dataset.columns.length.toLocaleString()}</strong>columns</span>
                </div>
              ) : null}
            </div>
          </header>
        ) : null}
        {children}
      </div>
    </main>
  );
}
