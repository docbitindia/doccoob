## v1.28.14
- Enabled editable PDF branding with DocBit as the default identity: organization name, tagline, logo upload/removal/reset, logo size, logo alt text, phone number, website and social links.
- Added a separate brand accent color so users can personalize PDF identity styling without changing the selected table theme.
- Removed the PDF renderer's forced DocBit branding override; report previews and exported PDFs now use the saved workspace branding settings. Legacy workspaces without social-link settings migrate to DocBit defaults while preserving a legacy website value.
- Added phone contact chips and made an empty tagline intentionally omit the tagline line.
- Added regression coverage for custom brand accent selection and fallback behavior.
- Full TypeScript/build verification remains pending because dependency installation timed out in this environment.

## v1.28.13
- Removed the fixed 200,000-row cap. CSV, TSV, JSON and Excel imports now process all valid rows in files within the existing 5 MB upload limit.
- Removed row-count caps from row insertion, bulk paste and cell-shift editing operations.
- Added a regression test for importing 200,001 CSV data rows under the 5 MB limit.

## v1.28.12

- Hardened the AdSense script CSP by removing `unsafe-eval` and the broad `http:` script source while retaining nonce-based `strict-dynamic` authorization and HTTPS compatibility.
- Made PWA install-banner storage operations resilient when browser storage is blocked or unavailable.
- Added regression coverage for storage-denied dismissal and `appinstalled` lifecycle handling, and extended CSP tests to guard the tightened script policy.
- Verified the manifest icon paths are present in the source archive. Offline caching is not included; validate installation on deployed Android Chrome before claiming installability.

## v1.28.11
- Fixed the `Framing '' violates the following Content Security Policy directive: frame-src` console error: AdSense's loader creates bootstrap iframes with an empty URL (`about:blank`), which `frame-src 'self' blob: https:` never matches. The Edge Function policy now includes `about:` in `frame-src`.
- Added the custom PWA install banner. `beforeinstallprompt` is captured before the first render, the native mini-infobar stays suppressed, and `event.prompt()` is called from the Install button's user gesture — the call whose absence produced the `Banner not shown` warning.
- The install banner appears only when DocBit is not already installed (not running in standalone/minimal-ui mode, not iOS standalone), Chrome has offered a fresh install event, and the banner was not dismissed in the last 14 days. It disappears on `appinstalled`.
- Added a maskable 512px icon and a stable manifest `id` for consistent install identity.
- Added regression tests for the frame policy and hardened nonce matching in the CSP tests.
- Fixed a false "malformed CSV/TSV quoting or separators" rejection for small CSV files. papaparse 5.7.1 reports a benign `UndetectableDelimiter` notice when its guesser cannot reach its scoring threshold — which happens for any newline-terminated comma CSV with 9 or fewer data rows — and the importer treated every parse error as fatal. The notice is now ignored; real quoting errors and inconsistent field counts are still rejected, with new regression tests.
- Bumped version metadata to 1.28.11.

## v1.28.10
- Moved the AdSense loader into the nonce-marked HTML `<head>` instead of inserting it dynamically from a React effect, following Google's guidance that dynamically used ad code may not work correctly.
- Kept the trusted static loader in the SPA shell so navigation from workspace routes to public About/Features pages can initialize their manual ad slots.
- Simplified `AdUnit` to initialize its manual slot only when the static loader and response nonce are present; it no longer creates a second script element.
- Added regression tests for static loader placement and prevention of dynamic loader injection.
- Did not change `frame-src`: the existing `https:` source already permits HTTPS frames; the reported empty-frame violation requires browser/network evidence.
- Did not add a PWA install-prompt listener: no `beforeinstallprompt` or `appinstalled` handler exists in the project source, so the warning is not attributable to DocBit code yet.
- Bumped version metadata to 1.28.10.

## v1.28.9
- Added a public, crawlable Privacy Policy at `/privacy`, linked from the site footer and included in SEO prerendering and the sitemap.
- Updated the Terms page to accurately describe browser-local IndexedDB workspace persistence.
- Removed the global AdSense loader from the HTML template; the loader now starts only when an actual manual ad slot mounts.
- The dynamically inserted AdSense loader inherits the nonce from the trusted application entry point.
- Added the nonce placeholder to prerendered JSON-LD script elements.
- Hardened CSP response handling by replacing upstream CSP headers consistently, limiting report-only mode to deploy previews/branch deploys, and configuring modern plus legacy violation reporting.
- Hardened `/csp-report` with streaming body-size limits and support for legacy and Reporting API payload formats.
- Updated version metadata and release documentation.

## v1.28.8
- The CSP nonce is now applied only to build-marked tags, not to every script tag.
- Added violation reporting (`/csp-report`) and a `CSP_MODE=report-only` switch.
- AdSense is no longer preloaded on direct visits to workspace URLs. Ad units initialize once per mounted slot.
- `Referrer-Policy` is now `strict-origin-when-cross-origin`; `Cross-Origin-Opener-Policy` is now `same-origin-allow-popups`.

## v1.28.7
- Replaced the static, AdSense-incompatible script CSP with a per-response nonce-based strict CSP using `strict-dynamic`, following Google's current AdSense guidance.
- Added a Netlify Edge Function that applies a fresh nonce to every script tag in HTML responses and sets the matching CSP header.
- Kept CSP protections for object embedding, base URI, forms, framing, and same-origin defaults while allowing the HTTPS resources required by AdSense.
- Excluded static assets and `ads.txt` from HTML nonce processing; HTML responses are not shared-cacheable because their nonces are unique.

## v1.28.6
- Reverted the unintended data-table toolbar breakpoint change in `grid.tsx` to its original `lg:grid` behavior.
- Kept the intended mobile/tablet header navigation toggle fix in `workspace-header.tsx` (desktop-only conditional rendering).

## v1.28.5
- Fixed the actual workspace header navigation toggle: it is now conditionally rendered only at viewport widths of 1024px and above. It is absent from the DOM on mobile and tablet layouts.

## v1.28.4
- Hide the data-table toolbar visibility control below the wide-desktop breakpoint.
- Stack PDF page size and page margin controls on separate rows in the Generate PDF dialog.
- Add explicit move-up/move-down controls to reorder PDF summary cards.
- Adjust the homepage format-flow visual to use a 1px right inset.

# DocBit 1.28.3

- Guided calculation column pickers now support search, matching the Groups selector.
- Totals controls stay unavailable until a numeric column is selected. Removing the final selected total column clears dependent subtotal, grand-total and record-count settings.
- PDF table settings now follow the requested order: Repeat header, Row shading, Cell borders, Wrap text, Table density, Table font size.
- Simplified the Editor Settings helper note in the Table tab.
- The table-toolbar collapse icon is desktop-only.
- The beta announcement is now the final homepage section.
- Homepage SEO title: “DocBit - Spreadsheet to PDF Report in Seconds.”
- Homepage SEO description updated to the supplied wording.
