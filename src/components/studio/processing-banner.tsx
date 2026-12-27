import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

import { cancelProcessing, retryProcessing } from "./processing-store";
import { useProcessingStatus } from "./use-processed";

/**
 * Shown only for large datasets, which are processed in a background worker.
 * The previous result stays visible (and is labelled out of date) until the new
 * one arrives, can be cancelled, and is never overwritten by an outdated response.
 */
export function ProcessingBanner() {
  const status = useProcessingStatus();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!status.processing || status.startedAt === null) { setSeconds(0); return; }
    const update = () => setSeconds(Math.floor((Date.now() - (status.startedAt ?? Date.now())) / 1000));
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [status.processing, status.startedAt]);

  if (!status.large || (!status.processing && !status.cancelled && !status.error)) return null;
  return (
    <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-3 border-b border-border bg-muted/60 px-4 py-2 text-xs text-foreground">
      {status.processing ? (
        <>
          <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
          <span className="min-w-0 flex-1">Updating {status.recordCount.toLocaleString("en-US")} records in the background{seconds >= 2 ? ` · ${seconds}s` : ""}. The table shows the previous result until this finishes.</span>
          <button type="button" onClick={cancelProcessing} className="h-7 rounded-lg border border-border bg-card px-3 font-semibold">Cancel</button>
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1">{status.error ?? "Update cancelled."} The table is showing an out-of-date result.</span>
          <button type="button" onClick={retryProcessing} className="h-7 rounded-lg bg-primary px-3 font-semibold text-primary-foreground">Retry</button>
        </>
      )}
    </div>
  );
}
