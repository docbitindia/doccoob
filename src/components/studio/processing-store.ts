import { create } from "zustand";
import { processDataset, type ProcessConfig } from "@/lib/docbit/process.ts";
import { analyzeQuality, type QualityScanResult } from "@/lib/docbit/quality.ts";
import { createRequestGate } from "@/lib/docbit/request-gate.ts";
import type { Dataset, PreparationConfig, ProcessResult } from "@/lib/docbit/types.ts";

/**
 * Datasets above this many rows (or wide tables above WORKER_CELL_THRESHOLD cells)
 * are processed in a Web Worker so the editor UI remains smooth while filtering,
 * sorting, cleaning, or editing large spreadsheets.
 */
export const WORKER_ROW_THRESHOLD = 3_000;
export const WORKER_CELL_THRESHOLD = 50_000;

export function isLargeDataset(dataset: Dataset | null): boolean {
  if (!dataset) return false;
  return dataset.rows.length > WORKER_ROW_THRESHOLD || dataset.rows.length * dataset.columns.length > WORKER_CELL_THRESHOLD;
}

export type ProcessingState = {
  /** Latest completed result for a large dataset (may be one step behind while `processing`). */
  result: ProcessResult | null;
  processing: boolean;
  cancelled: boolean;
  error: string | null;
  startedAt: number | null;
  recordCount: number;
  qualityScan: QualityScanResult | null;
  qualityScanning: boolean;
};

export const useProcessingStore = create<ProcessingState>(() => ({
  result: null,
  processing: false,
  cancelled: false,
  error: null,
  startedAt: null,
  recordCount: 0,
  qualityScan: null,
  qualityScanning: false,
}));

const gate = createRequestGate();
const qualityGate = createRequestGate();
let worker: Worker | null = null;
let sentDataset: Dataset | null = null;
let sentVersion = 0;
let lastRequest: { dataset: Dataset; config: ProcessConfig } | null = null;

type WorkerOutMessage =
  | { type: "result"; id: number; result: ProcessResult }
  | { type: "error"; id: number; message: string }
  | { type: "quality-result"; id: number; scan: QualityScanResult }
  | { type: "quality-error"; id: number; message: string };

function ensureWorker(): Worker | null {
  if (worker) return worker;
  if (typeof Worker === "undefined") return null;
  try {
    const instance = new Worker(new URL("../../workers/process.worker.ts", import.meta.url), { type: "module" });
    instance.onmessage = (event: MessageEvent<WorkerOutMessage>) => {
      const message = event.data;
      if (message.type === "quality-result") {
        if (!qualityGate.isCurrent(message.id)) return;
        useProcessingStore.setState({ qualityScan: message.scan, qualityScanning: false });
        return;
      }
      if (message.type === "quality-error") {
        if (!qualityGate.isCurrent(message.id)) return;
        useProcessingStore.setState({ qualityScanning: false });
        return;
      }
      if (!gate.isCurrent(message.id)) return;
      if (message.type === "result") {
        useProcessingStore.setState({ result: message.result, processing: false, startedAt: null });
      } else {
        useProcessingStore.setState({ processing: false, startedAt: null, error: message.message });
      }
    };
    instance.onerror = () => {
      const hadProcess = gate.active;
      const hadQuality = qualityGate.active;
      disposeWorker();
      useProcessingStore.setState({
        ...(hadProcess ? { processing: false, startedAt: null, error: "Background processing stopped unexpectedly. Retry to continue." } : {}),
        ...(hadQuality ? { qualityScanning: false } : {}),
      });
    };
    worker = instance;
    return worker;
  } catch {
    return null;
  }
}

function syncWorkerDataset(active: Worker, dataset: Dataset): number {
  if (sentDataset !== dataset) {
    sentVersion += 1;
    sentDataset = dataset;
    active.postMessage({ type: "dataset", version: sentVersion, dataset });
  }
  return sentVersion;
}

function disposeWorker() {
  worker?.terminate();
  worker = null;
  sentDataset = null;
}

export function requestProcessing(dataset: Dataset, config: ProcessConfig) {
  lastRequest = { dataset, config };
  const token = gate.begin();
  useProcessingStore.setState({ processing: true, cancelled: false, error: null, startedAt: Date.now(), recordCount: dataset.rows.length });
  const active = ensureWorker();
  if (!active) {
    // No worker support: fall back to the main thread, still off the render path.
    window.setTimeout(() => {
      if (!gate.isCurrent(token)) return;
      try {
        useProcessingStore.setState({ result: processDataset(dataset, config), processing: false, startedAt: null });
      } catch (error) {
        useProcessingStore.setState({ processing: false, startedAt: null, error: error instanceof Error ? error.message : "Processing failed." });
      }
    }, 0);
    return;
  }
  const version = syncWorkerDataset(active, dataset);
  active.postMessage({ type: "process", id: token, version, config });
}

export function requestQualityScan(dataset: Dataset, preparation: PreparationConfig) {
  const token = qualityGate.begin();
  useProcessingStore.setState({ qualityScanning: true });
  const active = ensureWorker();
  if (!active) {
    window.setTimeout(() => {
      if (!qualityGate.isCurrent(token)) return;
      try {
        const scan = analyzeQuality(dataset, preparation, { detection: preparation.missing.detection });
        useProcessingStore.setState({ qualityScan: scan, qualityScanning: false });
      } catch {
        useProcessingStore.setState({ qualityScanning: false });
      }
    }, 0);
    return;
  }
  const version = syncWorkerDataset(active, dataset);
  active.postMessage({ type: "quality", id: token, version, preparation });
}

/** Stops the running job. The previous result stays on screen and is marked out of date. */
export function cancelProcessing() {
  if (!gate.active) return;
  gate.cancel();
  qualityGate.cancel();
  disposeWorker();
  useProcessingStore.setState({ processing: false, cancelled: true, startedAt: null, qualityScanning: false });
}

export function retryProcessing() {
  if (lastRequest) requestProcessing(lastRequest.dataset, lastRequest.config);
}

export function resetProcessing() {
  gate.cancel();
  qualityGate.cancel();
  disposeWorker();
  lastRequest = null;
  useProcessingStore.setState({
    result: null,
    processing: false,
    cancelled: false,
    error: null,
    startedAt: null,
    recordCount: 0,
    qualityScan: null,
    qualityScanning: false,
  });
}
