import type { DateOrder } from "./format.ts";
import type { Dataset } from "./types.ts";

type WorkerResponse =
  | { type: "result"; id: number; dataset: Dataset }
  | { type: "error"; id: number; message: string };

let worker: Worker | null = null;
let requestId = 0;
const pending = new Map<number, { resolve: (d: Dataset) => void; reject: (err: Error) => void }>();

function getParseWorker(): Worker | null {
  if (typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("../../workers/parse.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.type === "result") entry.resolve(msg.dataset);
      else entry.reject(new Error(msg.message));
    };
    worker.onerror = () => {
      const current = worker;
      worker = null;
      current?.terminate();
      for (const [, entry] of pending) {
        entry.reject(new Error("File parser worker failed."));
      }
      pending.clear();
    };
    return worker;
  } catch {
    worker = null;
    return null;
  }
}

/** Parses an uploaded file inside a Web Worker when available, with main-thread fallback. */
export async function parseFileInWorker(
  file: File,
  selectedSheetName?: string,
  dateOrder: DateOrder = "dmy",
): Promise<Dataset> {
  const activeWorker = getParseWorker();
  if (!activeWorker) {
    const { parseFile } = await import("./parse.ts");
    return parseFile(file, selectedSheetName, dateOrder);
  }
  const id = ++requestId;
  try {
    return await new Promise<Dataset>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      activeWorker.postMessage({ id, file, selectedSheetName, dateOrder });
    });
  } catch (error) {
    // Only fall back on worker transport failures, not real file-validation errors.
    if (error instanceof Error && error.message === "File parser worker failed.") {
      const { parseFile } = await import("./parse.ts");
      return parseFile(file, selectedSheetName, dateOrder);
    }
    throw error;
  }
}
