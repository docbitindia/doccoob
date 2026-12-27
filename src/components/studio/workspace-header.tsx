import * as Menu from "@radix-ui/react-dropdown-menu";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronDown, ChevronUp, Download, FileSpreadsheet, House, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { formatBytes } from "@/lib/docbit/limits.ts";
import { useStudio } from "@/store/studio";
import { ThemeToggle } from "./theme-toggle";
import { currentPath, navigate, parseRoute, subscribeRoute } from "@/lib/app-router";
import { Button, SearchableSelect, Select } from "@/components/ui/primitives";

function useIsDesktop() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia("(min-width: 1024px)");
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => false,
  );
}

export function WorkspaceHeader({ onDownload, navigationVisible, onToggleNavigation }: {
  onDownload: (kind: "csv" | "xlsx" | "json") => void;
  navigationVisible: boolean;
  onToggleNavigation: () => void;
}) {
  const dataset = useStudio((s) => s.dataset);
  const primarySection = useStudio((s) => s.primarySection);
  const busy = useStudio((s) => s.busy);
  const selectWorksheet = useStudio((s) => s.selectWorksheet);
  const controlsBarOpen = useStudio((s) => s.controlsBarOpen);
  const setControlsBarOpen = useStudio((s) => s.setControlsBarOpen);
  const pathname = useSyncExternalStore(subscribeRoute, currentPath, () => "/");
  const route = parseRoute(pathname);
  const page = route.kind === "workspace" ? route.page : "edit";
  const isDesktop = useIsDesktop();
  const [confirmExit, setConfirmExit] = useState(false);

  if (!dataset) return null;

  const sheetNames = dataset.meta.sheetNames;
  const showWorksheets =
    page !== "edit" &&
    page !== "pdf-generation" &&
    primarySection !== "pdf-report" &&
    !!sheetNames &&
    sheetNames.length > 1;
  const fileName = dataset.meta.fileName;
  const exportMenu = (
    <Menu.Root>
      <Menu.Trigger asChild>
        <button type="button" disabled={busy !== null} aria-label="Export data" title="Export data" className={isDesktop ? "workspace-export" : "workspace-export-icon"}>
          <Download className="size-[1.1rem]" aria-hidden="true" />
          {isDesktop ? <span>Export</span> : null}
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={8} className="z-50 min-w-44 border border-border bg-popover p-1 shadow-panel">
          {([ ["csv", "CSV"], ["xlsx", "Excel workbook"], ["json", "JSON"] ] as const).map(([kind, label]) => (
            <Menu.Item key={kind} onSelect={() => onDownload(kind)} className="flex h-11 cursor-pointer items-center px-3 text-sm text-foreground outline-none data-[highlighted]:bg-muted">{label}</Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );

  return (
    <>
    <header className="workspace-header workspace-chrome-header pt-safe px-safe z-20 shrink-0 border-b border-border bg-background">
      <div className="flex min-h-14 min-w-0 items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
        {isDesktop ? (
          <button type="button" onClick={onToggleNavigation} aria-label={navigationVisible ? "Hide workspace navigation" : "Show workspace navigation"} aria-expanded={navigationVisible} aria-controls={navigationVisible ? "workspace-navigation" : undefined} title={navigationVisible ? "Hide workspace navigation" : "Show workspace navigation"} className="workspace-header-icon workspace-navigation-toggle">
            {navigationVisible ? <PanelLeftClose className="size-[1.15rem]" aria-hidden="true" /> : <PanelLeftOpen className="size-[1.15rem]" aria-hidden="true" />}
          </button>
        ) : null}
        <button type="button" onClick={() => setConfirmExit(true)} aria-label="Go to home" title="Home" className="workspace-header-icon workspace-home-icon">
          <House className="size-[1.15rem]" aria-hidden="true" />
        </button>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
          <span className="min-w-0 truncate text-xs font-semibold leading-4 text-foreground sm:text-[0.95rem] sm:leading-5" title={fileName}>{fileName}</span>
          <div className="flex min-w-0 items-center gap-1.5 text-[0.68rem] leading-4 text-muted-foreground" aria-label={`File size ${formatBytes(dataset.meta.size)}, ${dataset.rows.length.toLocaleString("en-US")} rows`}>
            <span>{formatBytes(dataset.meta.size)}</span>
            <span aria-hidden="true">·</span>
            <span>{dataset.rows.length.toLocaleString("en-US")} rows</span>
          </div>
        </div>
        {exportMenu}
        <ThemeToggle className="workspace-header-theme" />
      </div>
      {showWorksheets ? (
        controlsBarOpen ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-3 py-2 sm:px-4">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-initial">
              <label htmlFor="docbit-worksheet" className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-foreground">
                <FileSpreadsheet className="size-4 text-primary" aria-hidden="true" />
                <span>Worksheet</span>
              </label>
              <div className="min-w-[10.5rem] flex-1 sm:w-60 sm:flex-none">
                {sheetNames.length > 6 ? (
                  <SearchableSelect
                    id="docbit-worksheet"
                    ariaLabel="Select worksheet to import"
                    searchPlaceholder="Search worksheets…"
                    value={dataset.meta.sheetName}
                    disabled={busy === "read"}
                    options={sheetNames.map((name) => ({ value: name, label: name }))}
                    onValueChange={(value) => void selectWorksheet(value)}
                    triggerClassName="h-8 text-xs pointer-coarse:h-9"
                  />
                ) : (
                  <Select
                    id="docbit-worksheet"
                    aria-label="Select worksheet to import"
                    value={dataset.meta.sheetName}
                    disabled={busy === "read"}
                    onChange={(event) => void selectWorksheet(event.target.value)}
                    className="h-8 text-xs pointer-coarse:h-9"
                  >
                    {sheetNames.map((name) => <option key={name} value={name}>{name}</option>)}
                  </Select>
                )}
              </div>
              {isDesktop ? (
                <span className="text-xs text-muted-foreground">
                  {sheetNames.length} sheets · Switching resets report transformations
                </span>
              ) : null}
            </div>
            <button
              type="button"
              aria-label="Hide workspace dropdown"
              aria-expanded={true}
              title="Hide worksheet selector"
              onClick={() => setControlsBarOpen(false)}
              className="ml-auto inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-border bg-card px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-9"
            >
              <ChevronUp className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Hide</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/30 px-3 py-1.5 sm:px-4">
            <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <FileSpreadsheet className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate font-medium text-foreground">{dataset.meta.sheetName}</span>
              <span className="shrink-0">({sheetNames.length} sheets)</span>
            </div>
            <button
              type="button"
              aria-label="Show workspace dropdown"
              aria-expanded={false}
              title="Show worksheet selector"
              onClick={() => setControlsBarOpen(true)}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronDown className="size-3.5" aria-hidden="true" />
              <span>Show</span>
            </button>
          </div>
        )
      ) : null}

    </header>
    <Dialog.Root open={confirmExit} onOpenChange={setConfirmExit}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[90] bg-slate-950/45 backdrop-blur-[2px]" />
        <Dialog.Content aria-describedby="workspace-exit-description" className="fixed left-1/2 top-1/2 z-[100] w-[min(420px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-5 text-foreground shadow-2xl outline-none">
          <Dialog.Title className="text-base font-semibold">Leave this workspace?</Dialog.Title>
          <Dialog.Description id="workspace-exit-description" className="mt-2 text-sm leading-6 text-muted-foreground">
            Your workspace stays in this browser. You can return to it from the home screen.
          </Dialog.Description>
          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <button type="button" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-input bg-background px-4 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Stay here</button>
            </Dialog.Close>
            <Button type="button" variant="danger" onClick={() => { setConfirmExit(false); useStudio.getState().closeToDesk(); navigate("/"); }} className="min-h-10 rounded-lg px-4 text-sm font-semibold focus-visible:ring-offset-card">Leave workspace</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
    </>
  );
}
