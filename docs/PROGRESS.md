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

Local application as explicitly requested; no cloud publication. Philippine Peso, Asia/Manila business-day boundaries, integer centavos. Cash awaits cashier verification; electronic payments use an explicit server-controlled sandbox. Recipes reserve at checkout and consume exactly once when preparation starts. Unpaid orders expire after 15 minutes. Never restore consumed stock automatically. Production payment providers and physical printer bridges require external integration.

Final local verification on 1 December 2026: 24 automated unit/integration tests, four browser tests, TypeScript checks, ESLint and the production client/server build passed. Three committed migrations are applied. npm audit reported zero advisories. See VERIFICATION.md for evidence and limits.
