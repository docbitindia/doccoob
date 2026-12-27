import { collapseView } from "../lib/docbit/process.ts";
import { renderPdfBuffer, type PdfProgressInfo } from "../lib/docbit/pdf/renderer.ts";
import type { ReportModel } from "../lib/docbit/report-model.ts";
import type { ProcessResult, ReportConfig } from "../lib/docbit/types.ts";

export type PdfWorkerRequest = {
  id: number;
  result: ProcessResult;
  report: ReportConfig;
  model?: ReportModel;
  collapseGroups?: boolean;
  generatedAt?: string;
};

export type PdfWorkerResponse =
  | {
      id: number;
      type: "progress";
      progress: PdfProgressInfo;
    }
  | {
      id: number;
      type?: "result";
      ok: true;
      buffer: ArrayBuffer;
      pages: number;
      pageWidth: number;
      pageHeight: number;
      orientation: "portrait" | "landscape";
      columnSections: number;
    }
  | {
      id: number;
      type?: "result";
      ok: false;
      error: string;
    };

self.onmessage = async (event: MessageEvent<PdfWorkerRequest>) => {
  const { id, result, report, model, collapseGroups, generatedAt } = event.data;
  try {
    const emitProgress = (progress: PdfProgressInfo) => {
      const msg: PdfWorkerResponse = { id, type: "progress", progress };
      self.postMessage(msg);
    };
    emitProgress({
      percent: 2,
      stage: "preparing",
      detail: "Preparing dataset rows…",
      processedRows: 0,
      totalRows: result.rows.length,
    });
    const effectiveResult = collapseGroups && result.groupKeys.length
      ? { ...result, view: collapseView(result.view, result.groupKeys) }
      : result;
    const rendered = await renderPdfBuffer(effectiveResult, report, model, {
      generatedAt,
      onProgress: emitProgress,
    });
    const response: PdfWorkerResponse = { id, type: "result", ok: true, ...rendered };
    self.postMessage(response, { transfer: [rendered.buffer] });
  } catch (error) {
    const response: PdfWorkerResponse = {
      id,
      type: "result",
      ok: false,
      error: error instanceof Error ? error.message : "Could not generate the PDF.",
    };
    self.postMessage(response);
  }
};
