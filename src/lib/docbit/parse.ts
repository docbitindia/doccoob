import { MAX_UPLOAD_BYTES, MAX_UPLOAD_LABEL, formatBytes } from "./limits.ts";
import { buildDatasetFromMatrix, validateMatrixRowWidths } from "./table.ts";
import type { Dataset, FileFormat } from "./types.ts";
import type { DateOrder } from "./format.ts";
import { resolveWorksheetName, workbookImportNotes } from "./workbook.ts";

const ALLOWED = new Set<FileFormat>(["csv", "tsv", "xlsx", "xls", "xlsm", "json"]);
const BLOCKED = new Set(["exe", "bat", "cmd", "com", "msi", "sh", "bash", "ps1", "dll", "scr", "js", "mjs", "vbs", "app", "dmg", "pkg", "jar"]);
const STREAM_CSV_THRESHOLD_BYTES = 256 * 1024;
const CSV_CHUNK_BYTES = 512 * 1024;

function extensionOf(name: string): string {
  const match = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return match?.[1] ?? "";
}

function looksExecutable(bytes: Uint8Array): boolean {
  if (bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) return true;
  if (bytes.length >= 4 && bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) return true;
  return false;
}

function formatPapaError(fatal: { code?: string; row?: number }, rowOffset = 0): Error {
  const row = typeof fatal.row === "number" ? ` near row ${fatal.row + rowOffset + 1}` : "";
  const detail = fatal.code === "TooManyFields" || fatal.code === "TooFewFields"
    ? "Some rows contain a different number of fields. Check the separators and quoted values."
    : "The file contains malformed CSV/TSV quoting or separators. Check the source file and try again.";
  return new Error(`${detail}${row}`);
}

export async function parseFile(file: File, selectedSheetName?: string, dateOrder: DateOrder = "dmy"): Promise<Dataset> {
  const ext = extensionOf(file.name);
  if (BLOCKED.has(ext)) throw new Error("This file type is blocked. Only data files can be opened.");
  if (!ALLOWED.has(ext as FileFormat)) throw new Error("Use a CSV, TSV, Excel, or JSON file.");
  if (file.size === 0) throw new Error("This file is empty.");
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      `This file is ${formatBytes(file.size)}. The limit is ${MAX_UPLOAD_LABEL}. Remove unused columns or split it into smaller files.`,
    );
  }

  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (looksExecutable(head)) throw new Error("This file looks like a program, so it was not opened.");

  const format = ext as FileFormat;
  if (format === "json") return parseJson(file, dateOrder);
  if (format === "csv" || format === "tsv") return parseDelimited(file, format, dateOrder);
  if (format === "xlsx" || format === "xls" || format === "xlsm") return parseWorkbook(file, format, selectedSheetName, dateOrder);
  throw new Error("Use a CSV, TSV, Excel, or JSON file.");
}

async function parseDelimited(file: File, format: "csv" | "tsv", dateOrder: DateOrder): Promise<Dataset> {
  const { default: Papa } = await import("papaparse");

  let rows: string[][];
  let detectedDelimiter = format === "tsv" ? "\t" : ",";

  const canStreamFile =
    file.size > STREAM_CSV_THRESHOLD_BYTES &&
    (typeof FileReader !== "undefined" || typeof (globalThis as { FileReaderSync?: unknown }).FileReaderSync !== "undefined");

  if (canStreamFile) {
    const streamed = await new Promise<{ rows: string[][]; delimiter: string }>((resolve, reject) => {
      const collected: string[][] = [];
      let rowOffset = 0;
      let delimiter = format === "tsv" ? "\t" : ",";
      let aborted = false;

      Papa.parse<string[]>(file, {
        header: false,
        skipEmptyLines: false,
        chunkSize: CSV_CHUNK_BYTES,
        ...(format === "tsv" ? { delimiter: "\t" } : {}),
        delimitersToGuess: [",", "\t", ";", "|"],
        chunk(results, parser) {
          if (aborted) return;
          if (results.meta?.delimiter) delimiter = results.meta.delimiter;
          if (results.errors?.length) {
            const fatal = results.errors.find((error) => error.code !== "UndetectableDelimiter");
            if (fatal) {
              aborted = true;
              parser.abort();
              reject(formatPapaError(fatal, rowOffset));
              return;
            }
          }
          for (let i = 0; i < results.data.length; i += 1) {
            collected.push(results.data[i]!);
          }
          rowOffset += results.data.length;
        },
        complete() {
          if (!aborted) resolve({ rows: collected, delimiter });
        },
        error(err) {
          if (!aborted) {
            aborted = true;
            reject(err instanceof Error ? err : new Error("Failed to read delimited file."));
          }
        },
      });
    });
    rows = streamed.rows;
    detectedDelimiter = streamed.delimiter;
  } else {
    const text = await file.text();
    const parsed = Papa.parse<string[]>(text, {
      header: false,
      // Keep internal blank lines so the normalizer can preserve them as report
      // separators instead of silently turning them into ordinary data rows.
      skipEmptyLines: false,
      ...(format === "tsv" ? { delimiter: "\t" } : {}),
      delimitersToGuess: [",", "\t", ";", "|"],
    });
    if (parsed.errors.length) {
      // papaparse emits UndetectableDelimiter when every candidate delimiter
      // scores below its detection threshold; parsing still succeeded with the
      // default delimiter, which is correct for ordinary comma files. It is an
      // informational notice, not malformed data, so it must not reject imports.
      const fatal = parsed.errors.find((error) => error.code !== "UndetectableDelimiter");
      if (fatal) throw formatPapaError(fatal);
    }
    rows = parsed.data;
    detectedDelimiter = parsed.meta.delimiter || detectedDelimiter;
  }

  if (!rows.length) throw new Error("This file has no rows to read.");
  // Papa Parse is intentionally used without header mode; enforce rectangular rows ourselves.
  validateMatrixRowWidths(rows);

  return buildDatasetFromMatrix(rows, {
    fileName: file.name,
    format: detectedDelimiter === "\t" && format === "csv" ? "tsv" : format,
    size: file.size,
    delimiter: detectedDelimiter,
    dateOrder,
  });
}

async function parseJson(file: File, dateOrder: DateOrder): Promise<Dataset> {
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("This JSON file could not be read. It needs to be an array of records or rows.");
  }
  const matrix = jsonToMatrix(data);
  return buildDatasetFromMatrix(matrix, { fileName: file.name, format: "json", size: file.size, dateOrder });
}

function jsonToMatrix(data: unknown): unknown[][] {
  const records = unwrapRecords(data);
  if (!records) throw new Error("JSON should be an array of records, or an object with a rows, data, or records array.");
  if (records.length === 0) throw new Error("This JSON file has no records.");
  if (Array.isArray(records[0])) {
    if (!records.every((record) => Array.isArray(record))) {
      throw new Error("JSON rows must all use the same structure. Do not mix arrays and objects in one list.");
    }
    return records as unknown[][];
  }
  if (typeof records[0] === "object" && records[0] !== null && !Array.isArray(records[0])) {
    if (!records.every((record) => typeof record === "object" && record !== null && !Array.isArray(record))) {
      throw new Error("JSON records must all be objects. Remove mixed arrays, nulls, or primitive values and try again.");
    }
    const keys: string[] = [];
    for (const record of records) {
      if (!record || typeof record !== "object" || Array.isArray(record)) continue;
      for (const key of Object.keys(record)) if (!keys.includes(key)) keys.push(key);
    }
    if (keys.length === 0) throw new Error("These JSON records have no fields.");
    return [
      keys,
      ...records.map((record) => {
        const row = record && typeof record === "object" && !Array.isArray(record) ? (record as Record<string, unknown>) : {};
        return keys.map((key) => row[key] ?? null);
      }),
    ];
  }
  throw new Error("JSON should be an array of records or rows.");
}

function unwrapRecords(data: unknown): unknown[] | null {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    for (const key of ["rows", "data", "records"]) {
      if (Array.isArray(record[key])) return record[key] as unknown[];
    }
  }
  return null;
}

async function parseWorkbook(file: File, format: "xlsx" | "xls" | "xlsm", selectedSheetName: string | undefined, dateOrder: DateOrder): Promise<Dataset> {
  const XLSX = await import("xlsx");
  let workbook: ReturnType<typeof XLSX.read>;
  try {
    workbook = XLSX.read(await file.arrayBuffer(), {
      type: "array",
      cellDates: true,
    });
  } catch {
    throw new Error("This workbook could not be read. If it is password protected, export an unlocked copy first.");
  }
  const sheetName = resolveWorksheetName(workbook.SheetNames, selectedSheetName);
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: true,
  }) as unknown[][];
  const merges = Array.isArray((sheet as Record<string, unknown>)["!merges"]) ? (sheet as Record<string, unknown>)["!merges"] as { s: { r: number; c: number }; e: { r: number; c: number } }[] : [];
  const titleMerge = merges.find((range) => range.s.r < matrix.length && range.e.c - range.s.c >= 1 && range.s.r < (matrix.length - 1));
  const titleCell = titleMerge ? sheet[XLSX.utils.encode_cell(titleMerge.s)] as { v?: unknown } | undefined : undefined;
  const mergedTitle = titleCell?.v !== undefined && titleCell.v !== null ? String(titleCell.v) : undefined;
  const dataset = buildDatasetFromMatrix(matrix, { fileName: file.name, format, size: file.size, sheetName, sheetNames: workbook.SheetNames, dateOrder, ...(mergedTitle ? { documentTitle: mergedTitle } : {}) });
  dataset.meta.notes.push(...workbookImportNotes(workbook.SheetNames, sheetName, sheet as unknown as Record<string, unknown>));
  return dataset;
}


