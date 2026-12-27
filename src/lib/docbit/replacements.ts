import { parseBool, parseDate, parseLooseNumber } from "./format.ts";
import { isMissingCell } from "./missing.ts";
import type { Cell, Column, DataRow, ReplaceRule } from "./types.ts";

/* ---------------------------------------------------------------------------
 * Find & Replace engine.
 *
 * Rules run in list order against source columns before formulas, and against
 * calculated columns after formulas (that split is explicit and shown in the
 * UI). The engine validates every rule, guards against pathological regular
 * expressions, and reports per-rule match counts for previews.
 * ------------------------------------------------------------------------- */

export type RuleValidation = { ok: true } | { ok: false; error: string };

/**
 * Static safety screen patterns. They detect the classic catastrophic
 * backtracking shapes: a quantified group that is itself quantified
 * ((a+)+, (?:\w*)+) and alternation inside a quantified group ((a|aa)*).
 * The screen is intentionally conservative; matching patterns are rejected.
 */
const REGEX_GUARD_PATTERNS: RegExp[] = [
  /\([^()]*[+*]\)\s*[+*{]/,
  /\([^()]*\|[^()]*\)\s*[+*{]/,
  /\([^()]*(?:\{\d+,?\d*\})\)\s*[+*{]/,
];

/** Static safety screen for user-supplied regular expressions. */
export function validateRegex(pattern: string): RuleValidation {
  if (pattern.length > 1000) return { ok: false, error: "Regular expressions are limited to 1000 characters." };
  if (pattern.includes("(?<")) {
    // Lookbehind is unsupported in some engines; keep behaviour identical everywhere.
    return { ok: false, error: "Lookbehind (?<…) is not supported. Restructure the pattern." };
  }
  // Anchors do not affect backtracking; screen the pattern without them.
  const stripped = pattern.replace(/[\^$]/g, "");
  for (const guard of REGEX_GUARD_PATTERNS) {
    if (guard.test(stripped)) {
      return { ok: false, error: "This pattern can backtrack catastrophically (nested quantifiers). Simplify it." };
    }
  }
  try {
    new RegExp(pattern, "u");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message.replace(/^Invalid regular expression:\s*/, "Invalid expression: ") : "Invalid regular expression." };
  }
}

export function ruleMatchMode(rule: ReplaceRule): "contains" | "exact" | "starts" | "ends" | "regex" {
  return rule.matchMode ?? (rule.wholeCell ? "exact" : "contains");
}

export function validateRule(rule: ReplaceRule, columns: readonly Column[]): RuleValidation {
  if (rule.columnId !== "*" && !columns.some((column) => column.id === rule.columnId)) {
    return { ok: false, error: "The rule points at a column that is no longer in the dataset." };
  }
  if ((rule.mapping ?? []).length) {
    const bad = (rule.mapping ?? []).find((entry) => entry.from === "");
    if (bad) return { ok: false, error: "Mapping rows need a value in the “Find” column." };
    return { ok: true };
  }
  if (!rule.find) return { ok: false, error: "" }; // Empty find: rule is dormant, not an error.
  if (ruleMatchMode(rule) === "regex") {
    const check = validateRegex(rule.find);
    if (!check.ok) return check;
  }
  return { ok: true };
}

function buildFinder(rule: ReplaceRule, mode: ReturnType<typeof ruleMatchMode>): ((text: string) => { replaced: string; hit: boolean } | null) | null {
  const baseFlags = rule.caseSensitive ? "" : "i";
  const regexFlags = `g${baseFlags}${mode === "regex" ? "u" : ""}`;
  try {
    if (mode === "regex") {
      const re = new RegExp(rule.find, regexFlags);
      return (text) => {
        re.lastIndex = 0;
        const hit = re.test(text);
        re.lastIndex = 0;
        if (!hit) return null;
        const replaced = text.replace(re, rule.replace);
        re.lastIndex = 0;
        return { replaced, hit: true };
      };
    }
    const source = rule.find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (mode === "exact") {
      const re = new RegExp(`^(?:${source})$`, baseFlags);
      return (text) => (re.test(text) ? { replaced: rule.replace, hit: true } : null);
    }
    if (mode === "starts") {
      const re = new RegExp(`^${source}`, baseFlags);
      return (text) => (re.test(text) ? { replaced: text.replace(re, rule.replace), hit: true } : null);
    }
    if (mode === "ends") {
      const re = new RegExp(`${source}$`, baseFlags);
      return (text) => (re.test(text) ? { replaced: text.replace(re, rule.replace), hit: true } : null);
    }
    const testRe = new RegExp(source, baseFlags);
    const replaceRe = new RegExp(source, `g${baseFlags}`);
    return (text) => {
      if (!testRe.test(text)) return null;
      return { replaced: text.replace(replaceRe, rule.replace), hit: true };
    };
  } catch {
    return null;
  }
}

/**
 * Replacement coercion: when a column is typed, the replacement text becomes a
 * real number/date/boolean only if it parses — otherwise the text is kept and
 * the value is flagged by type validation. Identifiers (text columns) are
 * never silently turned into numbers.
 */
export function coerceReplacement(text: string, column: Column): Cell {
  if (text === "") return null;
  if (column.type === "number") {
    const n = parseLooseNumber(text);
    if (n !== null) return n;
  }
  if (column.type === "date") {
    const date = parseDate(text);
    if (date) return date;
  }
  if (column.type === "boolean") {
    const bool = parseBool(text);
    if (bool !== null) return bool;
  }
  return text;
}

export type ReplacementApplication = { cells: Record<string, Cell>; hits: number; changedColumns: Set<string> };

const EMPTY_CHANGED_COLUMNS = new Set<string>();

type CompiledFinder = (text: string) => { replaced: string; hit: boolean } | null;

type CompiledRule = {
  rule: ReplaceRule;
  targets: readonly Column[];
  finder: CompiledFinder | null;
  mappingFinders: { finder: CompiledFinder }[] | null;
};

function buildCompiledRule(rule: ReplaceRule, columns: readonly Column[]): CompiledRule | null {
  if (rule.enabled === false) return null;
  const mapping = rule.mapping ?? [];
  if (!mapping.length && !rule.find) return null;
  const targets = rule.columnId === "*"
    ? columns.filter((column) => !column.calculated)
    : columns.filter((column) => column.id === rule.columnId);
  if (!targets.length) return null;

  const mode = ruleMatchMode(rule);
  if (mapping.length) {
    const mappingFinders: { finder: CompiledFinder }[] = [];
    for (let i = 0; i < mapping.length; i += 1) {
      const entry = mapping[i]!;
      if (entry.from === "") continue;
      const finder = buildFinder({ ...rule, find: entry.from, replace: entry.to }, mode);
      if (finder) mappingFinders.push({ finder });
    }
    if (!mappingFinders.length) return null;
    return { rule, targets, finder: null, mappingFinders };
  }

  const finder = buildFinder(rule, mode);
  if (!finder) return null;
  return { rule, targets, finder, mappingFinders: null };
}

export function compileReplacementRules(rules: readonly ReplaceRule[], columns: readonly Column[]): CompiledRule[] {
  const compiled: CompiledRule[] = [];
  for (let i = 0; i < rules.length; i += 1) {
    const entry = buildCompiledRule(rules[i]!, columns);
    if (entry) compiled.push(entry);
  }
  return compiled;
}

function applyCompiledRuleToCells(cells: Record<string, Cell>, compiled: CompiledRule): ReplacementApplication {
  let outCells = cells;
  let hits = 0;
  let changedColumns: Set<string> | null = null;
  const { targets, finder, mappingFinders } = compiled;

  for (let c = 0; c < targets.length; c += 1) {
    const column = targets[c]!;
    const current = outCells[column.id];
    if (current === null || current === undefined || current === "") continue;
    const text = typeof current === "string" ? current : String(current);
    let replaced: string | null = null;
    if (mappingFinders) {
      let out = text;
      let hit = false;
      for (let m = 0; m < mappingFinders.length; m += 1) {
        const outcome = mappingFinders[m]!.finder(out);
        if (outcome) {
          out = outcome.replaced;
          hit = true;
        }
      }
      if (hit) replaced = out;
    } else if (finder) {
      const outcome = finder(text);
      if (outcome) replaced = outcome.replaced;
    }
    if (replaced === null || replaced === text) continue;
    hits += 1;
    if (!changedColumns) changedColumns = new Set<string>();
    changedColumns.add(column.id);
    if (outCells === cells) outCells = { ...cells };
    outCells[column.id] = coerceReplacement(replaced, column);
  }
  return { cells: outCells, hits, changedColumns: changedColumns ?? EMPTY_CHANGED_COLUMNS };
}

export function applyCompiledReplacements(
  row: DataRow,
  compiledRules: readonly CompiledRule[],
): { row: DataRow; hits: number } {
  let cells = row.cells;
  let hits = 0;
  for (let i = 0; i < compiledRules.length; i += 1) {
    const outcome = applyCompiledRuleToCells(cells, compiledRules[i]!);
    if (outcome.hits) {
      cells = outcome.cells;
      hits += outcome.hits;
    }
  }
  return { row: cells === row.cells ? row : { ...row, cells }, hits };
}

/** Applies rules in order to one row; used by the pipeline and identical to the preview path. */
export function applyReplacements(
  row: DataRow,
  rules: readonly ReplaceRule[],
  columns: readonly Column[],
): { row: DataRow; hits: number } {
  const compiled = compileReplacementRules(rules, columns);
  if (!compiled.length) return { row, hits: 0 };
  return applyCompiledReplacements(row, compiled);
}

export type RulePreview = {
  ruleId: string;
  ok: boolean;
  error: string | null;
  hits: number;
  /** First example matches (rowId, columnId, before → after), capped. */
  examples: { rowId: string; columnId: string; before: string; after: string }[];
};

/** Per-rule preview computed on the current rows; mirrors the engine exactly. */
export function previewReplacements(rows: readonly DataRow[], columns: readonly Column[], rules: readonly ReplaceRule[], cap = 5): RulePreview[] {
  return rules.map((rule) => {
    const validation = validateRule(rule, columns);
    if (!validation.ok && validation.error) {
      return { ruleId: rule.id, ok: false, error: validation.error, hits: 0, examples: [] };
    }
    const preview: RulePreview = { ruleId: rule.id, ok: true, error: null, hits: 0, examples: [] };
    const compiled = buildCompiledRule(rule, columns);
    if (!compiled) return preview;
    for (let r = 0; r < rows.length; r += 1) {
      const row = rows[r]!;
      const before = row.cells;
      const outcome = applyCompiledRuleToCells(before, compiled);
      if (outcome.hits) {
        preview.hits += outcome.hits;
        for (const columnId of outcome.changedColumns) {
          if (preview.examples.length < cap) {
            preview.examples.push({
              rowId: row.id,
              columnId,
              before: String(before[columnId] ?? ""),
              after: String(outcome.cells[columnId] ?? ""),
            });
          }
        }
      }
    }
    return preview;
  });
}

/** Rules that would rewrite calculated results after formulas run. */
export function isCalculatedRule(rule: ReplaceRule, columns: readonly Column[]): boolean {
  if (rule.columnId === "*") return false;
  return columns.some((column) => column.id === rule.columnId && Boolean(column.calculated));
}

/** Convenience for previews of "replace missing markers" style rules. */
export function ruleTargetsMissingValues(rule: ReplaceRule): boolean {
  const mode = ruleMatchMode(rule);
  return (rule.find.trim() === "" && mode === "exact") || isMissingCell(rule.find);
}
