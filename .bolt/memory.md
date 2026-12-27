# Project memory

## Product intent & audience

- Vite-React app with a report builder that renders data-driven report elements and exports them to PDF; user prioritizes correctness, completeness, and accuracy of configured data in output ("no broken elements").

## Brand personality & voice

- Precision-focused, verification-oriented; assistant responses should report verification results (test counts, build status) explicitly.

## Visual design & UX direction

- 12 chart types supported: bar, ranked bar, grouped bar, line, area, donut, pie, waterfall, histogram, scatter (trendline + R²), gauge (with target), KPI sparkline (optional note field).
- Report elements have a config UI (aggregation op: sum/average/count/min/max/median; value/date column pickers, palette controls, gauge target, KPI note), an on-screen SVG preview, and a PDF painter.
- Preview and PDF must render from the same shared data resolver so configured output matches printed output; UI and PDF rendering should stay in parity for any config field.

## Decisions, constraints & rationale

- Architecture: shared data resolver (`pdf-visuals.ts` + `analytics.ts`) feeds both SVG preview and PDF painter; single source of truth avoids preview/PDF divergence.
- Aggregations include median (supported in both `aggregateColumnValues` and `aggregateValues`); date grouping, top-N with "Other" bucket, auto column detection, compact number/currency formatting.
- Completeness rule: any config field exposed by the resolver must be editable in the config UI and rendered in both preview and PDF (e.g., KPI "note" was wired after being found dead/unrendered).
- Charts include sensible domain baselines (include 0 when appropriate), safe fallbacks for all-zero data (maxValue = 1), and clamped trendlines.
- Verification gate before claiming done: full test suite (496 tests passing), typecheck, and production build.

## Open questions & assumptions

- Tests cover the data resolver but not the PDF painters directly; painter coverage is an untested area.
- KPI `note` may also be set via templates/samples, not just the new UI input.
- Pairing logic for half-span elements assumes only two adjacent half-span elements can pair.