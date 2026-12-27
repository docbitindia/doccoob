import { useEffect, useRef, type RefObject } from "react";
import { Check, Download, FileSpreadsheet } from "lucide-react";

/**
 * Full-width Four-Stage Pipeline Animation Section
 * Replaces the first section in HomeBusinessSections.
 *
 * Synced 13s CSS loop (--p4-duration: 13s) using compositor-only properties
 * (transform, opacity, stroke-dashoffset), IntersectionObserver + visibilitychange
 * pausing via [data-paused], and static completed state on prefers-reduced-motion.
 */

export const PIPELINE_STAGE_COPY = {
  regionLabel: "DocBit four-stage pipeline: Ingest, Parse, Analyze, and Compose PDF",
  srSummary:
    "Stage 01 Ingest: Loads sales.xlsx, orders.csv, and api.json totaling 1,248 rows. Stage 02 Parse: Extracts spreadsheet schema with Region text, Orders number, Revenue number, and Closed date columns across 1,248 rows. Stage 03 Analyze: Validates schema, merges 14 duplicates, normalizes dates, draws a trend chart, and calculates SUM ₹84,320, AVG ₹67.60, and COUNT 1,248. Stage 04 Compose: Assembles the Q1 Revenue Report DocBit PDF with structured table, chart summary, and PDF ready download badge.",
  rail: [
    { step: "01", label: "Ingest" },
    { step: "02", label: "Parse" },
    { step: "03", label: "Analyze" },
    { step: "04", label: "Compose" },
  ],
  ingest: {
    step: "01",
    title: "Ingest",
    meta: "3 files · 1,248 rows",
    files: [
      { kind: "excel", mark: "X", name: "sales.xlsx", meta: "18 cols · 540 rows", preview: "grid" as const },
      { kind: "csv", mark: "CSV", name: "orders.csv", meta: "6 cols · 396 rows", preview: "id,region,rev" as const },
      { kind: "json", mark: "{ }", name: "api.json", meta: "JSON · 312 records", preview: '{"region":"West"}' as const },
    ],
  },
  parse: {
    step: "02",
    title: "Parse",
    meta: "4 cols · 1,248 rows",
    columns: [
      { name: "Region", type: "text" },
      { name: "Orders", type: "number" },
      { name: "Revenue", type: "number" },
      { name: "Closed", type: "date" },
    ],
    rows: [
      { idx: "1", cells: ["North", "418", "₹24,800", "Jan 14"] },
      { idx: "2", cells: ["West", "492", "₹31,420", "Feb 08"] },
      { idx: "3", cells: ["Central", "338", "₹28,100", "Mar 22"] },
    ],
  },
  analyze: {
    step: "03",
    title: "Analyze",
    status: "Processing",
    checks: ["Schema valid", "14 dupes merged", "Dates normalized"],
    aggregates: [
      { label: "SUM", value: "₹84,320" },
      { label: "AVG", value: "₹67.60" },
      { label: "COUNT", value: "1,248" },
    ],
  },
  compose: {
    step: "04",
    title: "Compose",
    mark: "PDF",
    brand: "DocBit",
    reportTitle: "Q1 Revenue Report",
    reportSub: "FY 2026 · 1,248 records · Verified",
    headers: ["Region", "Orders", "Share", "Revenue"],
    rows: [
      ["North", "418", "29.4%", "₹24,800"],
      ["West", "492", "37.3%", "₹31,420"],
      ["Central", "338", "33.3%", "₹28,100"],
    ],
    summaryLeft: "Total ₹84,320",
    summaryRight: "Avg ₹67.60",
    readyLabel: "PDF ready",
  },
} as const;

export function FourStagePipelineSection() {
  const rootRef = useRef<HTMLDivElement>(null);
  usePipelinePause(rootRef);

  return (
    <section
      aria-label={PIPELINE_STAGE_COPY.regionLabel}
      className="w-full p-0"
    >
      <div
        ref={rootRef}
        className="p4-shell"
        role="img"
        aria-label={PIPELINE_STAGE_COPY.regionLabel}
      >
        <span className="sr-only">{PIPELINE_STAGE_COPY.srSummary}</span>

        <div className="p4-stage" aria-hidden="true">
          {/* Synchronized top 4-step rail */}
          <div className="p4-rail">
            {PIPELINE_STAGE_COPY.rail.map((item, idx) => (
              <div key={item.step} className={`p4-rail-step p4-rail-step-${idx + 1}`}>
                <span className="p4-rail-num">{item.step}</span>
                <span className="p4-rail-name">{item.label}</span>
              </div>
            ))}
            <span className="p4-rail-track">
              <span className="p4-rail-fill" />
            </span>
          </div>

          {/* 4-Stage Grid with dedicated SVG connector channels */}
          <div className="p4-grid">
            {/* Stage 01 · Ingest */}
            <div className="p4-card p4-card-01">
              <div className="p4-card-head">
                <span className="p4-step-tag">{PIPELINE_STAGE_COPY.ingest.step}</span>
                <span className="p4-card-title">{PIPELINE_STAGE_COPY.ingest.title}</span>
                <span className="p4-card-meta p4-meta-01">{PIPELINE_STAGE_COPY.ingest.meta}</span>
              </div>
              <div className="p4-file-list">
                {PIPELINE_STAGE_COPY.ingest.files.map((file, idx) => (
                  <div key={file.name} className={`p4-file p4-file-${idx + 1} p4-file-${file.kind}`}>
                    <span className="p4-file-mark">
                      {file.kind === "excel" ? <FileSpreadsheet className="size-4" strokeWidth={2.2} /> : file.mark}
                    </span>
                    <div className="p4-file-info">
                      <span className="p4-file-name">{file.name}</span>
                      <span className="p4-file-sub">{file.meta}</span>
                    </div>
                    {file.preview === "grid" ? (
                      <span className="p4-mini-cells">
                        <i className="is-hdr" /><i className="is-hdr" /><i className="is-hdr" />
                        <i /><i /><i />
                      </span>
                    ) : (
                      <span className="p4-file-snippet">{file.preview}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Connector 1 -> 2 */}
            <div className="p4-conn-h p4-conn-12">
              <svg viewBox="0 0 80 40" preserveAspectRatio="none" fill="none">
                <path className="p4-wire" d="M 0 20 L 80 20" pathLength={100} />
                <path className="p4-packet-halo p4-packet-12" d="M 0 20 L 80 20" pathLength={100} />
                <path className="p4-packet p4-packet-12" d="M 0 20 L 80 20" pathLength={100} />
              </svg>
            </div>
            <div className="p4-vconn p4-vconn-1">
              <span className="p4-vconn-track" />
              <span className="p4-vconn-packet" />
            </div>

            {/* Stage 02 · Parse */}
            <div className="p4-card p4-card-02">
              <div className="p4-card-head">
                <span className="p4-step-tag">{PIPELINE_STAGE_COPY.parse.step}</span>
                <span className="p4-card-title">{PIPELINE_STAGE_COPY.parse.title}</span>
                <span className="p4-card-meta p4-meta-02">{PIPELINE_STAGE_COPY.parse.meta}</span>
              </div>
              <div className="p4-sheet-wrap">
                <div className="p4-sheet-head">
                  <span className="p4-gutter-head">#</span>
                  {PIPELINE_STAGE_COPY.parse.columns.map((col, idx) => (
                    <div key={col.name} className={`p4-col-head p4-col-head-${idx + 1}`}>
                      <span className="p4-col-name">{col.name}</span>
                      <span className={`p4-type-badge p4-type-${col.type}`}>{col.type}</span>
                    </div>
                  ))}
                  <span className="p4-header-sweep" />
                </div>
                <div className="p4-sheet-rows">
                  {PIPELINE_STAGE_COPY.parse.rows.map((row, rIdx) => (
                    <div key={row.idx} className={`p4-sheet-row p4-sheet-row-${rIdx + 1}`}>
                      <span className="p4-gutter-cell">{row.idx}</span>
                      <span className="p4-cell-text">{row.cells[0]}</span>
                      <span className="p4-cell-mono">{row.cells[1]}</span>
                      <span className="p4-cell-mono">{row.cells[2]}</span>
                      <span className="p4-cell-mono p4-col-hide-xs">{row.cells[3]}</span>
                    </div>
                  ))}
                  <span className="p4-scan-line" />
                </div>
              </div>
            </div>

            {/* Bridge Connector 2 -> 3 (Desktop Z-curve across gutter) */}
            <div className="p4-conn-z">
              <svg viewBox="0 0 1000 44" preserveAspectRatio="none" fill="none">
                <path
                  className="p4-wire"
                  d="M 760 0 C 760 22, 740 22, 500 22 C 260 22, 240 22, 240 44"
                  pathLength={100}
                />
                <path
                  className="p4-packet-halo p4-packet-23"
                  d="M 760 0 C 760 22, 740 22, 500 22 C 260 22, 240 22, 240 44"
                  pathLength={100}
                />
                <path
                  className="p4-packet p4-packet-23"
                  d="M 760 0 C 760 22, 740 22, 500 22 C 260 22, 240 22, 240 44"
                  pathLength={100}
                />
              </svg>
            </div>
            <div className="p4-vconn p4-vconn-2">
              <span className="p4-vconn-track" />
              <span className="p4-vconn-packet" />
            </div>

            {/* Stage 03 · Analyze */}
            <div className="p4-card p4-card-03">
              <div className="p4-card-head">
                <span className="p4-step-tag">{PIPELINE_STAGE_COPY.analyze.step}</span>
                <span className="p4-card-title">{PIPELINE_STAGE_COPY.analyze.title}</span>
                <span className="p4-proc-wrap">
                  <span className="p4-proc-ring" />
                  <span className="p4-proc-text">{PIPELINE_STAGE_COPY.analyze.status}</span>
                </span>
              </div>

              <div className="p4-analyze-grid">
                <div className="p4-checks">
                  {PIPELINE_STAGE_COPY.analyze.checks.map((label, idx) => (
                    <div key={label} className={`p4-check-row p4-check-row-${idx + 1}`}>
                      <span className="p4-check-icon">
                        <Check className="size-3" strokeWidth={2.75} />
                      </span>
                      <span className="p4-check-label">{label}</span>
                    </div>
                  ))}
                </div>

                <div className="p4-chart-card">
                  <svg className="p4-spark-svg" viewBox="0 0 140 62" fill="none">
                    <line x1="6" y1="54" x2="134" y2="54" className="p4-chart-axis" />
                    <rect className="p4-bar p4-bar-1" x="14" y="31" width="16" height="23" rx="3" />
                    <rect className="p4-bar p4-bar-2" x="38" y="23" width="16" height="31" rx="3" />
                    <rect className="p4-bar p4-bar-3" x="62" y="27" width="16" height="27" rx="3" />
                    <rect className="p4-bar p4-bar-4" x="86" y="16" width="16" height="38" rx="3" />
                    <rect className="p4-bar p4-bar-5" x="110" y="10" width="16" height="44" rx="3" />
                    <path
                      className="p4-spark-line"
                      d="M 22 29 L 46 21 L 70 25 L 94 14 L 118 8"
                      pathLength={100}
                    />
                  </svg>
                </div>
              </div>

              <div className="p4-agg-row">
                {PIPELINE_STAGE_COPY.analyze.aggregates.map((agg, idx) => (
                  <div key={agg.label} className={`p4-agg-tile p4-agg-tile-${idx + 1}`}>
                    <span className="p4-agg-key">{agg.label}</span>
                    <span className="p4-agg-val">{agg.value}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Connector 3 -> 4 */}
            <div className="p4-conn-h p4-conn-34">
              <svg viewBox="0 0 80 40" preserveAspectRatio="none" fill="none">
                <path className="p4-wire" d="M 0 20 L 80 20" pathLength={100} />
                <path className="p4-packet-halo p4-packet-34" d="M 0 20 L 80 20" pathLength={100} />
                <path className="p4-packet p4-packet-34" d="M 0 20 L 80 20" pathLength={100} />
              </svg>
            </div>
            <div className="p4-vconn p4-vconn-3">
              <span className="p4-vconn-track" />
              <span className="p4-vconn-packet" />
            </div>

            {/* Stage 04 · Compose (authentic business PDF report) */}
            <div className="p4-card p4-card-04">
              <div className="p4-card-head">
                <span className="p4-step-tag">{PIPELINE_STAGE_COPY.compose.step}</span>
                <span className="p4-card-title">{PIPELINE_STAGE_COPY.compose.title}</span>
                <span className="p4-ready-chip">
                  <Download className="size-3" strokeWidth={2.5} />
                  <span>{PIPELINE_STAGE_COPY.compose.readyLabel}</span>
                </span>
              </div>

              <div className="p4-pdf-sheet">
                <span className="p4-pdf-aura" />

                <div className="p4-pdf-top">
                  <span className="p4-pdf-mark">{PIPELINE_STAGE_COPY.compose.mark}</span>
                  <div className="p4-pdf-title-wrap">
                    <span className="p4-pdf-title">{PIPELINE_STAGE_COPY.compose.reportTitle}</span>
                    <span className="p4-pdf-sub">{PIPELINE_STAGE_COPY.compose.reportSub}</span>
                  </div>
                  <span className="p4-pdf-brand">{PIPELINE_STAGE_COPY.compose.brand}</span>
                </div>

                <div className="p4-pdf-table">
                  <div className="p4-pdf-th">
                    <span>{PIPELINE_STAGE_COPY.compose.headers[0]}</span>
                    <span className="is-right">{PIPELINE_STAGE_COPY.compose.headers[1]}</span>
                    <span className="is-right p4-col-hide-xs">{PIPELINE_STAGE_COPY.compose.headers[2]}</span>
                    <span className="is-right">{PIPELINE_STAGE_COPY.compose.headers[3]}</span>
                  </div>
                  {PIPELINE_STAGE_COPY.compose.rows.map((row, rIdx) => (
                    <div key={row[0]} className={`p4-pdf-row p4-pdf-row-${rIdx + 1}`}>
                      <span className="p4-pdf-region">{row[0]}</span>
                      <span className="is-right p4-pdf-muted">{row[1]}</span>
                      <span className="is-right p4-pdf-muted p4-col-hide-xs">{row[2]}</span>
                      <span className="is-right p4-pdf-val">{row[3]}</span>
                    </div>
                  ))}
                </div>

                <div className="p4-pdf-footer">
                  <span className="p4-pdf-mini-bars">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  <div className="p4-pdf-totals">
                    <span className="p4-pdf-total-main">{PIPELINE_STAGE_COPY.compose.summaryLeft}</span>
                    <span className="p4-pdf-total-avg">{PIPELINE_STAGE_COPY.compose.summaryRight}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function usePipelinePause(rootRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const node = rootRef.current;
    if (!node || typeof window === "undefined") return;
    const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let inView = false;

    const sync = () => {
      const paused = !inView || document.hidden || reduceQuery.matches;
      node.toggleAttribute("data-paused", paused);
    };

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              inView = entries[0]?.isIntersecting ?? true;
              sync();
            },
            { threshold: 0.05 },
          )
        : null;

    observer?.observe(node);
    document.addEventListener("visibilitychange", sync);
    reduceQuery.addEventListener("change", sync);
    sync();

    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reduceQuery.removeEventListener("change", sync);
    };
  }, [rootRef]);
}
