import { MAX_GROUP_LEVELS } from "./types.ts";

/**
 * Pure helpers for the ordered list of grouping levels. A level is a column id,
 * or "" for a level that has been added but not yet assigned. Levels are always
 * unique; at most MAX_GROUP_LEVELS are allowed.
 */
export function normalizeLevels(ids: readonly string[] | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of (ids ?? []).slice(0, MAX_GROUP_LEVELS)) {
    if (id && seen.has(id)) { out.push(""); continue; }
    if (id) seen.add(id);
    out.push(id ?? "");
  }
  // A cleared level hides everything beneath it, so empty levels are dropped
  // from the middle and only one trailing pending slot is kept.
  const compact = out.filter((id, index) => id || index === out.length - 1);
  return compact.length ? compact : [""];
}

export function setLevel(ids: readonly string[], index: number, columnId: string): string[] {
  const next = [...ids];
  while (next.length <= index && next.length < MAX_GROUP_LEVELS) next.push("");
  if (index >= MAX_GROUP_LEVELS) return normalizeLevels(next);
  if (columnId && next.some((id, i) => i !== index && id === columnId)) return normalizeLevels(next);
  next[index] = columnId;
  if (!columnId) return normalizeLevels(next.slice(0, index).concat(next.slice(index + 1).filter(Boolean)));
  return normalizeLevels(next);
}

export function addLevel(ids: readonly string[]): string[] {
  const active = normalizeLevels(ids).filter(Boolean);
  if (active.length >= MAX_GROUP_LEVELS) return active;
  return [...active, ""];
}

export function removeLevel(ids: readonly string[], index: number): string[] {
  return normalizeLevels(ids.filter((_, i) => i !== index));
}

export function moveLevel(ids: readonly string[], index: number, direction: -1 | 1): string[] {
  const target = index + direction;
  if (target < 0 || target >= ids.length || !ids[index] || !ids[target]) return normalizeLevels(ids);
  const next = [...ids];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return normalizeLevels(next);
}

export function activeLevelCount(ids: readonly string[] | undefined): number {
  return (ids ?? []).filter(Boolean).length;
}
