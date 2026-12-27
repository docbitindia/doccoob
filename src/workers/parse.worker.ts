/// Off-main-thread file parsing (CSV/TSV streaming, Excel workbooks, JSON, type inference).
import { parseFile } from "@/lib/docbit/parse.ts";
import type { DateOrder } from "@/lib/docbit/format.ts";

type ParseRequest = {
  id: number;
  file: File;
  selectedSheetName?: string;
  dateOrder: DateOrder;
};

const ctx = self as unknown as {
  postMessage(message: unknown): void;
  onmessage: ((event: MessageEvent<ParseRequest>) => void) | null;
};

ctx.onmessage = async (event) => {
  const { id, file, selectedSheetName, dateOrder } = event.data;
  try {
    const dataset = await parseFile(file, selectedSheetName, dateOrder);
    ctx.postMessage({ type: "result", id, dataset });
  } catch (error) {
    ctx.postMessage({
      type: "error",
      id,
      message: error instanceof Error ? error.message : "Could not read that file.",
    });
  }
};
