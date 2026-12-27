# Project memory

## Product intent & audience

- Vite-React app with a report builder that renders data-driven report elements and exports them to PDF; user prioritizes correctness, completeness, and accuracy of configured data in output ("no broken elements").
- User values UI quality: fast, friendly, professional, logical, overflow-free interfaces.

## Brand personality & voice

- Precision-focused, verification-oriented; assistant responses should report verification results (test counts, build status) explicitly.

## Visual design & UX direction

- 12 chart types supported: bar, ranked bar, grouped bar, line, area, donut, pie, waterfall, histogram, scatter (trendline + R²), gauge (with target), KPI sparkline (optional note field).
- Report elements have a config UI (aggregation op: sum/average/count/min/max/median; value/date column pickers, palette controls, gauge target, KPI note), an on-screen SVG preview, and a PDF painter.
- Editor body is organized into scannable sections: Basics, Data mapping (when applicable), Refine & limit (for chart types that support it), Appearance — preferred pattern for settings forms.
- Report elements editor opens as a centered modal on desktop and a full-screen bottom sheet on mobile, sharing the same body; header/footer of both surfaces are fixed surfaces the user wants left unchanged — future editor work should not touch them.
- Segmented controls (pill-style switchers for tabs/layout width) shrink and truncate safely on narrow screens; section headers span full width to avoid awkward wrapping.

## Decisions, constraints & rationale

- Architecture: shared data resolver (`pdf-visuals.ts` + `analytics.ts`) feeds both SVG preview and PDF painter; single source of truth avoids preview/PDF divergence.
- Aggregations include median (supported in both `aggregateColumnValues` and `aggregateValues`); date grouping, top-N with "Other" bucket, auto column detection, compact number/currency formatting.
- Completeness rule: any config field exposed by the resolver must be editable in the config UI and rendered in both preview and PDF (e.g., KPI "note" was wired after being found dead/unrendered).
- Charts include sensible domain baselines (include 0 when appropriate), safe fallbacks for all-zero data (maxValue = 1), and clamped trendlines.
- Changing an element's chart type resets column picks that don't transfer between chart families, preventing silently wrong/empty charts.
- The "unsaved changes" check is memoized to recompute only when the element list actually changes (performance fix; was re-serializing the full list every keystroke/render).
- Verification gate before claiming done: full test suite (496 tests passing), typecheck, and production build.

## Open questions & assumptions

- Tests cover the data resolver but not the PDF painters directly; painter coverage is an untested area.
- KPI `note` may also be set via templates/samples, not just the new UI input.
- Pairing logic for half-span elements assumes only two adjacent half-span elements can pair.