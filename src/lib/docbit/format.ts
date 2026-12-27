import type { Cell, Column, ColumnFormat, ColumnType } from "./types.ts";

export function defaultFormat(): ColumnFormat {
  return {
    decimals: 2,
    thousands: true,
    decimal: "dot",
    currency: "",
    percent: "none",
    negative: "minus",
    datePattern: "dmy",
    dateCustom: "DD/MM/YYYY",
    textCase: "none",
    textTrim: false,
    boolStyle: "text",
    boolTrue: "Yes",
    boolFalse: "No",
    urlStyle: "full",
  };
}

export function parseLooseNumber(input: string): number | null {
  let s = input.trim();
  if (!s) return null;
  let neg = false;
  if (s.startsWith("(") && s.endsWith(")")) {
    neg = true;
    s = s.slice(1, -1).trim();
  }
  if (s.endsWith("%")) s = s.slice(0, -1).trim();
  s = s.replace(/[₹$€£\s]/g, "");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (/^\d{1,3}(,\d{3})+$/.test(s)) {
    s = s.replace(/,/g, "");
  } else if (/^[+-]?\d+,\d+$/.test(s)) {
    s = s.replace(",", ".");
  } else {
    s = s.replace(/,/g, "");
  }
  if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -Math.abs(n) : n;
}

export function parseBool(value: Cell | string): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return null;
  const s = String(value).trim().toLowerCase();
  if (s === "true" || s === "yes" || s === "y") return true;
  if (s === "false" || s === "no" || s === "n") return false;
  return null;
}

export type DateOrder = "dmy" | "mdy";

/** Strict, locale-independent date parsing. Never delegates arbitrary text to Date.parse(). */
export function parseDate(input: string, order: DateOrder = "dmy"): string | null {
  const s = input.trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (iso) {
    const y = Number(iso[1]), m = Number(iso[2]), d = Number(iso[3]);
    const hh = iso[4] === undefined ? null : Number(iso[4]);
    const mm = iso[5] === undefined ? null : Number(iso[5]);
    const ss = iso[6] === undefined ? 0 : Number(iso[6]);
    if (!validDate(y, m, d) || (hh !== null && (hh > 23 || mm! > 59 || ss > 59))) return null;
    return hh === null ? `${iso[1]}-${iso[2]}-${iso[3]}` : `${iso[1]}-${iso[2]}-${iso[3]}T${iso[4]}:${iso[5]}${iso[6] === undefined ? "" : `:${iso[6]}`}`;
  }
  const numeric = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (numeric) {
    const first = Number(numeric[1]), second = Number(numeric[2]), y = Number(numeric[3]);
    let day = order === "dmy" ? first : second;
    let month = order === "dmy" ? second : first;
    if (first > 12 && second <= 12) { day = first; month = second; }
    else if (second > 12 && first <= 12) { day = second; month = first; }
    if (!validDate(y, month, day) || (numeric[4] !== undefined && (Number(numeric[4]) > 23 || Number(numeric[5]) > 59 || Number(numeric[6] ?? 0) > 59))) return null;
    return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}${numeric[4] === undefined ? "" : `T${numeric[4]}:${numeric[5]}${numeric[6] === undefined ? "" : `:${numeric[6]}`}`}`;
  }
  const named = s.match(/^(?:(\d{1,2})\s+([A-Za-z]{3,9})|([A-Za-z]{3,9})\s+(\d{1,2})),?\s+(\d{4})$/);
  if (named) {
    const day = Number(named[1] || named[4]);
    const monthName = (named[2] || named[3] || "").trim().toLowerCase();
    const month = MONTH_NAMES[monthName];
    const year = Number(named[5]);
    if (!month || !validDate(year, month, day)) return null;
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  return null;
}

const MONTH_NAMES: Record<string, number> = Object.fromEntries(
  ["january february march april may june july august september october november december".split(" ").map((name, i) => [name, i + 1]),
   "jan feb mar apr may jun jul aug sep oct nov dec".split(" ").map((name, i) => [name, i + 1])].flat(),
);

function validDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2200) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function dateToCell(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  if (d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0) {
    return `${y}-${m}-${day}`;
  }
  return `${y}-${m}-${day}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

export function isUrl(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value) || /^www\.\S+\.\S+$/i.test(value);
}

export function classifyCell(cell: Cell, dateOrder: DateOrder = "dmy"): ColumnType | null {
  if (cell === null || cell === "") return null;
  if (typeof cell === "boolean") return "boolean";
  if (typeof cell === "number") return "number";
  const s = cell.trim();
  if (!s) return null;
  if (parseBool(s) !== null && /^(true|false|yes|no|y|n)$/i.test(s)) return "boolean";
  if (isUrl(s)) return "url";
  if (parseDate(s, dateOrder)) return "date";
  if (parseLooseNumber(s) !== null) return "number";
  return "text";
}

export function inferColumnType(values: Cell[], dateOrder: DateOrder = "dmy"): ColumnType {
  const counts = new Map<ColumnType, number>();
  let total = 0;
  for (const value of values) {
    const kind = classifyCell(value, dateOrder);
    if (!kind) continue;
    total += 1;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  if (total === 0) return "empty";
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const [top, n] = ranked[0];
  if (ranked.length === 1) return top;
  if (n / total >= 0.9) return top;
  return "mixed";
}

/**
 * True when a column's values look like identifiers with meaningful leading
 * zeros (e.g. 00125, 00126, 00127). Such columns must stay Text at import so
 * the zeros are never destroyed by numeric coercion.
 */
export function looksLikeIdentifier(values: Cell[]): boolean {
  let filled = 0;
  let matches = 0;
  for (const value of values) {
    if (value === null || value === undefined || value === "") continue;
    if (typeof value !== "string") return false;
    const trimmed = value.trim();
    if (!trimmed) continue;
    filled += 1;
    if (/^0\d+$/.test(trimmed)) matches += 1;
  }
  return filled >= 2 && matches === filled;
}

export function numberHints(values: Cell[]): { currency: string; percent: boolean; decimals: number } {  const symbols = new Map<string, number>();
  let percent = 0;
  let numeric = 0;
  let fractional = 0;
  for (const value of values) {
    if (typeof value === "number") {
      if (!Number.isFinite(value)) continue;
      numeric += 1;
      if (!Number.isInteger(value)) fractional += 1;
      continue;
    }
    if (typeof value !== "string") continue;
    const sym = value.match(/[₹$€£]/);
    const n = parseLooseNumber(value);
    if (n === null) continue;
    numeric += 1;
    if (!Number.isInteger(n)) fractional += 1;
    if (sym) symbols.set(sym[0], (symbols.get(sym[0]) ?? 0) + 1);
    if (value.includes("%")) percent += 1;
  }
  let currency = "";
  let best = 0;
  for (const [symbol, count] of symbols) {
    if (count > best) {
      best = count;
      currency = symbol;
    }
  }
  if (best < Math.max(2, numeric * 0.5)) currency = "";
  return {
    currency,
    percent: numeric > 0 && percent / numeric >= 0.5,
    decimals: fractional > 0 ? 2 : 0,
  };
}

export function formatCell(value: Cell, column: Column): string {
  if (value === null || value === "") return column.emptyDisplay;
  if (column.type === "number" || (column.type === "mixed" && typeof value === "number")) {
    const n = typeof value === "number" ? value : parseLooseNumber(String(value));
    if (n === null) return formatText(String(value), column.format);
    return formatNumber(n, column.format);
  }
  if (column.type === "boolean" || typeof value === "boolean") {
    const b = typeof value === "boolean" ? value : parseBool(value);
    if (b === null) return formatText(String(value), column.format);
    return formatBool(b, column.format);
  }
  if (column.type === "date") return formatDate(String(value), column.format);
  if (column.type === "url") return formatUrl(String(value), column.format.urlStyle);
  return formatText(String(value), column.format);
}

export function formatNumber(n: number, fmt: ColumnFormat): string {
  if (!Number.isFinite(n)) return "";
  let v = n === 0 ? 0 : n;
  if (fmt.percent === "ratio") v *= 100;
  const neg = v < 0;
  const abs = Math.abs(v);
  const digits = Math.max(0, Math.min(8, fmt.decimals));
  const fixed = abs.toFixed(digits);
  const [intRaw, frac] = fixed.split(".");
  const thou = fmt.decimal === "comma" ? "." : ",";
  const int = fmt.thousands ? intRaw.replace(/\B(?=(\d{3})+(?!\d))/g, thou) : intRaw;
  const dec = fmt.decimal === "comma" ? "," : ".";
  let body = frac !== undefined && digits > 0 ? `${int}${dec}${frac}` : int;
  if (fmt.percent !== "none") body += "%";
  if (fmt.currency) body = `${fmt.currency}${body}`;
  if (neg) body = fmt.negative === "parens" ? `(${body})` : `-${body}`;
  return body;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatDate(value: string, fmt: ColumnFormat): string {
  const normalized = parseDate(value);
  const m = normalized?.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) return value;
  const [, y, mo, d, hh = "", mm = "", ss = "00"] = m;
  const monthName = MONTHS[Number(mo) - 1] ?? mo;
  switch (fmt.datePattern) {
    case "iso":
      return `${y}-${mo}-${d}`;
    case "mdy":
      return `${mo}/${d}/${y}`;
    case "long":
      return `${Number(d)} ${monthName} ${y}`;
    case "datetime":
      return `${d}/${mo}/${y}${hh ? ` ${hh}:${mm}:${ss}` : ""}`;
    case "custom":
      return (fmt.dateCustom || "DD/MM/YYYY")
        .replaceAll("YYYY", y)
        .replaceAll("MMM", monthName)
        .replaceAll("MM", mo)
        .replaceAll("DD", d)
        .replaceAll("HH", hh || "00")
        .replaceAll("mm", mm || "00")
        .replaceAll("ss", ss);
    default:
      return `${d}/${mo}/${y}`;
  }
}

function formatText(value: string, fmt: ColumnFormat): string {
  let s = fmt.textTrim ? value.replace(/\s+/g, " ").trim() : value;
  if (fmt.textCase === "upper") s = s.toUpperCase();
  else if (fmt.textCase === "lower") s = s.toLowerCase();
  else if (fmt.textCase === "title") s = s.toLowerCase().replace(/(^|\s)\S/g, (ch) => ch.toUpperCase());
  return s;
}

function formatBool(value: boolean, fmt: ColumnFormat): string {
  if (fmt.boolStyle === "check") return value ? "☑" : "☐";
  return value ? fmt.boolTrue || "Yes" : fmt.boolFalse || "No";
}

function formatUrl(value: string, style: ColumnFormat["urlStyle"]): string {
  if (style === "full") return value;
  try {
    const u = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    const host = u.hostname.replace(/^www\./, "");
    if (style === "domain") return host;
    return `${host}${u.pathname.replace(/\/$/, "")}`;
  } catch {
    return value;
  }
}

export function coerceToType(cell: Cell, type: ColumnType, dateOrder: DateOrder = "dmy"): Cell {
  if (cell === null || cell === "") return null;
  if (type === "number") {
    if (typeof cell === "number") return Number.isFinite(cell) ? cell : null;
    const n = parseLooseNumber(String(cell));
    return n === null ? String(cell) : n;
  }
  if (type === "date") {
    if (typeof cell === "number") return String(cell);
    const iso = parseDate(String(cell), dateOrder);
    return iso ?? String(cell);
  }
  if (type === "boolean") {
    const b = parseBool(cell);
    return b === null ? (typeof cell === "string" ? cell : String(cell)) : b;
  }
  if (typeof cell === "string") return cell;
  return String(cell);
}

/** Returns a human-readable validation issue when a cell conflicts with its selected column type.
 * Spreadsheet error tokens are surfaced for every type instead of being silently treated as ordinary text.
 */
export function cellTypeError(cell: Cell, type: ColumnType, dateOrder: DateOrder = "dmy"): string | null {
  if (cell === null || cell === "") return null;
  const raw = String(cell).trim();
  if (!raw) return null;
  if (/^#(?:NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|GETTING_DATA|SPILL!|CALC!|FIELD!|BLOCKED!|UNKNOWN!)/i.test(raw)) {
    return `Spreadsheet error value: ${raw}`;
  }
  switch (type) {
    case "number":
      return parseLooseNumber(raw) === null ? "This value is not a valid number." : null;
    case "date":
      return parseDate(raw, dateOrder) === null ? "This value is not a valid date." : null;
    case "boolean":
      return parseBool(raw) === null ? "Use Yes/No or True/False for this column." : null;
    case "url":
      return isUrl(raw) ? null : "This value is not a valid web address.";
    case "empty":
      return "This column is typed as Empty but contains a value.";
    case "text":
    case "mixed":
      return null;
  }
}

export function typeLabel(type: ColumnType): string {
  switch (type) {
    case "number":
      return "Number";
    case "date":
      return "Date";
    case "boolean":
      return "Yes/No";
    case "url":
      return "Link";
    case "empty":
      return "Empty";
    case "mixed":
      return "Mixed";
    default:
      return "Text";
  }
}
