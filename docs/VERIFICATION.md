# Verification report

Verified locally on **1 December 2026 (Asia/Singapore)**, using Windows, Node.js 26.13.1, PostgreSQL 17.7, npm and installed Google Chrome. These results describe executed checks, not a production certification.

## Unit and PostgreSQL integration tests

`npm test` — **24 passed; zero failed, skipped or cancelled**. The runner created a randomly named temporary PostgreSQL database, applied the committed migrations, ran the tests and removed that test database. The development database was preserved. The captured output is `work/test-results.txt` in the working project.

Coverage includes integer-centavo arithmetic, grant enforcement, checkout input rejection, queue numbering across midnight with outstanding tickets, login/cookies, Origin/CSRF, product creation/editing and historical snapshots, modifier requirements/prices, concurrent checkout retries, customer order-token access, public queue privacy, cash/shift verification and change, signed sandbox webhooks, concurrent last-stock reservations, recipe/modifier deductions, preparation transitions, item readiness, unpaid edits, expiration/cancellation, promotion redemption limits, authorized manual discounts, refund idempotency and correct cash drawer, actual-record reports and CSV/PDF export, private/public Socket.IO resynchronization, stock-adjustment constraints, reviewed-total conflicts, refresh rotation/replay rejection, safe sorting and inventory consumption reports.

## Browser end-to-end tests

`npm run test:e2e` — **four passed; zero failed, skipped or flaky**. Final run completed in approximately 84 seconds.

1. A customer customized a cheeseburger, submitted a cash order, and retained the ticket. Separate cashier and kitchen browser contexts verified payment, prepared the order and marked it ready. A public queue context displayed only the pickup number. The customer receipt contained the verified status and customization; collection removed the number from the queue.
2. Welcome/menu pages were checked at 1920×1080, 1080×1920, 768×1024 and 390×844. The tests checked visible ordering controls and absence of unwanted document-width overflow, and captured screenshots.
3. Every listed administrator page loaded. The product form created a database product, searched for it, edited its price and displayed the saved price. The dashboard’s actual-data revenue curve rendered.
4. Cashier and kitchen accounts were refused access to administrator account management.

Browser tests used the seeded **development** database and intentionally retained their explicitly named E2E demonstration orders/products. They did not send real payments or use a physical printer. Machine-readable browser results are in `work/e2e-results.json`; final screenshots are in `outputs/screenshots/`.

## TypeScript and lint

`npm run typecheck` — **passed** for the React client, shared code, Express server, seed and integration tests.

`npm run lint` — **passed** with no errors or warnings for application/shared/test sources.

## Production build and compiled runtime

`npm run build` — **passed**, including client compilation/bundling and server TypeScript emission. Staff/analytics pages are loaded in separate chunks. Vite emits an advisory for the roughly 598 KB main JavaScript chunk (about 189 KB gzip), and Rollup removes two nonessential purity annotations in third-party Zod code. Neither prevented the build. Node/pg also print upstream deprecation notices under Node 26; no test failed because of them.

The compiled Express entry point was started on a separate local port for a runtime smoke check. `/api/health`, `/api/products` and `/api/queue` returned successful database-backed responses. This checks the emitted Node module paths and runtime, while the browser suite checks the Vite application. It does not certify a public HTTPS deployment or Docker deployment.

## Database and seed

Prisma migration status — **database schema up to date**, with all three committed migrations applied:

- `202611300001_initial`
- `202611300002_invariants`
- `202611300003_refund_drawer_links`

The initial seed executed successfully: 33 catalog products, nine categories, 27 ingredients, supplier/station data, four staff accounts/roles, modifier/product recipes, promotions, 78 fictional historical orders and eight live demonstration orders. Repeat seeding preserves existing operations. Later browser checks added separately named demonstration records; these are not hardcoded dashboard values.

## Dependency audit

`npm audit --json` — **zero known advisories** in the resolved dependency tree at verification time: zero low, moderate, high or critical results. The exact result is in `work/audit-final.json`. Dependencies and transitive compatibility/security overrides are captured in the lockfile.

## Verification limits

- Real GCash, Maya, card acquiring and live electronic refunds require legitimate merchant/provider integration. Current electronic events are clearly labeled sandbox events.
- Browser receipt preview/print layouts were exercised. No physical thermal printer, direct ESC/POS connection or fiscal certification was tested or claimed.
- Docker Compose is provided but Docker was unavailable here; executed database tests used actual portable PostgreSQL 17.7.
- The application is a single-restaurant, single-server implementation. A shared Socket.IO adapter is needed for multiple server instances.
- Core kiosk navigation has English/Filipino selection; staff tools and administrator-provided product content remain English. The supplied food images illustrate categories.
- Reports use the documented business-day order cohort and its current recognized state, rather than a certified accounting or tax ledger.

The source archive excludes runtime secrets, local database files, uploads, dependencies, build caches and test traces. Database data remains in the working project and is recreated from migrations/seeds for a fresh installation.
