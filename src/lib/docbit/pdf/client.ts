import { collapseView } from "../process.ts";
import { createPdfAbortError, isPdfAbortError, type PdfProgressInfo, type RenderedPdf } from "./renderer.ts";
import type { ReportModel } from "../report-model.ts";
import type { ProcessResult, ReportConfig } from "../types.ts";
import type { PdfWorkerRequest, PdfWorkerResponse } from "../../../workers/pdf.worker.ts";

export type RenderPdfClientOptions = {
  signal?: AbortSignal;
  onProgress?: (progress: PdfProgressInfo) => void;
  collapseGroups?: boolean;
  generatedAt?: string;
};

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<
  number,
  {
    resolve: (value: RenderedPdf) => void;
    reject: (reason?: unknown) => void;
    onProgress?: (progress: PdfProgressInfo) => void;
    cleanupAbort?: () => void;
  }
>();

function resetWorker(reason?: unknown) {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  if (pending.size > 0) {
    const error = reason instanceof Error ? reason : new Error("PDF worker terminated.");
    for (const entry of pending.values()) {
      entry.cleanupAbort?.();
      entry.reject(error);
    }
    pending.clear();
  }
}

function getPdfWorker(): Worker | null {
  if (typeof Worker === "undefined") return null;
  if (!worker) {
    try {
      worker = new Worker(new URL("../../../workers/pdf.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (event: MessageEvent<PdfWorkerResponse>) => {
        const payload = event.data;
        const entry = pending.get(payload.id);
        if (!entry) return;
        if (payload.type === "progress") {
          entry.onProgress?.(payload.progress);
          return;
        }
        pending.delete(payload.id);
        entry.cleanupAbort?.();
        if (!payload.ok) {
          entry.reject(new Error(payload.error));
          return;
        }
        entry.resolve({
          blob: new Blob([payload.buffer], { type: "application/pdf" }),
          pages: payload.pages,
          pageWidth: payload.pageWidth,
          pageHeight: payload.pageHeight,
          orientation: payload.orientation,
          columnSections: payload.columnSections,
        });
      };
      worker.onerror = (event) => {
        resetWorker(new Error(event.message || "PDF worker failed."));
      };
      worker.onmessageerror = () => {
        resetWorker(new Error("Could not transfer PDF payload from background worker."));
      };
    } catch {
      worker = null;
      return null;
    }
  }
  return worker;
}

export async function renderPdfDocumentInWorker(
  result: ProcessResult,
  report: ReportConfig,
  model?: ReportModel,
  options?: RenderPdfClientOptions,
): Promise<RenderedPdf> {
  if (options?.signal?.aborted) throw createPdfAbortError();

  const activeWorker = getPdfWorker();
  if (!activeWorker) {
    const { renderPdfDocument } = await import("./renderer.ts");
    const effectiveResult = options?.collapseGroups && result.groupKeys.length
      ? { ...result, view: collapseView(result.view, result.groupKeys) }
      : result;
    return renderPdfDocument(effectiveResult, report, model, {
      signal: options?.signal,
      onProgress: options?.onProgress,
      generatedAt: options?.generatedAt,
      yieldBetweenChunks: true,
    });
  }

  try {
    return await new Promise<RenderedPdf>((resolve, reject) => {
      const id = nextId++;
      const signal = options?.signal;
      const onAbort = () => {
        const entry = pending.get(id);
        if (!entry) return;
        pending.delete(id);
        entry.cleanupAbort?.();
        const abortError = createPdfAbortError();
        // Immediately terminate the worker thread so CPU/memory work stops at once.
        resetWorker(abortError);
        reject(abortError);
      };
      const cleanupAbort = signal ? () => signal.removeEventListener("abort", onAbort) : undefined;
      if (signal) signal.addEventListener("abort", onAbort, { once: true });

      pending.set(id, { resolve, reject, onProgress: options?.onProgress, cleanupAbort });
      const request: PdfWorkerRequest = {
        id,
        result,
        report,
        model,
        collapseGroups: options?.collapseGroups,
        generatedAt: options?.generatedAt,
      };
      activeWorker.postMessage(request);
    });
  } catch (error) {
    if (isPdfAbortError(error) || options?.signal?.aborted) {
      throw createPdfAbortError();
    }
    // Validation/configuration errors from renderer are genuine; fallback on worker infra errors.
    const message = error instanceof Error ? error.message : "";
    if (message.startsWith("Cannot generate a PDF") || message.startsWith("Generated PDF")) {
      throw error;
    }
    const { renderPdfDocument } = await import("./renderer.ts");
    const effectiveResult = options?.collapseGroups && result.groupKeys.length
      ? { ...result, view: collapseView(result.view, result.groupKeys) }
      : result;
    return renderPdfDocument(effectiveResult, report, model, {
      signal: options?.signal,
      onProgress: options?.onProgress,
      generatedAt: options?.generatedAt,
      yieldBetweenChunks: true,
    });
  }
}
