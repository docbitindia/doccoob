import { parseLooseNumber } from "./format.ts";
import type { Cell } from "./types.ts";

export type FormulaColumn = {
  id: string;
  name: string;
  sourceName: string;
  calculated?: { formula: string };
};

type Tok =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "id"; v: string }
  | { t: "col"; v: string }
  | { t: "op"; v: string }
  | { t: "lp" }
  | { t: "rp" }
  | { t: "comma" };

type Expr =
  | { k: "num"; v: number }
  | { k: "str"; v: string }
  | { k: "bool"; v: boolean }
  | { k: "col"; name: string; colId?: string }
  | { k: "un"; a: Expr }
  | { k: "not"; a: Expr }
  | { k: "bin"; op: string; a: Expr; b: Expr }
  | { k: "call"; name: string; args: Expr[] };

const FNS: Record<string, [number, number]> = {
  IF: [3, 3],
  ABS: [1, 1],
  ROUND: [1, 2],
  MIN: [1, 40],
  MAX: [1, 40],
  SUM: [1, 40],
  AVERAGE: [1, 40],
  COUNT: [1, 40],
  COUNTA: [1, 40],
  LEN: [1, 1],
  LOWER: [1, 1],
  UPPER: [1, 1],
  TRIM: [1, 1],
  AND: [2, 40],
  OR: [2, 40],
  NOT: [1, 1],
  CONCAT: [1, 40],
  ISBLANK: [1, 1],
  YEAR: [1, 1],
  MONTH: [1, 1],
  DAY: [1, 1],
  DAYS_BETWEEN: [2, 2],
};

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r") {
      i += 1;
      continue;
    }
    if (c === "(") {
      out.push({ t: "lp" });
      i += 1;
      continue;
    }
    if (c === ")") {
      out.push({ t: "rp" });
      i += 1;
      continue;
    }
    if (c === ",") {
      out.push({ t: "comma" });
      i += 1;
      continue;
    }
    if (c === "[") {
      const j = src.indexOf("]", i + 1);
      if (j < 0) throw new Error("A column name is missing its closing bracket.");
      const name = src.slice(i + 1, j).trim();
      if (!name) throw new Error("A column name inside brackets is empty.");
      out.push({ t: "col", v: name });
      i = j + 1;
      continue;
    }
    if (c === '"') {
      let s = "";
      i += 1;
      let closed = false;
      while (i < src.length) {
        if (src[i] === '"') {
          if (src[i + 1] === '"') {
            s += '"';
            i += 2;
            continue;
          }
          i += 1;
          closed = true;
          break;
        }
        s += src[i];
        i += 1;
      }
      if (!closed) throw new Error("A text value is missing its closing quote.");
      out.push({ t: "str", v: s });
      continue;
    }
    if (c === ">" || c === "<" || c === "=" || c === "!") {
      const two = src.slice(i, i + 2);
      if (two === ">=" || two === "<=" || two === "!=" || two === "<>") {
        out.push({ t: "op", v: two === "<>" ? "!=" : two });
        i += 2;
        continue;
      }
      if (c === "=" || c === ">" || c === "<") {
        out.push({ t: "op", v: c });
        i += 1;
        continue;
      }
      throw new Error("Unexpected character in the formula.");
    }
    if (c === "+" || c === "-" || c === "*" || c === "/") {
      out.push({ t: "op", v: c });
      i += 1;
      continue;
    }
    if ((c >= "0" && c <= "9") || (c === "." && src[i + 1] >= "0" && src[i + 1] <= "9")) {
      let j = i + 1;
      while (j < src.length && /[0-9.]/.test(src[j])) j += 1;
      const raw = src.slice(i, j);
      const n = Number(raw);
      if (!Number.isFinite(n)) throw new Error(`“${raw}” is not a valid number.`);
      out.push({ t: "num", v: n });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j += 1;
      out.push({ t: "id", v: src.slice(i, j).toUpperCase() });
      i = j;
      continue;
    }
    throw new Error(`Unexpected “${c}” in the formula.`);
  }
  return out;
}

class Parser {
  private i = 0;
  private toks: Tok[];
  constructor(toks: Tok[]) {
    this.toks = toks;
  }

  parse(): Expr {
    const expr = this.parseOr();
    if (this.peek()) throw new Error("The formula has an extra symbol at the end.");
    return expr;
  }

  private peek(): Tok | undefined {
    return this.toks[this.i];
  }

  private eat(): Tok {
    const t = this.toks[this.i];
    if (!t) throw new Error("The formula ended early.");
    this.i += 1;
    return t;
  }

  private isId(name: string): boolean {
    const t = this.peek();
    return t?.t === "id" && t.v === name;
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.isId("OR")) {
      this.eat();
      left = { k: "bin", op: "OR", a: left, b: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseNot();
    while (this.isId("AND")) {
      this.eat();
      left = { k: "bin", op: "AND", a: left, b: this.parseNot() };
    }
    return left;
  }

  private parseNot(): Expr {
    if (this.isId("NOT")) {
      this.eat();
      return { k: "not", a: this.parseNot() };
    }
    return this.parseCmp();
  }

  private parseCmp(): Expr {
    const left = this.parseAdd();
    const t = this.peek();
    if (t?.t === "op" && (t.v === "=" || t.v === "!=" || t.v === ">" || t.v === "<" || t.v === ">=" || t.v === "<=")) {
      this.eat();
      return { k: "bin", op: t.v, a: left, b: this.parseAdd() };
    }
    return left;
  }

  private parseAdd(): Expr {
    let left = this.parseMul();
    while (this.peek()?.t === "op" && (this.peek()?.t === "op" && ((this.peek() as { v: string }).v === "+" || (this.peek() as { v: string }).v === "-"))) {
      const op = (this.eat() as { v: string }).v;
      left = { k: "bin", op, a: left, b: this.parseMul() };
    }
    return left;
  }

  private parseMul(): Expr {
    let left = this.parseUnary();
    while (this.peek()?.t === "op" && ((this.peek() as { v: string }).v === "*" || (this.peek() as { v: string }).v === "/")) {
      const op = (this.eat() as { v: string }).v;
      left = { k: "bin", op, a: left, b: this.parseUnary() };
    }
    return left;
  }

  private parseUnary(): Expr {
    if (this.peek()?.t === "op" && (this.peek() as { v: string }).v === "-") {
      this.eat();
      return { k: "un", a: this.parseUnary() };
    }
    if (this.peek()?.t === "op" && (this.peek() as { v: string }).v === "+") {
      this.eat();
      return this.parseUnary();
    }
    return this.parsePrimary();
  }

  private parsePrimary(): Expr {
    const t = this.eat();
    if (t.t === "num") return { k: "num", v: t.v };
    if (t.t === "str") return { k: "str", v: t.v };
    if (t.t === "col") return { k: "col", name: t.v };
    if (t.t === "lp") {
      const expr = this.parseOr();
      const close = this.eat();
      if (close.t !== "rp") throw new Error("A parenthesis is missing.");
      return expr;
    }
    if (t.t === "id") {
      if (t.v === "TRUE") return { k: "bool", v: true };
      if (t.v === "FALSE") return { k: "bool", v: false };
      if (this.peek()?.t === "lp") {
        this.eat();
        const args: Expr[] = [];
        if (this.peek()?.t !== "rp") {
          args.push(this.parseOr());
          while (this.peek()?.t === "comma") {
            this.eat();
            args.push(this.parseOr());
          }
        }
        const close = this.eat();
        if (close.t !== "rp") throw new Error(`${t.v} is missing a closing parenthesis.`);
        return { k: "call", name: t.v, args };
      }
      throw new Error(`Use [${prettyId(t.v)}] to refer to a column, or add parentheses if ${t.v} is a function.`);
    }
    throw new Error("The formula could not be read.");
  }
}

function prettyId(id: string): string {
  return id.charAt(0) + id.slice(1).toLowerCase();
}

function walk(expr: Expr, visit: (e: Expr) => void) {
  visit(expr);
  if (expr.k === "un" || expr.k === "not") walk(expr.a, visit);
  else if (expr.k === "bin") {
    walk(expr.a, visit);
    walk(expr.b, visit);
  } else if (expr.k === "call") expr.args.forEach((a) => walk(a, visit));
}

export function compileFormula(formula: string): Expr {
  const src = formula.trim();
  if (!src) throw new Error("Enter a formula.");
  return new Parser(tokenize(src)).parse();
}

function checkCalls(expr: Expr) {
  walk(expr, (node) => {
    if (node.k !== "call") return;
    const range = FNS[node.name];
    if (!range) throw new Error(`${node.name} is not a supported function.`);
    if (node.args.length < range[0] || node.args.length > range[1]) {
      const expect = range[0] === range[1] ? String(range[0]) : `${range[0]} to ${range[1]}`;
      throw new Error(`${node.name} needs ${expect} arguments.`);
    }
  });
}

export function resolveFormulaColumn(name: string, columns: FormulaColumn[]): FormulaColumn | undefined {
  const key = name.trim().toLowerCase();
  return (
    columns.find((c) => c.name.toLowerCase() === key) ??
    columns.find((c) => c.sourceName.toLowerCase() === key) ??
    columns.find((c) => c.id.toLowerCase() === key)
  );
}

export type CompiledFormula = { expr: Expr };

function resolveExprColumns(expr: Expr, columns: FormulaColumn[]): void {
  if (expr.k === "col") {
    expr.colId = resolveFormulaColumn(expr.name, columns)?.id;
    return;
  }
  if (expr.k === "un" || expr.k === "not") {
    resolveExprColumns(expr.a, columns);
    return;
  }
  if (expr.k === "bin") {
    resolveExprColumns(expr.a, columns);
    resolveExprColumns(expr.b, columns);
    return;
  }
  if (expr.k === "call") {
    for (let i = 0; i < expr.args.length; i += 1) resolveExprColumns(expr.args[i]!, columns);
  }
}

export function prepareFormula(formula: string, columns: FormulaColumn[], selfId?: string): { compiled?: CompiledFormula; error?: string } {
  try {
    const expr = compileFormula(formula);
    checkCalls(expr);
    const selfIdx = selfId ? columns.findIndex((c) => c.id === selfId) : -1;
    walk(expr, (node) => {
      if (node.k !== "col") return;
      const col = resolveFormulaColumn(node.name, columns);
      if (!col) throw new Error(`No column named “${node.name}”.`);
      if (selfId && col.id === selfId) throw new Error("A formula cannot use its own column.");
      if (col.calculated && selfIdx >= 0) {
        const refIdx = columns.findIndex((c) => c.id === col.id);
        if (refIdx > selfIdx) {
          throw new Error(`“${col.name}” is calculated later. Move this column below it, or reorder the columns.`);
        }
      }
    });
    resolveExprColumns(expr, columns);
    return { compiled: { expr } };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "This formula could not be read." };
  }
}

export function lintFormula(formula: string, columns: FormulaColumn[], selfId?: string): string | null {
  try {
    const expr = compileFormula(formula);
    checkCalls(expr);
    const selfIdx = selfId ? columns.findIndex((c) => c.id === selfId) : -1;
    walk(expr, (node) => {
      if (node.k !== "col") return;
      const col = resolveFormulaColumn(node.name, columns);
      if (!col) throw new Error(`No column named “${node.name}”.`);
      if (selfId && col.id === selfId) throw new Error("A formula cannot use its own column.");
      if (col.calculated && selfIdx >= 0) {
        const refIdx = columns.findIndex((c) => c.id === col.id);
        if (refIdx > selfIdx) {
          throw new Error(`“${col.name}” is calculated later. Move this column below it, or reorder the columns.`);
        }
      }
    });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "This formula could not be read.";
  }
}

function asNumber(value: Cell): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" && value.trim()) return parseLooseNumber(value);
  return null;
}

function asText(value: Cell): string {
  if (value === null) return "";
  return String(value);
}

function truthy(value: Cell): boolean {
  if (value === null || value === "" || value === false) return false;
  if (value === true) return true;
  if (typeof value === "number") return value !== 0;
  const b = String(value).trim().toLowerCase();
  if (b === "false" || b === "no") return false;
  return b !== "";
}

function cmpValues(a: Cell, b: Cell): number {
  const aEmpty = a === null || a === "";
  const bEmpty = b === null || b === "";
  if (aEmpty && bEmpty) return 0;
  const na = asNumber(a);
  const nb = asNumber(b);
  const aNum = typeof a === "number" || (typeof a === "string" && na !== null);
  const bNum = typeof b === "number" || (typeof b === "string" && nb !== null);
  if (aNum && bNum && na !== null && nb !== null && typeof a !== "boolean" && typeof b !== "boolean") {
    return na - nb;
  }
  return asText(a).localeCompare(asText(b), undefined, { numeric: true, sensitivity: "accent" });
}

function evalExpr(expr: Expr, getCell: (name: string) => Cell, cells?: Record<string, Cell>): Cell {
  switch (expr.k) {
    case "num":
      return expr.v;
    case "str":
      return expr.v;
    case "bool":
      return expr.v;
    case "col":
      if (cells && expr.colId) return cells[expr.colId] ?? null;
      return getCell(expr.name);
    case "un": {
      const n = asNumber(evalExpr(expr.a, getCell, cells));
      return n === null ? null : -n;
    }
    case "not":
      return !truthy(evalExpr(expr.a, getCell, cells));
    case "bin":
      return evalBin(expr.op, expr.a, expr.b, getCell, cells);
    case "call":
      return evalCall(expr.name, expr.args, getCell, cells);
  }
}

function evalBin(op: string, left: Expr, right: Expr, getCell: (name: string) => Cell, cells?: Record<string, Cell>): Cell {
  if (op === "AND") return truthy(evalExpr(left, getCell, cells)) && truthy(evalExpr(right, getCell, cells));
  if (op === "OR") return truthy(evalExpr(left, getCell, cells)) || truthy(evalExpr(right, getCell, cells));
  const a = evalExpr(left, getCell, cells);
  const b = evalExpr(right, getCell, cells);
  if (op === "=") return cmpValues(a, b) === 0;
  if (op === "!=") return cmpValues(a, b) !== 0;
  if (op === ">") return cmpValues(a, b) > 0;
  if (op === "<") return cmpValues(a, b) < 0;
  if (op === ">=") return cmpValues(a, b) >= 0;
  if (op === "<=") return cmpValues(a, b) <= 0;
  if (op === "+") {
    if (typeof a === "string" || typeof b === "string") return asText(a) + asText(b);
    const na = asNumber(a);
    const nb = asNumber(b);
    if (na === null || nb === null) return null;
    return na + nb;
  }
  const na = asNumber(a);
  const nb = asNumber(b);
  if (na === null || nb === null) return null;
  if (op === "-") return na - nb;
  if (op === "*") return na * nb;
  if (op === "/") return nb === 0 ? null : na / nb;
  return null;
}

function nums(values: Cell[]): number[] {
  const out: number[] = [];
  for (const value of values) {
    const n = asNumber(value);
    if (n !== null && typeof value !== "boolean") out.push(n);
  }
  return out;
}

function roundTo(n: number, digits: number): number {
  const d = Math.max(0, Math.min(10, digits));
  const p = 10 ** d;
  return Math.round((n + Number.EPSILON) * p) / p;
}

function evalCall(name: string, args: Expr[], getCell: (name: string) => Cell, cells?: Record<string, Cell>): Cell {
  if (name === "IF") return truthy(evalExpr(args[0], getCell, cells)) ? evalExpr(args[1], getCell, cells) : evalExpr(args[2], getCell, cells);
  if (name === "AND") return args.every((arg) => truthy(evalExpr(arg, getCell, cells)));
  if (name === "OR") return args.some((arg) => truthy(evalExpr(arg, getCell, cells)));
  if (name === "NOT") return !truthy(evalExpr(args[0], getCell, cells));
  const values = args.map((arg) => evalExpr(arg, getCell, cells));
  if (name === "ABS") {
    const n = asNumber(values[0]);
    return n === null ? null : Math.abs(n);
  }
  if (name === "ROUND") {
    const n = asNumber(values[0]);
    if (n === null) return null;
    const digits = values[1] === undefined ? 0 : (asNumber(values[1]) ?? 0);
    return roundTo(n, digits);
  }
  if (name === "LEN") return asText(values[0]).length;
  if (name === "LOWER") return asText(values[0]).toLowerCase();
  if (name === "UPPER") return asText(values[0]).toUpperCase();
  if (name === "TRIM") return asText(values[0]).trim().replace(/\s+/g, " ");
  if (name === "CONCAT") return values.map(asText).join("");
  if (name === "ISBLANK") return values[0] === null || values[0] === "";
  if (name === "YEAR" || name === "MONTH" || name === "DAY") {
    const date = new Date(asText(values[0]));
    if (!asText(values[0]) || Number.isNaN(date.getTime())) return null;
    if (name === "YEAR") return date.getUTCFullYear();
    if (name === "MONTH") return date.getUTCMonth() + 1;
    return date.getUTCDate();
  }
  if (name === "DAYS_BETWEEN") {
    const start = new Date(asText(values[0]));
    const end = new Date(asText(values[1]));
    if (!asText(values[0]) || !asText(values[1]) || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    return Math.round((Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) - Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate())) / 86_400_000);
  }
  const list = nums(values);
  if (name === "SUM") return list.reduce((a, b) => a + b, 0);
  if (name === "COUNT") return list.length;
  if (name === "COUNTA") return values.filter((v) => v !== null && v !== "").length;
  if (name === "AVERAGE") return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
  if (name === "MIN") return list.length ? list.reduce((a, b) => Math.min(a, b)) : null;
  if (name === "MAX") return list.length ? list.reduce((a, b) => Math.max(a, b)) : null;
  return null;
}

const NOOP_GET_CELL = (): Cell => null;

export function evalPreparedFormula(compiled: CompiledFormula, cells: Record<string, Cell>): Cell {
  return evalExpr(compiled.expr, NOOP_GET_CELL, cells);
}

export function evalFormula(formula: string, getCell: (name: string) => Cell): Cell {
  const expr = compileFormula(formula);
  checkCalls(expr);
  return evalExpr(expr, getCell);
}
