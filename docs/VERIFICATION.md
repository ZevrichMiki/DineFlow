# Verification report

Automated checks completed on **12 December 2026 (Asia/Singapore)**, using Windows, Node.js 26.13.1, PostgreSQL 17.7, npm and installed Google Chrome. The deployed Supabase production health check was repeated successfully on **2 December 2026**. These results describe executed checks, not a production certification.

## Unit and PostgreSQL integration tests

`npm test` — **57 passed; zero failed, skipped or cancelled**. The runner created a randomly named temporary PostgreSQL database, applied all six SQL migrations, ran the tests and removed that test database. The development database was preserved. The captured output is `work/test-results.txt` in the working project. Deployment checks additionally cover local/preview/production origins, the production-domain alias, malformed deployment hostnames, Supabase host validation, enforced verified TLS, row-security coverage on all 32 restaurant tables and retained server access.

Coverage includes integer-centavo arithmetic, grant enforcement, checkout input rejection, queue numbering across midnight with outstanding tickets, login/cookies, Origin/CSRF, product creation/editing and historical snapshots, modifier requirements/prices, concurrent checkout retries, customer order-token access, public queue privacy, cash/shift verification and change, signed sandbox webhooks, concurrent last-stock reservations, recipe/modifier deductions, preparation transitions, item readiness, unpaid edits, expiration/cancellation, promotion redemption limits, authorized manual discounts, refund idempotency and correct cash drawer, actual-record reports and CSV/PDF export, private/public Socket.IO resynchronization, stock-adjustment constraints, reviewed-total conflicts, refresh rotation/replay rejection, safe sorting and inventory consumption reports.

## Browser end-to-end tests

`npm run test:e2e` — **nine passed; zero failed, skipped or flaky**. The latest run completed in approximately 2.5 minutes.

1. A customer customized a cheeseburger, submitted a cash order, and retained the ticket. Separate cashier and kitchen browser contexts verified payment, prepared the order and marked it ready. A public queue context displayed only the pickup number. The customer receipt contained the verified status and customization; collection removed the number from the queue.
2. Welcome/menu pages were checked at 1920×1080, 1080×1920, 768×1024 and 390×844. The tests checked visible ordering controls and absence of unwanted document-width overflow, and captured screenshots.
3. Every listed administrator page loaded. The product form created a database product, searched for it, edited its price and displayed the saved price. The dashboard’s actual-data revenue curve rendered.
4. Cashier and kitchen accounts were refused access to administrator account management.
5. All 54 real product photos loaded in Chrome with responsive image sources. Every product has a distinct source photograph, full-photo frames retain the original aspect ratio, and customer photo-credit links remain removed. At 390px, a new Nuggets & Fries Combo accepted Mango Cooler, showed PHP 249.00, and reached checkout with the correct customization. The mobile cart now has a descriptive Review order label.

Browser tests used the seeded **development** database and intentionally retained their explicitly named E2E demonstration orders/products. They did not send real payments or use a physical printer. Machine-readable browser results are in `work/e2e-results.json`; final screenshots are in `outputs/screenshots/`.

## TypeScript and lint

`npm run typecheck` — **passed** for the React client, shared code, Express server, seed and integration tests.

`npm run lint` — **passed** with no errors or warnings for application/shared/test sources.

## Production build and compiled runtime

`npm run build` — **passed**, including client compilation/bundling and server TypeScript emission. Staff/analytics pages are loaded in separate chunks. Vite emits an advisory for the roughly 598 KB main JavaScript chunk (about 189 KB gzip), and Rollup removes two nonessential purity annotations in third-party Zod code. Neither prevented the build. Node/pg also print upstream deprecation notices under Node 26; no test failed because of them.

The compiled Express entry point was started on a separate local port for a runtime smoke check. `/api/health`, `/api/products` and `/api/queue` returned successful database-backed responses. This checks the emitted Node module paths and runtime, while the browser suite checks the Vite application. Docker deployment remains unverified; executed HTTPS preview checks are described below.

## Vercel with Supabase

The linked project is `acme-9e80/dineflow-kiosk`. Both the [production application](https://dineflow-kiosk-six.vercel.app) and [preview application](https://dineflow-kiosk-cekqzs5bw-acme-9e80.vercel.app) were deployed successfully using their separate Supabase databases. Vercel reported `READY` for both environments. Node.js 24 runs the API in `sin1`.

The following deployed checks passed:

- Both environments returned HTTP 200 for database health, the 54-product catalog, settings, frontend bundle, root page and a direct `/kiosk/cart` request. Health reports `databaseProvider: "supabase"`.
- An unknown API endpoint returned 404; a login mutation from an untrusted Origin returned 403.
- Administrator sign-in returned secure HttpOnly/SameSite Strict cookies. The authenticated account request succeeded.
- Preview server-priced cash checkout returned 201. Its unpaid order was cancelled successfully without collecting payment. This verification order remains in preview history. Production checks read the staff order list and created no production orders.
- Logout succeeded and the revoked session was refused with 401.
- Preview `/socket.io/` returned a 101 WebSocket upgrade and the Engine.IO connection greeting. The explicit trailing-slash rewrite was checked on the deployed preview.
- Anonymous requests to Supabase's staff table endpoint were denied in both environments with HTTP 401 and PostgreSQL permission code `42501`.

API workflow checks used `vercel curl` with its automation protection bypass. A separate request without that bypass confirmed public production health with HTTP 200 and the Supabase provider. Preview sign-in protection remains enabled. Captured results are in ignored `work/vercel-smoke/report.json` and `work/vercel-smoke-production/report.json`. Hosted persistent image uploads remain disabled; HTTPS image URLs and bundled assets are supported. Cross-instance immediate broadcasts still require the shared adapter described in [Vercel setup](VERCEL.md).

## Hosted data migration

The Free resources `dineflow-supabase-production` and `dineflow-supabase-preview` were provisioned in Singapore. The account holder accepted Supabase terms and explicitly approved the Vercel build migration and encrypted backups. Temporary prefixed connections were removed after the verified copy, and the previous provider resources were disconnected from this project.

The approved migration ran from Vercel because direct database-port connections from the local computer timed out. It copied all 32 application tables in each environment and matched content checksums after restoring. At snapshot time, each database held 33 products and four staff accounts; production held zero orders and preview held two. Existing staff password hashes and application authentication secrets were preserved.

All four schema migrations were applied. Runtime TLS verifies the certificate chain and hostname using the bundled public Supabase CA. Database checks confirmed RLS on every application table and no restaurant-table privileges for browser roles. AES-256-GCM backups were downloaded, authenticated, and checked locally; backups, key and migration manifests remain in ignored `work/database-switch/`. A source scan found no private configuration values in tracked/unignored source files.

## Database and seed

The database switch applied these four migrations:

- `202611300001_initial`
- `202611300002_invariants`
- `202611300003_refund_drawer_links`
- `202612010001_server_only_data_access`

The original seed executed successfully: 33 catalog products, nine categories, 27 ingredients, supplier/station data, four staff accounts/roles, modifier/product recipes, promotions, 78 fictional historical orders and eight live demonstration orders. Repeat seeding preserves existing operations. Later browser checks added separately named demonstration records; these are not hardcoded dashboard values.

## Dependency audit

`npm audit --json` — **zero known advisories** in the resolved dependency tree at verification time: zero low, moderate, high or critical results. The exact result is in `work/payment-integration/audit-final.json`. Dependencies and transitive compatibility/security overrides are captured in the lockfile. The final check updated the dev-only TypeScript linting dependency minimatch from 11.0.9 to 11.0.12, resolving [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w). ESLint passed after this single-package patch, and the refreshed audit reported zero advisories.

## Verification limits

- Actual PayMongo authentication, method activation, delivered webhooks and live transactions require the legitimate merchant account and credentials. The unit suite uses controlled provider fixtures. Actual PayMongo test checkouts and signed callbacks were separately verified on the public demo; live acquiring remains unverified.
- Browser receipt preview/print layouts were exercised. No physical thermal printer, direct ESC/POS connection or fiscal certification was tested or claimed.
- Docker Compose is provided but Docker was unavailable here; executed database tests used actual portable PostgreSQL 17.7.
- The application is a single-restaurant, single-server implementation. A shared Socket.IO adapter is needed for multiple server instances.
- Core kiosk navigation has English/Filipino selection; staff tools and administrator-provided product content remain English. The supplied food images illustrate categories.
- Reports use the documented business-day order cohort and its current recognized state, rather than a certified accounting or tax ledger.

The source archive excludes runtime secrets, local database files, uploads, dependencies, build caches and test traces. Database data remains in the working project and is recreated from migrations/seeds for a fresh installation.

## Expanded product catalog ? 2 December 2026

The current baseline has 54 products across nine categories, with 52 inventory ingredients. On 3 December, all 162 menu image variants were replaced with real camera photographs from 41 reviewed sources. Combo and family-meal photos show a main dish, as selected by the project owner. The WebP set totals 4,955,802 bytes. Source and derivative photographs were visually reviewed; references can show a different serving or garnish, while menu descriptions retain the complete inclusions and quantities. All 162 files differ from the previous generated assets.

The catalog updater was tested against existing operational fixtures: it preserved staff prices, availability, ingredient stock/reserved amounts, custom recipes, users and historical order items. A second run preserved subsequent staff image/price edits and created no duplicate release. New combo checkout reserved six nuggets, the fries and exactly the selected Mango Cooler ingredients; cancellation released those reservations.

The build reported a newly published ws advisory. A targeted `ws >=8.23.0` override removes the vulnerable nested client dependency. The subsequent npm installation audit reported zero vulnerabilities. See [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) for the patched version.

## Real photograph replacement ? 3 December 2026

All 54 products and their existing source definitions, prices, recipes and database schema were preserved. The importer records the photo author, source page, reusable license, reviewed crop and downloaded-image checksum. One CC0 image has no recorded photographer; its actual Commons uploader is identified explicitly without claiming authorship. The former generation prompt file was removed from the current source tree.

The complete 36-test suite passed, including photo provenance, license links, source-to-product coverage, WebP decoding and derivative checksums. All five Chrome workflows passed; every product photo loaded, the existing mobile/tablet/desktop checks passed, mobile combo checkout retained PHP 249.00, and the credits page displayed 54 source entries without horizontal overflow. Lint and the production build passed. The photo credits page is loaded in its own approximately 27 KB JavaScript chunk.

## Full-frame photograph refresh ? 4 December 2026

The current 54-product catalog uses 36 reviewed real photograph sources. All 162 WebP files retain their downloaded source frames and native aspect ratios, totaling 5,736,190 bytes. The ube cone retains its 640px source resolution; other largest variants are 960px wide. Source-width descriptors prevent requesting an enlarged derivative. No crop, zoom, recoloring or generated content is applied. Prices, recipes, serving descriptions and database schema are unchanged.

Lint, the client/server production build and all 36 unit/integration tests passed. The five Chrome workflows passed, including customer checkout and staff processing, all 54 real photo loads and source credits. Full-frame checks cover welcome/menu banners and menu cards; the mobile product dialog photo occupies the full content width. Screenshots were visually reviewed at 1440?1000, 768?1024 and 390?844, with additional responsive checks at 1920?1080 and 1080?1920. After the final ube-cone and native-width adjustment, the catalog tests, build, lint and relevant responsive/photo browser workflows were rerun. Reports and screenshots are in ignored `work/photo-refresh/` and `outputs/screenshots/photo-refresh/`.

## Restaurant interface refresh ? 4 December 2026

The shared UI uses forest green, terracotta and warm ivory, consistent forms and status colors, plain operational labels, and explicit Add controls. Product badges moved out of the photo frame. All 54 product definitions and 162 real-photo files were preserved. The mobile staff drawer supports an in-panel close button, Escape, focus return and expanded-state announcements. Route changes reset page scroll; photo-credit anchors scroll after the lazy page mounts.

All 36 unit/integration tests passed with the fifth migration. All five Chrome workflows passed, including mobile checkout starting at its heading, source credits, complete food photos, role restrictions, product editing, and customer/cashier/kitchen order processing. Lint, TypeScript checks and the production build passed. An additional browser review captured 46 customer/staff screens at 1440?1000, 768?1024, 390?844 and 360?800 without horizontal overflow or JavaScript errors. Existing workflow checks also cover 1920?1080 and 1080?1920.

Measured contrast for the default palette is 6.07:1 for the primary action, 11.45:1 for Add buttons, and 4.98:1 or better for the eight sampled control/text pairs. These are targeted checks. Keyboard focus and mobile navigation were exercised.

The palette migration was checked separately in an isolated temporary PostgreSQL database. It changed the legacy accent, retained a custom accent, preserved every other restaurant setting, and set the new default for fresh records. Logs, contrast measurements, migration cases and screenshot reports are in ignored `work/ui-refresh/` and `outputs/screenshots/ui-refresh/`.

## Unique photographs and full-photo frames - 6 December 2026

The 54 products now use 54 different reviewed real-photo originals. Twenty-two product image assignments changed; all product definitions, prices, recipes, stock, settings and order data remain unchanged. Menu cards have padded 4:3 frames, and product dialogs have padded full-photo frames. Photographs retain the downloaded frame and aspect ratio, with no crop, zoom, recoloring or generated content. The 162 WebP files total 6,511,474 bytes; the largest is 144,382 bytes. The importer rejects reused source IDs and original checksums and enforces a 160 KB per-image budget.

The photo-credit page, menu/welcome links and product-dialog links were removed. Old photo-credit URLs redirect to the menu. Creator, original source, license and modification notices remain embedded in every WebP and in the publicly bundled image-notices.txt asset, linked by an HTTP image-response header. These notices do not appear in the ordering screens.

Validation: 35 unit/integration checks passed on the first suite run. An oversized image found by the remaining catalog check was recompressed; both catalog checks then passed, covering all 54 originals, 162 decoded WebP variants, native aspect ratios, checksums, unique sources and embedded license metadata. ESLint, TypeScript and the production client/server build passed. All five Chrome workflows passed across the suite and a targeted responsive re-run after the host computer went to sleep. The photo workflow checks every product at 1440px and 390px, verifies credit links are absent, and retains the PHP 249.00 customized combo checkout. Welcome/menu checks cover desktop, portrait kiosk, tablet and phone sizes. Visual review also uncovered hidden category controls at portrait-tablet widths; the responsive category row is now visible there, selected state is announced, and the filter-to-six-pasta-items regression is checked at every viewport. Logs and source-image contact sheets are in ignored work/photo-final/.

## PayMongo integration checks - 12 December 2026

All 57 unit/PostgreSQL integration tests passed with all six migrations in a disposable database. Twenty-one PayMongo cases cover exact amounts and mode, authorization, signatures, durable creation, uncertain results, delayed settlement, reservations, refunds, cash/sandbox bypass prevention, and exclusion of QR Ph from test checkout. Fixtures now reproduce the actual minimal v2 creation response. A failed follow-up read retains the created session identity and can reconcile without another checkout. The insufficient-refund-balance case verifies a failed request, unchanged financial totals and a safe staff error without leaking provider detail.

The nine Chrome workflow contracts passed: five existing customer/staff/responsive/photo workflows and four hosted-payment contracts. Additional checks exercised the actual provider test environment on https://dineflow-kiosk-six.vercel.app. GCash, Maya and card test payments became Paid/Queued before releasing an intercepted browser return, with zero payment-status POSTs before that point. Thus the order settlement came from the signed provider webhook, independently of the redirect.

PayMongo displayed its insufficient-funds card decline and the order stayed pending. A successful test Visa retried the same checkout; the provider recorded one successful payment. A phone-sized cancellation returned to the saved pending order, reused its original checkout and passed the horizontal-overflow check. Public API health returned HTTP 200 with Supabase and paymongo_test; an unsigned webhook returned HTTP 401. The deployed client bundle contained neither the merchant secret nor webhook signing secret. Desktop confirmation and mobile cancellation screenshots were visually reviewed.

A full GCash test refund completed and the order became Refunded. Maya and card refunds were rejected by PayMongo with available_balance_insufficient; their failed requests retained zero refunded balances. Those two refund completions are not verified. The server maps this provider condition to REFUND_BALANCE_INSUFFICIENT instead of telling staff to choose another payment method. No real funds were collected, refunded or added.

ESLint, TypeScript and the production client/server build passed. The existing large-client-chunk warning remains. Source, fixture and provider evidence is stored locally under ignored work/payment-integration/, work/test-results.txt, work/e2e-results.json and outputs/screenshots/paymongo-actual/. The earlier preview database pause was resolved by resuming the same Supabase resource; no reset or data copy was performed. Main is deployed on the existing public demo domain, with no new hosting project or Vercel protection change.

A pre-fix unpaid preview fixture has an unresolved provider session ID and remains held for review in the separate preview database. This is recorded in ignored task state; it was not paid and does not affect the public production database.
