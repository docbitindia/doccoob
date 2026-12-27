/// Off-main-thread dataset processing (filter, sort, group, aggregate, calculated columns) and quality scans.
import { processDataset, type ProcessConfig } from "@/lib/docbit/process.ts";
import { analyzeQuality } from "@/lib/docbit/quality.ts";
import type { Dataset, PreparationConfig } from "@/lib/docbit/types.ts";

type InMessage =
  | { type: "dataset"; version: number; dataset: Dataset }
  | { type: "process"; id: number; version: number; config: ProcessConfig }
  | { type: "quality"; id: number; version: number; preparation: PreparationConfig };

const ctx = self as unknown as {
  postMessage(message: unknown): void;
  onmessage: ((event: MessageEvent<InMessage>) => void) | null;
};

let dataset: Dataset | null = null;
let datasetVersion = -1;

ctx.onmessage = (event) => {
  const message = event.data;
  if (message.type === "dataset") {
    dataset = message.dataset;
    datasetVersion = message.version;
    return;
  }
  if (message.type === "quality") {
    try {
      if (!dataset || datasetVersion !== message.version) throw new Error("The worker does not have the current dataset.");
      const scan = analyzeQuality(dataset, message.preparation, { detection: message.preparation.missing.detection });
      ctx.postMessage({ type: "quality-result", id: message.id, scan });
    } catch (error) {
      ctx.postMessage({ type: "quality-error", id: message.id, message: error instanceof Error ? error.message : "Quality scan failed." });
    }
    return;
  }
  try {
    if (!dataset || datasetVersion !== message.version) throw new Error("The worker does not have the current dataset.");
    ctx.postMessage({ type: "result", id: message.id, result: processDataset(dataset, message.config) });
  } catch (error) {
    ctx.postMessage({ type: "error", id: message.id, message: error instanceof Error ? error.message : "Processing failed." });
  }
};
