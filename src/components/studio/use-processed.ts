import { useEffect, useMemo } from "react";

import { collapseView, collectIssues, processDataset, type ProcessConfig } from "@/lib/docbit/process.ts";
import type { Dataset, ProcessResult } from "@/lib/docbit/types.ts";
import { useStudio } from "@/store/studio";
import { isLargeDataset, requestProcessing, resetProcessing, useProcessingStore } from "./processing-store";

function useConfig(): ProcessConfig | null {
  const dataset = useStudio((s) => s.dataset);
  const filters = useStudio((s) => s.filters);
  const sorts = useStudio((s) => s.sorts);
  const replacements = useStudio((s) => s.replacements);
  const groups = useStudio((s) => s.groups);
  const totals = useStudio((s) => s.totals);
  const search = useStudio((s) => s.search);
  const includeStructural = useStudio((s) => s.includeStructural);
  const preparation = useStudio((s) => s.preparation);
  return useMemo(
    () => (dataset ? { filters, sorts, replacements, groups, totals, search, includeStructural, preparation } : null),
    [dataset, filters, sorts, replacements, groups, totals, search, includeStructural, preparation],
  );
}

// Many components call useProcessed() in the same render pass. One shared
// entry keyed by input identity means the engine runs once per change, not
// once per component.
let cache: { dataset: Dataset; config: ProcessConfig; result: ProcessResult } | null = null;
function processOnce(dataset: Dataset, config: ProcessConfig): ProcessResult {
  if (cache && cache.dataset === dataset && sameConfig(cache.config, config)) return cache.result;
  const result = processDataset(dataset, config);
  cache = { dataset, config, result };
  return result;
}
function sameConfig(a: ProcessConfig, b: ProcessConfig): boolean {
  return a.filters === b.filters && a.sorts === b.sorts && a.replacements === b.replacements && a.groups === b.groups
    && a.totals === b.totals && a.search === b.search && a.includeStructural === b.includeStructural && a.preparation === b.preparation;
}

function isLarge(dataset: Dataset | null): boolean {
  return isLargeDataset(dataset);
}

/**
 * Mount once in the workspace. Large datasets are processed in a Web Worker
 * (with cancellation and stale-response protection); small ones are processed
 * synchronously by useProcessed().
 */
export function useProcessingBridge() {
  const dataset = useStudio((s) => s.dataset);
  const config = useConfig();
  const large = isLarge(dataset);
  useEffect(() => {
    if (!dataset || !config || !large) { resetProcessing(); return; }
    requestProcessing(dataset, config);
  }, [dataset, config, large]);
  useEffect(() => () => resetProcessing(), []);
}

export function useProcessingStatus() {
  const dataset = useStudio((s) => s.dataset);
  const state = useProcessingStore();
  const large = isLarge(dataset);
  return { large, processing: large && state.processing, cancelled: large && state.cancelled, error: large ? state.error : null, startedAt: state.startedAt, recordCount: state.recordCount };
}

/** The processed result with every group expanded; the PDF applies its own collapse choice to this. */
export function useProcessedFull(): ProcessResult | null {
  const dataset = useStudio((s) => s.dataset);
  const config = useConfig();
  const asyncResult = useProcessingStore((s) => s.result);
  const large = isLarge(dataset);
  return useMemo(() => {
    if (!dataset || !config) return null;
    return large ? asyncResult : processOnce(dataset, config);
  }, [dataset, config, large, asyncResult]);
}

export function useProcessed() {
  const dataset = useStudio((s) => s.dataset);
  const config = useConfig();
  const collapsed = useStudio((s) => s.collapsedGroupKeys);
  const asyncResult = useProcessingStore((s) => s.result);
  const large = isLarge(dataset);
  const base = useMemo(() => {
    if (!dataset || !config) return null;
    return large ? asyncResult : processOnce(dataset, config);
  }, [dataset, config, large, asyncResult]);
  return useMemo(() => {
    if (!base || collapsed.length === 0) return base;
    return { ...base, view: collapseView(base.view, collapsed) };
  }, [base, collapsed]);
}

export function useIssues() {
  const dataset = useStudio((s) => s.dataset);
  const config = useConfig();
  const processed = useProcessed();
  return useMemo(() => {
    if (!dataset || !processed || !config) return [];
    return collectIssues(dataset, config, processed);
  }, [dataset, processed, config]);
}
