# DineFlow implementation checklist

- [x] Inspect workspace; preserve existing files (empty project).
- [x] Select React/Vite + Express + Prisma/PostgreSQL architecture.
- [x] Phase 1: Schema, migrations, seed, local environment.
- [x] Phase 2: API, validation, cookie authentication, permissions.
- [x] Phase 3: Kiosk, modifiers, cart, checkout, receipts.
- [x] Phase 4: POS, cash, sandbox payments, shifts.
- [x] Phase 5: Kitchen stations and public real-time queue.
- [x] Phase 6: Administrator navigation and live dashboard.
- [x] Phase 7: Inventory, recipes, promotions, staff, settings.
- [x] Phase 8: Actual-record analytics and CSV/PDF reports.
- [x] Phase 9: Responsive styling, accessibility, browser verification.
- [x] Phase 10: Automated tests, lint, build, diagrams, startup guide.

## Significant defaults

Local development uses PostgreSQL on loopback. Vercel production and preview now use separate free Supabase databases in Singapore. Philippine Peso, Asia/Manila business-day boundaries, integer centavos. Cash awaits cashier verification; preview electronic payments use an explicit server-controlled sandbox and production electronic payments are disabled. Recipes reserve at checkout and consume exactly once when preparation starts. Unpaid orders expire after 15 minutes. Never restore consumed stock automatically. Production payment providers and physical printer bridges require external integration.

Supabase compatibility verification on 1 December 2026: 32 automated unit/integration tests, TypeScript checks, ESLint and the production client/server build passed. Both hosted databases received all four SQL migrations, and all 32 application tables were copied and checksummed. Deployed preview checkout, cancellation, staff sessions and WebSocket checks passed; production sign-in and read checks passed without creating production orders. Public production health was rechecked on 2 December 2026. Four browser tests passed in the previous verification. The cloud dependency audit reported zero advisories. See VERIFICATION.md for evidence and limits, and VERCEL.md for hosting configuration.

- [x] Provision separate free Supabase production/preview resources in Singapore.
- [x] Configure transaction/session pooler support and server-only table permissions.
- [x] Prepare data-copy checksums and encrypted-backup tooling.
- [x] Complete the approved data migration and switch Vercel environment variables.
- [x] Redeploy and verify the application against Supabase.

## Product catalog update ? 2 December 2026

- [x] Expand the baseline menu from 33 to 54 products, with six per category.
- [x] Generate and review 54 individual product photographs, including exact combo and sharing-meal contents.
- [x] Bundle 320px, 640px and 960px WebP variants with responsive image loading.
- [x] Correct starter product/modifier recipes and add 25 missing ingredients without resetting existing stock, staff prices or order snapshots.
- [x] Verify release idempotency and new combo reservations; 36 unit/integration tests passed.
- [x] Pass five Chrome workflows, including all product images and a mobile drink combo.
- [x] Apply the ws security patch; npm audit reports zero vulnerabilities.

## Real product photographs ? 3 December 2026

- [x] Preserve all 54 products, their prices, recipes and serving descriptions.
- [x] Replace all 162 generated-image variants with reviewed real photographs.
- [x] Use one main-dish photograph for combos and family meals, as requested.
- [x] Record source authors, reusable licenses and source checksums for 41 real photographs.
- [x] Add public photo attribution links and remove the retired generation-prompt file.
- [x] Pass 36 unit/integration checks, five Chrome workflows, lint and the production build for the real-photo update.

## Full-frame photo refresh ? 4 December 2026

- [x] Preserve the complete 54-product catalog and existing database records.
- [x] Replace weak pictures with reviewed real camera photographs; use 36 licensed source photos, with main dishes for bundles.
- [x] Remove all per-product crops and retain native image proportions without upscaling.
- [x] Remove banner zoom/rotation and show a large complete photo in the mobile product dialog.
- [x] Verify source coverage, derivative dimensions and all 54 browser-loaded photos; retain public attribution.

## Restaurant UI refresh ? 4 December 2026

- [x] Apply a shared forest, terracotta and ivory palette to customer and staff screens.
- [x] Improve typography, control contrast, forms, menu cards and status labels.
- [x] Keep real product photos fully visible and preserve all 54 products.
- [x] Improve mobile staff navigation, search clearing, checkout scroll and photo-credit anchors.
- [x] Adopt the starter accent through a guarded migration while preserving custom settings.
- [x] Verify 36 tests, five Chrome workflows and 46 responsive screen captures.

## Product image cleanup - 6 December 2026

- [x] Give all 54 products separate real-photo originals; replace 22 image assignments.
- [x] Add padded 4:3 menu frames and complete-photo dialog rendering.
- [x] Remove the photo-credit page and customer links; retain required license notices inside the image files and bundled assets.
- [x] Preserve product names, prices, recipes, settings, inventory and order data.
- [x] Pass catalog-image checks, lint, TypeScript, production build and all five Chrome workflows, including desktop/mobile loads for all 54 product images.
- [x] Restore category selection in portrait-tablet layouts and verify selected-state announcements.


## PayMongo integration - 11 December 2026

- [x] Add hosted checkout for GCash, Maya, cards and QR Ph using server-only credentials.
- [x] Preserve stock reservations, server prices, ownership, CSRF and separate test/live state.
- [x] Verify signed settlement, safe expiry, ambiguous request recovery and confirmed refunds.
- [x] Prevent cash and sandbox controls from approving a hosted online payment.
- [x] Add customer/staff payment controls, private environment configuration and connection helper documentation.
- [x] Pass 55 local unit/integration tests, nine Chrome workflows, ESLint, TypeScript and the production build.
- [x] Validate merchant TEST authentication, register the test webhook and save branch-only Vercel preview credentials.
- [ ] Resume the Suspended Supabase preview resource and deploy the test build.
- [ ] Obtain approval for public test webhook access while preserving staff login.
- [ ] Verify actual PayMongo test success, cancellation, decline and refund flows for enabled methods.
- [ ] Configure approved live merchant credentials and verify live acceptance before production activation.

The integration is committed and pushed on feature/paymongo-payments. Production main remains unchanged. Supabase preview is Suspended, so the first preview build failed before deployment. Webhook access also awaits explicit approval; Vercel protection remains enabled. QR Ph is blocked in test mode because provider-generated QR codes can accept real funds when scanned.
