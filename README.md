# DocBit

**Version 1.28.14**

DocBit is a browser-based tool for preparing tabular data and turning it into a PDF report. You import a spreadsheet or data file, clean and arrange the records, and export the result as Excel, CSV, JSON or a PDF. Processing happens in your browser; the application does not upload your file.

## What it does

**Import.** Excel (`.xlsx`, `.xls`), CSV, TSV and JSON, up to **5 MB**, with no fixed application-imposed row-count limit. Date column ambiguity (day-first or month-first) can be set. You can also start a blank table.

**Workspace.** Each dataset has a stable workspace URL, with separate pages for editing, arranging, cleaning, calculating, reviewing history and generating PDFs:

- **Edit**: the data grid, including column management and data-quality insights.
- **Arrange**: filters, sorting, grouping and summaries. Missing values satisfy only "Is blank"; value conditions exclude them unless you switch "Include missing values" on. Sorting is type-aware (natural text order, custom value order, blank placement). Grouping supports up to five nested levels, collapsible groups with record counts, and optional subtotals and a grand total.
- **Clean**: previewed, reversible preparation — text standardization, date and phone normalization, missing-value strategies (custom value, zero, mean, median, mode, forward/backward fill, remove rows, leave), duplicate removal (whole-record, chosen-column or similar-text matching with keep policies) and ordered find & replace rules (contains/exact/starts/ends/regex, mapping tables). Every operation is recorded in the preparation history: undo, redo, revert one step, restore the original import.
- **Calculate**: formula builder and calculated columns.
- **History**: preparation and arrangement changes.
- **PDF generation**: a focused, separate workspace for report setup, preview and generation (below).

You can edit cells, insert, remove, cut, copy and paste rows and columns, and undo or redo corrections — including preparation operations, which appear in the history with their affected records. Selection distinguishes visible results from the whole dataset when a filter or search hides records. Edit → Columns & settings includes renaming, visibility and ordering controls, a shared row-number setting for the workspace and PDF, and a column type manager: detected types with confidence, identifier protection (columns like 00125, 00126, 00127 stay Text so leading zeros survive), and previewed, undoable conversions with per-value error reports.

**Export.** Excel, CSV and JSON exports of the prepared data. CSV export neutralises spreadsheet formula injection.

## PDF Studio

PDF Studio is a settings panel, not a visual page designer. It produces a report with:

- an editable branded header with DocBit defaults (logo, organisation, tagline, accent colour, phone, website and social links), on the first page or every page;
- a title and subtitle, optional summary cards (including automatic "top group" cards), and a record count;
- the prepared data table, with the shared workspace row-number setting, repeated column headers, zebra banding, compact or comfortable density, and a font-size-driven type scale;
- group headings with counts, spacers between groups, and subtotal and grand-total blocks that are never split across pages;
- A4 or Letter, automatic, portrait or landscape orientation, three margin sizes, a footer with generated date and page numbers.

By default a wide table is laid on one custom-width page. For very wide tables you can switch to **column sections** on standard paper (the first column repeats on each section). Groups can be shown expanded or collapsed in the PDF independently of the workspace.

A **live preview** renders the same PDF file that Download creates inside the page. It relies on the browser's built-in PDF viewer; if it stays blank (some mobile browsers), use "New tab". There is no mandatory cover page and no block-based page canvas.

PDF output is not certified PDF/UA and is not tagged for accessibility. Very large reports can use a lot of memory; the renderer warns above 50,000 rows.

## Data persistence

- The workspace (dataset, processing settings, report settings, logo) is autosaved to **IndexedDB in your browser** about half a second after a change. Nothing is sent to a server. The original file object is not kept.
- The workspace header shows a concise local save state (Updating, Saving, Up to date, or an error/conflict). The status tooltip clarifies that the workspace is stored in this browser only; it is not synced to a DocBit server.
- On the next visit you are offered a restore of the saved workspace. "Start over" clears it.
- Saves are revision-checked. If another tab saved in between, autosave pauses and you choose to load that tab's version or keep this one; keeping this one stores the other version as a backup.
- The browser's tab-close warning appears only while changes are not yet stored.
- Clearing site data, private browsing or a full disk can prevent saving; export your data if it matters.

## Performance and limits

- Datasets above 30,000 rows are filtered, sorted and grouped in a Web Worker, with a progress banner, cancel and retry. Smaller datasets are processed directly.
- File parsing and PDF generation run on the main thread and can pause the page on very large inputs.
- Logo: PNG or JPEG up to 3 MB, resampled to 512 px on its longest side; PNG transparency is preserved.
- Fonts (Lato) are served from the same origin; PDF generation falls back to Helvetica if they cannot load.

## Known limitations

- The in-app PDF preview has not been verified across all browsers. It has no image thumbnails; pages are navigated by number.
- Worker processing does not cover parsing or PDF preparation.
- Group headings use the column's number format, so a numeric year can show a thousands separator unless the format is changed.
- Nested filter groups (groups of AND/OR conditions) are not supported; conditions combine with a single AND/OR logic.
- Similar-text duplicate matching has a unique-key budget (about 1,500 distinct values); larger datasets refuse the mode instead of guessing.
- The similar-text spelling scan in the quality engine skips datasets above 60,000 rows.
- "Keep the most recently updated record" needs a reliable per-record timestamp, which imported files do not carry; use keep-first/last or the completeness policies instead.
- Browser testing so far covers desktop Chromium; mobile layout was additionally smoke-checked at a 375 px viewport. Safari, Firefox and phones need manual checks before release.

## Develop

Requires Node.js 22 (20 or newer is declared in `package.json`).

```bash
npm ci
npm run dev        # http://localhost:5173
npm test           # processing, import, grouping, persistence, PDF-layout and CSP tests
npm run test:adsense # focused nonce and CSP-reporting tests
npm run typecheck
npm run build      # typecheck + production build into dist/
```

`xlsx` is installed from the official SheetJS CDN tarball, so `npm ci` needs access to `cdn.sheetjs.com`.

## Deploy to Netlify

**Git:** push this folder and import the repository in Netlify. `netlify.toml` sets the build command, publish directory (`dist`), Node 22, SPA fallback, security headers and asset caching.

**Drag and drop:** not recommended, because it skips the CSP Edge Function.

**CLI:** `npx netlify deploy --build --prod`

The Content-Security-Policy is set per HTML response by `netlify/edge-functions/adsense-csp.ts` using a fresh nonce and Google's documented `strict-dynamic` policy. Mark developer-controlled script tags with `nonce="__CSP_NONCE__"`; the Edge Function replaces only this explicit placeholder. AdSense loads only when an ad slot is mounted on an ad-bearing public page. CSP violations are sent to `/csp-report` and written to Netlify Edge Function logs. A `CSP_MODE=report-only` variable switches the policy to report-only only in Netlify deploy-preview or branch-deploy contexts; production always enforces CSP. Ensure no separate enforced CSP is added by another layer. Drag-and-drop deploys of `dist` do not include Edge Functions, so use Git or CLI deploys.

The public Privacy Policy is at `/privacy`. Before requesting AdSense review, verify the publisher account, site ownership, ad unit, ads.txt status, and any required Google-certified consent message in AdSense → Privacy & messaging. The source code cannot perform account verification or request Google approval.

## Verification

Before release: `npm run build` and `npm test` must pass, and a person should open a generated PDF with grouping, subtotals and a wide table and check it in Chrome, Safari and Firefox, in light and dark mode, and on a phone.

## Release history

See `RELEASE_NOTES.md` for the current release. Reports, audits and design concepts from earlier versions (1.0 – 1.25.40) are kept in `docs/history/` for provenance only; many describe features that no longer ship.
