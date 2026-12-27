import { ChevronLeft, ChevronRight, ExternalLink, Loader2, Maximize2, Minimize2, RefreshCw, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { RenderedPdf } from "@/lib/docbit/pdf/renderer";
import { cn } from "@/lib/utils";

const ZOOM_STEPS = [50, 75, 100, 125, 150, 200];

/**
 * In-app preview of the real generated PDF. It shows the exact Blob that
 * Download produces, so content, group headings, separators, subtotals, page
 * breaks and repeated headers are the real ones, not a mock-up.
 */
export function PdfLivePreview({ generate, disabled, signature, orientation, onOrientation }: {
  generate: () => Promise<RenderedPdf>;
  disabled: boolean;
  /** Changes whenever anything affecting the PDF changes; used to flag an out-of-date preview. */
  signature: string;
  orientation: "auto" | "portrait" | "landscape";
  onOrientation: (value: "auto" | "portrait" | "landscape") => void;
}) {
  const [info, setInfo] = useState<RenderedPdf | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [builtFor, setBuiltFor] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [zoomIndex, setZoomIndex] = useState(2);
  const [expanded, setExpanded] = useState(false);
  const urlRef = useRef<string | null>(null);
  const runRef = useRef(0);

  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);
  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  async function refresh() {
    const run = ++runRef.current;
    setBusy(true); setError("");
    try {
      const rendered = await generate();
      if (run !== runRef.current) return; // a newer refresh superseded this one
      const next = URL.createObjectURL(rendered.blob);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = next;
      setUrl(next); setInfo(rendered); setBuiltFor(signature); setPage(1);
    } catch (reason) {
      if (run === runRef.current) setError(reason instanceof Error ? reason.message : "Could not generate the preview.");
    } finally {
      if (run === runRef.current) setBusy(false);
    }
  }

  const stale = Boolean(info) && builtFor !== signature;
  const pages = info?.pages ?? 0;
  const go = (next: number) => setPage(Math.max(1, Math.min(pages || 1, Math.round(next) || 1)));
  const zoom = ZOOM_STEPS[zoomIndex]!;
  const frame = url ? `${url}#page=${page}&zoom=${zoom}&toolbar=0&navpanes=0` : null;

  const preview = (
    <div className={cn("overflow-hidden rounded-2xl border border-border bg-card shadow-sm", expanded && "fixed inset-0 z-[90] flex flex-col rounded-none shadow-2xl")}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">Live PDF preview</h2>
          <p className="text-[11px] text-muted-foreground">{info ? `${pages} page${pages === 1 ? "" : "s"} · ${info.orientation}${info.columnSections > 1 ? ` · ${info.columnSections} column sections` : ""}` : "The exact file that Download creates"}</p>
        </div>
        <div className="flex items-center gap-1.5">
          {stale ? <span role="status" className="rounded-full bg-[#a16207] px-2.5 py-1 text-xs font-semibold text-white">Out of date</span> : null}
          <button type="button" onClick={() => setExpanded((value) => !value)} className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted" aria-label={expanded ? "Exit full screen preview" : "Expand preview"}>{expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
          <button type="button" disabled={disabled || busy} onClick={refresh} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50">
            {busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}{info ? "Refresh" : "Generate preview"}
          </button>
        </div>
      </div>

      {info ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/40 px-3 py-2 text-xs">
          <div className="flex items-center gap-1" role="group" aria-label="Page navigation">
            <button type="button" disabled={page <= 1} onClick={() => go(page - 1)} className="grid size-7 place-items-center rounded-md hover:bg-muted disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={15} /></button>
            <label className="flex items-center gap-1 text-muted-foreground">Page
              <input type="number" min={1} max={pages} value={page} onChange={(event) => go(Number(event.target.value))} className="h-7 w-14 rounded-md border border-border bg-background px-1.5 text-center text-foreground" />
              of {pages}
            </label>
            <button type="button" disabled={page >= pages} onClick={() => go(page + 1)} className="grid size-7 place-items-center rounded-md hover:bg-muted disabled:opacity-40" aria-label="Next page"><ChevronRight size={15} /></button>
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="Zoom">
            <button type="button" disabled={zoomIndex === 0} onClick={() => setZoomIndex(zoomIndex - 1)} className="grid size-7 place-items-center rounded-md hover:bg-muted disabled:opacity-40" aria-label="Zoom out"><ZoomOut size={15} /></button>
            <span className="w-10 text-center tabular-nums text-muted-foreground">{zoom}%</span>
            <button type="button" disabled={zoomIndex === ZOOM_STEPS.length - 1} onClick={() => setZoomIndex(zoomIndex + 1)} className="grid size-7 place-items-center rounded-md hover:bg-muted disabled:opacity-40" aria-label="Zoom in"><ZoomIn size={15} /></button>
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="Orientation">
            {(["auto", "portrait", "landscape"] as const).map((value) => (
              <button key={value} type="button" onClick={() => onOrientation(value)} aria-pressed={orientation === value} className={cn("h-7 rounded-md px-2 capitalize", orientation === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>{value}</button>
            ))}
          </div>
          <a href={url ?? undefined} target="_blank" rel="noreferrer" className="ml-auto inline-flex h-7 items-center gap-1 rounded-md px-2 text-muted-foreground hover:bg-muted"><ExternalLink size={13} /> New tab</a>
        </div>
      ) : null}

      {info && pages > 1 ? (
        <div className="flex gap-1 overflow-x-auto border-b border-border px-3 py-2" role="navigation" aria-label="Pages">
          {Array.from({ length: Math.min(pages, 60) }, (_, index) => index + 1).map((number) => (
            <button key={number} type="button" onClick={() => go(number)} aria-current={number === page ? "page" : undefined} className={cn("h-7 min-w-7 shrink-0 rounded-md border px-1.5 text-[11px] tabular-nums", number === page ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border text-muted-foreground hover:bg-muted")}>{number}</button>
          ))}
          {pages > 60 ? <span className="self-center px-1 text-[11px] text-muted-foreground">+{pages - 60} more</span> : null}
        </div>
      ) : null}

      <div className={cn("bg-muted/30", expanded ? "min-h-0 flex-1" : "h-[min(42vh,22rem)] min-h-56 sm:h-[420px]")}>
        {frame ? <iframe key={`${frame}`} src={frame} title="Generated PDF preview" className="size-full border-0 bg-white" />
          : <div className="grid size-full place-items-center p-6 text-center text-xs text-muted-foreground">{error ? <span role="alert" className="text-destructive">{error}</span> : disabled ? "Load a dataset with at least one included column to preview the PDF." : "Generate a preview to see the real table, group headings, subtotals and page breaks."}</div>}
      </div>
      {error && frame ? <p role="alert" className="border-t border-border px-4 py-2 text-xs text-destructive">{error}</p> : null}
    </div>
  );
  return expanded ? createPortal(preview, document.body) : preview;
}
