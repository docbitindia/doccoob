## 1.28.14 — Fully editable PDF branding
- Replaced the “Custom branding · Coming soon” placeholder with a consistent branding editor for organization name, tagline, logo upload/removal/reset, logo size, logo alt text, phone number, website and social profiles.
- Kept DocBit as the default brand and added a one-click restore action for the original DocBit identity and profile links.
- Added an independent brand accent color used by PDF identity accents, without changing the table preset colors.
- Removed the renderer-level forced DocBit override so saved user branding is used consistently by the live PDF preview and final export. Legacy workspaces without saved social-link settings now migrate to DocBit defaults, while a legacy website value is preserved.
- Added phone contact chips, and blank taglines no longer fall back to DocBit copy.
- Added custom accent-color regression tests.
- Bumped version metadata to 1.28.14.

## 1.28.13 — Remove the fixed dataset row-count cap
- Removed the 200,000-row import cap from CSV, TSV, JSON and Excel parsing. Import acceptance is governed by the existing 5 MB file-size limit and file-format validation.
- Removed the fixed row cap from manual row insertion, relative row insertion, bulk paste and cell-shift operations.
- Removed row-limit messaging and updated the README to document the 5 MB upload limit without a fixed row-count limit.
- Added a regression test that imports 200,001 CSV data rows from a file below 5 MB.
- Bumped version metadata to 1.28.13.

## 1.28.12 — CSP hardening and resilient PWA install lifecycle
- Removed `unsafe-eval` and the broad `http:` source from the nonce-based `script-src` policy. Kept nonce + `strict-dynamic`, the `https:` compatibility source, and the existing inline fallback for older browser compatibility; no other CSP directives were broadened.
- Made install-dismissal storage reads, writes and removal fault-tolerant. Browsers that deny `localStorage` no longer break install-banner dismissal or the `appinstalled` lifecycle; dismissal still hides the current banner for the session when persistence is unavailable.
- Added PWA lifecycle regression tests covering blocked storage during dismissal and the `appinstalled` event.
- Strengthened CSP regression assertions to prevent reintroducing `unsafe-eval` or `http:` in `script-src`.
- Rechecked the manifest's declared 192px, 512px and maskable 512px icon paths against the source archive. Real-device installability still requires deployed Android Chrome verification; this release does not add offline service-worker support.
- Bumped version metadata to 1.28.12.

# Changes applied in this revision

## 1.28.11 — AdSense frame fix and custom install banner
- Authorized `about:` in the Edge Function `frame-src` policy. The reported console error `Framing '' violates ... frame-src 'self' blob: https:` comes from AdSense bootstrap iframes created with an empty URL (`about:blank`); none of `'self'`, `blob:` or `https:` match that empty target, so strict Chrome builds blocked them. `about:` covers exactly that local scheme without opening arbitrary origins.
- Added a regression test asserting the frame policy keeps `about:` and `https:` and never falls back to a bare `default-src 'self'` frame policy.
- Added the deferred custom PWA install banner (`src/components/studio/install-banner.tsx` backed by `src/lib/install-prompt.ts`), which fixes the `Banner not shown: beforeinstallpromptevent.preventDefault() called` warning: the captured event is consumed by calling `prompt()` inside the banner's Install button gesture.
- Install listeners are registered in `src/main.tsx` before React mounts, because Chrome dispatches `beforeinstallprompt` right after page load and later listeners miss it.
- The banner shows only when the app is not already installed (standalone/minimal-ui display mode or iOS `navigator.standalone`), a fresh install event exists, and the user has not dismissed the banner within 14 days. `appinstalled` clears the state immediately.
- Manifest now declares a stable `id` and a maskable 512px icon so Chrome treats installed and future installs as the same app identity and renders proper install surfaces.
- Test hardening: escape the nonce string before regex matching; reject a bare `'self'` frame policy.
- Fixed CSV/TSV imports failing with "malformed CSV/TSV quoting or separators" for small files: papaparse 5.7.1 emits a benign `UndetectableDelimiter` error when its delimiter guesser cannot reach its scoring threshold (any newline-terminated comma CSV with 9 or fewer data rows), and the import path treated every error as fatal. The notice is now filtered, so genuinely malformed quoting and ragged field counts are still rejected, while valid small files import correctly. Added regression tests for blank physical lines and small comma files.
- Updated the deployment checklist to reflect that the empty-frame case is now authorized.
- Bumped version metadata to 1.28.11.

## 1.28.10 — AdSense loader reliability follow-up
- Moved the AdSense loader into the nonce-marked HTML head to avoid dynamically inserting the loader at runtime.
- Preserved the static loader in the SPA shell for in-app navigation from workspace routes to public content pages.
- Simplified manual ad-slot initialization and added clear diagnostics when the static loader or nonce is missing.
- Added regression tests for the static loader and no-dynamic-injection requirement.
- Kept the existing frame policy unchanged pending evidence from the actual blocked request.
- Confirmed no PWA `beforeinstallprompt` handler exists in the source; no speculative install-prompt code was added.

## 1.28.9 — AdSense readiness and privacy
- Added a public Privacy Policy route with disclosures for browser-local workspace storage, hosting operations, AdSense cookies, advertising identifiers, and user choices.
- Linked the Privacy Policy in the public footer, SEO prerender output and sitemap.
- Corrected the Terms page to describe IndexedDB persistence accurately.
- Removed the global AdSense loader from the base HTML; it now loads only when a manual ad slot mounts.
- Explicitly propagates the trusted document nonce to the dynamically inserted AdSense loader.
- Added nonce placeholders to prerendered structured-data scripts.
- Ensured the Edge Function removes any upstream CSP header before setting either enforced or report-only policy, avoiding accidental policy stacking; report-only mode is restricted to deploy previews and branch deploys.
- Added Reporting-Endpoints and report-to support alongside report-uri.
- Hardened CSP report ingestion with streaming size limits, modern Reporting API payload support, bounded metadata logging, and tests.
- Updated version metadata and release documentation.


## 1.28.1 — PDF controls and beta messaging
- Moved the generated-date control out of PDF Studio Content and into the Generate PDF bottom sheet / desktop dialog.
- Moved the very-wide-table layout choice out of the Generate PDF dialog and into the PDF Studio Table tab, where the setting is persistent and the width warning is contextual.
- Added row-number visibility to Editor Settings and renamed the editor column manager to make its purpose explicit. The included-column controls remain in the same editor settings surface.
- Replaced the plans-page heading and clarified that the current product is a limited, no-account beta; dashboard, cloud processing and paid plans are future production possibilities, not current features.
- Updated the public footer positioning line and the page-level SEO titles/descriptions.
- Removed the unavailable ARD manifest link from llms.txt rather than publishing a fabricated agent manifest. WebMCP integrations are not implemented, so no agent tools or schemas were invented.


## 1. PDF generation — preview layout
- Removed the illustrative "Document preview · Design overview · Illustrative"
  mock card from the right rail of PDF Studio entirely.
- Moved the **Live PDF preview** (the real generated-PDF iframe) so it now sits
  full-width **below** the configuration grid instead of in the narrow right
  column. The wide configuration section and the status card remain on top; the
  live preview reads directly beneath them.
- The live preview is now **hidden on mobile** (`hidden xl:block`): in-browser
  PDF rendering is unreliable on small screens, so mobile users use the
  "Preview PDF" button in the status card instead. It appears on `xl` desktops
  and up.

## 2. Generated PDF — header & footer
- **Subtitle spacing:** the report subtitle now sits tight against the title
  (mirroring the brand-name / tagline pairing in the identity row) instead of
  leaving a large gap.
- **Footer rule:** removed the brand-blue accent segment from the bottom rule.
  The bottom of every page now has a single plain hairline (the accent cue is
  reserved for the top identity rule only).
- **Bottom breathing room:** reserved a small, consistent gap above the
  footer rule so the last data row never sits hard against the bottom line.

## 3. Clean tab — collapsible defaults
- All Clean-tab section cards (Text cleaning, Date standardization, Phone
  standardization, Missing values, Duplicate records, Find and replace) now
  default to **collapsed**. Each header still shows the icon, title, hint and
  status badge; clicking expands the controls.

## 4. Design-language optimization
- Refined the shared primitives (`Button`, `Input`, `Select`, `TextArea`,
  `Field`, `Toggle`, `Segmented`) for a polished, compact, well-aligned look:
  rounded-lg fields, hover/focus ring transitions, refined toggle track/knob
  sizing, segmented controls with a clear selected pill + ring.
- Standardized the collapsible section cards (Clean panel and PDF Studio):
  consistent icon tile that fills with the primary colour when open, title +
  hint + badge + chevron header, border-top content divider, consistent
  padding and gap rhythm.
- Polished every options/settings card across the app for consistent spacing,
  alignment and hierarchy: Filter conditions, Sort rules, Group levels,
  Calculated fields, Column cards, Subtotal/Grand-total rows, Missing-value
  column rows, Replace rules, PDF Studio Brand/Details/Page/Table/Footer
  sections, and the homepage cards.
- Replaced raw checkbox rows in PDF Studio (Show branded header, table
  styling, footer options) with the refined Toggle component for visual
  consistency.

## 5. Homepage header menu + static pages
- Added **About**, **Features** and **Terms** links to the homepage header
  (desktop nav and the mobile menu) and to the homepage footer.
- Built three full, responsive pages reachable via hash routing
  (`#/about`, `#/features`, `#/terms`):
  - **About** — what DocBit does, why it was built, three value cards, and the
    team/mission.
  - **Features** — a six-tile feature grid plus "Built for real workflows" and
    "Reversible, always" sections.
  - **Terms & Conditions** — seven numbered sections (the service, your data,
    acceptable use, no professional advice, limitation of liability, changes,
    contact) with a "Back to home" button.
- Each page uses the same card, spacing and typography rhythm as the rest of
  the app and is responsive (single column on phones, wider on desktop).

## Verification
- `tsc --noEmit` passes with no errors.
- Full test suite passes (463 tests).
- `npm run build` succeeds.
- Generated a sample PDF and visually confirmed the subtitle spacing, the
  plain bottom rule with no blue accent, and the gap above the footer line.
- Visually confirmed the homepage header links, the About/Features/Terms
  pages, the collapsed Clean-tab sections, the expanded controls, and the
  repositioned live PDF preview in the running app.

---

# Revision 2 — title rhythm, tab redesign, history, public pages, whole-app polish

## 1. PDF title & subtitle spacing (refined)
- The title block now mirrors the brand header's exact vertical rhythm: the
  subtitle uses the identical tagline offset (`supporting * 0.9 + 1`) as the
  brand name→tagline pair, anchored to the title's visual bottom (not a full
  extra line height), so the title→subtitle gap is tight and proportionally
  identical to the name→tagline gap.
- The accent bar and the title/subtitle text share one left indent (12pt), so
  the entire title block reads as one left-aligned column matching the brand
  header above it.

## 2. Overview, Clean & Arrange tabs redesigned
- **Overview:** compact dataset summary card → Quick actions tiles (Clean /
  Filter & arrange / Calculate / Generate PDF) → Status card with active-step
  pills and a Ready/blocking badge → Data quality → collapsible Preparation
  activity and Column insights (details/summary) → reset. Clearer hierarchy
  and the essentials visible at a glance, details on demand.
- **Arrange:** added a persistent inline Filter/Sort/Group sub-tab switcher
  with live count badges at the top of the panel (works on every screen, not
  just the mobile sheet) for faster access, alongside the compacted overview.
- **Clean:** added a 6-tile quick-action strip (Text, Dates, Phones, Missing,
  Duplicates, Replace) at the top, with an active dot when an operation is on;
  each tile scrolls to and identifies its section. Tile labels no longer wrap.

## 3. History & Undo/Redo optimized
- Each history entry now shows a derived operation category tag (Clean /
  Replace / Filter / Sort / Group / Totals / Edit data / Configure) for
  logical change grouping at a glance.
- The current position in the timeline is marked with a "Current" pill so
  undo/redo always land predictably.
- Disabled "Revert" actions now show the reason on hover (a later operation
  touched the same setting, or it is a structural data edit) instead of
  silently disappearing — reliable state restoration is now explained.
- Relative timestamps ("just now", "3m ago") and a compact shortcut hint
  reduce clutter; Undo/Redo buttons gained icons and aria-labels.

## 4. Public pages completely upgraded
- Shared branded shell for About / Features / Terms: a sticky "On this page"
  sidebar nav, a hero with eyebrow/title/lead, anchored sections, and a
  consistent footer with a Back-to-home action.
- **Home:** stronger hero with trust pills, a 3-step "How it works" strip,
  and refined info cards.
- **About:** 4 stat tiles, eyebrow-labeled sections (Overview, Motivation,
  Principles, People), value cards and value pills.
- **Features:** four staged sections (Prepare / Arrange / Report / Trust)
  with feature cards, plus a "How it works" 4-step workflow.
- **Terms:** 7 numbered legal section cards (01–07) with the sticky sidebar.

## 5. Whole-app speed, usability & discoverability
- Discoverability: sidebar nav buttons now carry `title` tooltips describing
  each destination; the Clean quick-action strip and the Arrange sub-tab
  switcher expose every tool in one tap.
- Reduced visual clutter: consolidated the history card's repeated info
  boxes, shortened labels to stop wrapping, and grouped Overview content so
  the essentials fit above the fold.
- Verified the production build serves and renders all pages, the redesigned
  panels, and the refined PDF output.

## Verification
- `tsc --noEmit` passes; full test suite passes (463 tests); `npm run build`
  succeeds; the production dist serves and renders About/Features/Terms and
  the redesigned studio panels.

# 1.27.0 — Cleaning system, history accuracy and mobile usability upgrade

## 1. Clean tab — one intelligent cleaning system
- Removed the preparation-history card from the Clean tab (history now lives in
  the header History control).
- The Clean tab now opens with a **category rail** (icon + label): Text,
  Format, Missing, Duplicates and Replace. Only the **selected category's**
  options are shown; **Text cleaning is open by default**.
- Category icons communicate the action: file-text (Text), wand-sparkles
  (Format), file-question (Missing), layers (Duplicates), replace (Replace).

## 2. Two cleaning entry points, one shared engine
- **Clean tab** for dataset-wide or multi-column operations (unchanged engine).
- **Column cleaning** from the datatable: a column's ⋯ menu → "Clean values…"
  now opens the Clean panel **scoped to that column**. The panel shows a
  scope card ("Cleaning column X · type · values · missing"), only categories
  applicable to that column's type are enabled, the scope chip replaces the
  column picker, and the Missing/Duplicates/Replace tools operate on that
  column only. "Whole dataset" exits back to global cleaning.
- Both entry points share the same preparation engine, previews, change counts,
  undo/redo and PDF/export pipeline — there is no second cleaning system.
- Every cleaning family now reports an **estimated impact line** ("N cells
  would change · applies immediately · undoable from History") plus scope
  detail in every history entry (e.g. "Text cleaning · Customer Name").

## 3. History — corrected operation model
- New **History** icon in the workspace header between Export and the theme
  toggle. Desktop: a **docked right sidebar** integrated into the workspace
  layout. Mobile: a bottom sheet. Opening one closes the other; the tool sheet
  and history sheet never overlap.
- History entries now describe the **actual operation with old → new values**:
  - Rename: "Renamed column: Column A → Customer Name"
  - Type change: "Changed type: Customer Name, Empty → Number" (never shown as
    a rename any more)
  - Cell edit: "Updated Customer Name · Row 12" (row number captured at edit
    time; the undo engine always targets the stable internal record id)
  - Totals: "Changed subtotal label: Subtotal → Total" / grand-total labels
  - File: "Renamed file: old.pdf → new.pdf" (now undoable)
  - Filters/sorts/grouping include the column names; filename ops report old →
    new.
- Coalescing now keys on the operation identity (typing a rename, dragging a
  width slider, typing a label), so rapid keystrokes still form ONE history
  step whose label shows the original → final values.
- Activity timeline is newest-first with categories, affected counts and a
  marked current position; undo/redo/revert behaviour is unchanged and covered
  by new regression tests (including redo-branch discard after a new op).

## 4. Input & dropdown borders — one visible focus indicator
- The global `:focus-visible` outline no longer applies to inputs/selects/
  textareas, so a focused field never shows a border AND an outline at once.
- All text fields, selects and text areas now share one consistent state:
  subtle border → ring-colored single border + 1px same-color ring on focus.
  Error states keep the destructive ring without adding a second outline.
- Fixed double borders in: filter value inputs, PDF Studio fields, social-link
  inputs, totals aggregation selects, dataset search, desktop fx-bar editor,
  mobile cell editor and the in-cell editor (the cell frame is now the single
  indicator).

## 5. Filename (header)
- Mobile font size reduced to ~60% of its previous size (desktop unchanged) so
  long names no longer crowd the header; truncation with tooltip retained.
- Filename editing on mobile now uses a **bottom sheet** with Save/Cancel,
  Enter-to-save and no accidental loss of changes. Desktop keeps inline
  editing.

## 6. Cell editing indicator
- The desktop fx-bar shows "Editing" (or "Selected cell") with
  "ColumnName · Row N"; the mobile editor sheet shows the same heading with the
  column name and the visible row number. In-cell editing shows the same
  locator in its tooltip.

## 7. Arrange
- Removed the duplicated Filter/Sort/Group toggle (the Segmented control that
  appeared in the mobile sheet). One inline sub-tab switcher with live counts
  is the single entry point on every screen; state is shared workspace-wide.

## 8. PDF generation
- **Generated date is enabled by default** for new reports. It always stamps
  the actual generation time (never a date inferred from the dataset) and
  remains fully configurable; disabling removes it from the document only.
- Saved workspaces from older versions migrate once to the new default; after
  that the user's own choice is preserved (workspace snapshot v3).

## 9. Bottom sheet behaviour (mobile)
- Sheets now sit **above the mobile navigation bar**; the bar stays visible,
  interactive and above the overlay, so users can switch tabs while a sheet is
  open (the sheet content follows the selected tab).
- **Swipe-to-close works only from the drag handle** (pointer-capture drag
  with a 96px threshold and smooth snap-back); scrolling the content never
  dismisses the sheet.
- Heading and subheading now use one tight 4px gap instead of the previous
  stacked spacing; sheets respect safe-area insets and never cover the nav.

## 1.28.3
- Added searchable column selectors to the guided calculation builder.
- Disabled subtotal, grand-total and record-count controls until at least one numeric total column is selected; clearing the final selected column resets dependent total options.
- Reordered PDF table controls so density follows Wrap text and precedes font size.
- Removed the Editor display & columns heading while retaining its explanatory note.
- Restricted the data-table toolbar collapse control to desktop layouts.
- Moved the beta announcement to the final position below the public footer.
- Updated homepage SEO title and description across runtime and initial HTML metadata.
