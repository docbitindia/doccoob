# DocBit Beta Cleanup Report

## Scope
Conservative repository cleanup for the no-login beta. The goal was to remove historical and future-phase material without changing product behavior.

## Removed from active repository
- Historical implementation reports: `docs/history/`
- Future-phase planning documents: `docs/phase2/`
- Supabase migration scaffolding: `supabase/`
- Old PDF Studio design reference: `design-reference/`
- Manual development preview scripts: `scripts/design-preview.ts`, `scripts/icon-smoke.ts`
- Standalone AdSense deployment checklist: `ADSENSE_DEPLOYMENT_CHECKLIST.md`

All removed material is preserved in `docbit-beta-removed-material.zip`.

## Preserved
- Application source, data-processing and PDF-generation modules
- Tests and test utilities
- Public assets, fonts, PWA and SEO files
- Netlify configuration and edge functions
- AdSense/CSP implementation
- `package.json` and `package-lock.json`

## Documentation correction
Updated the README version reference from 1.28.13 to 1.28.14 where present.

## Verification status
This is a file-level cleanup. A dependency-based dead-code audit and full `npm ci`, typecheck, test, and production-build verification have not been run in this environment. Do not interpret this report as a passing build/test certification.
