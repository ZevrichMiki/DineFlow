# DineFlow — Smart Restaurant Kiosk System

A working restaurant platform for a fictional Filipino fast-food restaurant. React ordering, cashier POS, kitchen stations, a public queue, menu administration, ingredient recipes, promotions, staff permissions, shifts, receipts, and analytics share an Express API and PostgreSQL database. This is an academic / portfolio application with real persistence and transactional business logic. The deployed demo uses PayMongo Test Mode for GCash, Maya and cards, with actual hosted checkout and signed provider callbacks. No real funds move in this mode. The local sandbox remains available. Printer hardware requires an external bridge.

## Quick start

Use Node.js **24 LTS or newer**, npm, and PostgreSQL 17. The implementation was verified on Windows with Node 26.13.1. Run commands from the project root.

```sh
npm ci
npm run setup:local
npm run db:generate
```

Choose one PostgreSQL option. A portable development PostgreSQL runtime is included as a development dependency and does not install a Windows service:

```sh
# Terminal 1 — keep running
npm run db:local
```

Or set `POSTGRES_PASSWORD` in `.env`, update `DATABASE_URL` to use the same password, and use Docker:

```sh
docker compose up -d postgres
```

Then initialize the database and start the app:

```sh
# Terminal 2
npm run db:migrate
npm run db:seed
npm run dev
```

Open **http://127.0.0.1:5173**. The API listens on **http://127.0.0.1:4000**. Use the same hostname consistently; `localhost` and `127.0.0.1` are different origins for cookies and CSRF checks. Ctrl+C stops each process. Portable PostgreSQL data persists in `work/postgres`; never remove that directory to troubleshoot a populated restaurant.

`setup:local` creates `.env` once, with independently generated JWT and webhook secrets. It preserves an existing `.env`. The portable database has an explicitly development-only password and binds to loopback. Use independently managed database credentials for deployment.

## Development accounts

The default seed password is **`DineFlow2026!`**, configurable through `SEED_PASSWORD` before the first seed. Existing users and operational records are preserved by repeat seeding; changing `SEED_PASSWORD` does not silently reset an existing account.

| Email                  | Role          | Workspace  |
| ---------------------- | ------------- | ---------- |
| admin@dineflow.local   | Administrator | `/admin`   |
| manager@dineflow.local | Manager       | `/admin`   |
| cashier@dineflow.local | Cashier       | `/cashier` |
| kitchen@dineflow.local | Kitchen staff | `/kitchen` |

Customers do not register. Administrators have full permissions. Managers can manage operations, menu, inventory, promotions, reports, payment approvals, refunds, and shifts. Cashiers can create/edit unpaid orders, receive payments, print receipts, collect ready orders, and reconcile shifts. Kitchen staff can read kitchen tickets and advance preparation. All grants are checked on the backend. The user and restaurant configuration screens require an administrator.

## Try the interconnected workflow

1. Open the kiosk in a customer browser session. Start an order, choose dining, customize a product, add items, review, and check out with cash. The server reserves ingredients and assigns a unique business-day queue number.
2. Sign in as cashier in a separate browser profile. The seed opens a demonstration cashier shift. Otherwise use **My shifts → Open shift** before accepting cash. Open the pending order, enter the cash received, and confirm receipt. Insufficient amounts are rejected and change is calculated in integer centavos.
3. Sign in as kitchen staff. The verified paid order appears automatically. Start preparation, mark individual items ready if useful, then mark the complete order ready. Starting preparation consumes the reserved recipe quantities exactly once.
4. Keep `/queue` open in a public session. Only queue numbers and preparation statuses are exposed. The number moves to pickup without a refresh. Confirm collection in the kitchen or POS to complete the order.
5. View/print the customer or cashier receipt. Review the administrator dashboard, inventory movements, reports, and audit log to see the corresponding records.

With `PAYMENT_MODE=sandbox`, use **GCash / Maya / Card** to test the demonstration flow. Those choices create pending **sandbox** intents. In POS, open the order and select **Review sandbox payment → Verify sandbox success** or simulate a decline. These staff controls generate a timestamped, signed server-side test provider event. A customer cannot verify payment by entering a reference. No real funds, card details, PINs, or CVVs are collected.

For actual GCash, Maya, card and QR Ph acceptance, connect a PayMongo merchant account using [PAYMENTS.md](docs/PAYMENTS.md). `paymongo_test` uses the real provider test API; `paymongo_live` requires approved live merchant keys and a verified webhook. Payment links, signatures, amounts, retries, inventory holds and provider-confirmed refunds are handled server-side. The public demo is connected in test mode; GCash, Maya and card successes, signed webhooks, card decline/retry, mobile cancellation and a GCash test refund were verified. Maya/card refund completion is limited by the current provider payout balance. Live collection remains unverified and requires approved live merchant credentials.

## Implemented features

- Kiosk welcome, English / Filipino core navigation labels, dining choice, database categories, search, food images, allergen information, required/optional modifier bounds, quantity controls, preparation instructions, persistent cart, item editing, cancellation confirmation, recommendations, coupon review, server quotes, safe checkout retry, queue tickets, and receipt preview.
- Cashier order tabs, live updates, walk-in ordering using the same catalog, unpaid-order editing, cash/change, explicit sandbox verification, permission-controlled manual discounts, cancellation/refund audit trails, receipts, transaction history, and shift opening/reconciliation.
- Kitchen tickets with quantities, snapshots of customizations, notes, elapsed time, configurable timing thresholds, stations, item readiness, status transitions, and optional user-enabled sound.
- Public queue with preparation/pickup columns, real-time resynchronization, optional sound, full screen, branding and business-timezone clock. Public endpoints and sockets do not expose private order or financial data.
- Administrator CRUD forms for products, categories, modifier groups/options, kitchen stations, suppliers, ingredients, promotions, staff and kiosks; uploaded image normalization; recipe editors for products and modifier options; availability/archiving; configurable recommendations; activity log; branding and operational settings.
- Inventory reservations, stock-in/out, counted-balance adjustments, wastage, consumption records, low-stock indicators, valuation, and automatic catalog availability. Stock balances cannot be reduced below active reservations.
- Actual-record sales KPIs, revenue/order charts by hour/day/week/month, categories, methods, dining modes, product rankings, date ranges, transactions, CSV/PDF exports and print layouts. No synthetic chart values are served by the API. The initial historical records are explicitly fictional seeded database rows.

## Interface

The kiosk and staff tools share a forest-green, terracotta and warm-ivory palette. Inter is used for controls and operational data; system serif type is reserved for customer-facing display headings. The [shared UI theme](client/src/ui-theme.css) contains the design tokens and component styles. Existing real food photos retain their full frames, menu cards have explicit Add controls, and staff navigation supports mobile drawers and keyboard dismissal.

Restaurant accent colors remain editable in Settings. The palette migration changes only the original orange starter accent to terracotta; a saved custom color is preserved. New routes open at the top of their page. Each of the 54 products now has a different real photograph displayed in full; photo-credit links have been removed from the customer screens. Required image license notices are bundled with the assets; see [ASSETS.md](docs/ASSETS.md).

## Technical stack and structure

React 19, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide, React Router, TanStack Query, Recharts; Node/Express 5, Socket.IO, Zod 4, Prisma 7 with the PostgreSQL driver adapter; PostgreSQL; bcrypt-compatible hashing through `bcryptjs`; signed JWTs, HttpOnly cookies and rotating refresh sessions. Versions are pinned in `package-lock.json`, including advisory-related transitive overrides.

```text
client/src/
  components/       Accessible dialogs, receipts, shared interface elements
  layouts/          Permission gates and staff workspaces
  pages/kiosk/      Welcome, ordering, customization, cart, checkout, confirmation
  pages/admin/      Actual-record dashboard and management forms
  pages/Operations.tsx  POS, payments, shifts, KDS and public queue
  services/         API client and session refresh
  stores/           Cart, dining/language choices, authentication and real-time cache
server/
  prisma/           Relational schema, committed SQL migrations, idempotent seed
  src/              REST API, services, authentication, transactions and sockets
shared/             Validation, monetary calculations, permissions and lifecycle rules
tests/              Unit, isolated PostgreSQL integration, and Playwright browser tests
scripts/            Local PostgreSQL, environment setup, test runner and asset utilities
docs/               Architecture, schema/ERD, API, workflow diagrams and verification
```

## Configuration

Copy `.env.example` or run `npm run setup:local`. Never commit `.env`.

| Variable                   | Purpose                                                                     |
| -------------------------- | --------------------------------------------------------------------------- |
| `DATABASE_URL`             | PostgreSQL connection; defaults to local port 54329 after setup             |
| `DIRECT_URL`               | Supabase session pooler on port 5432 for migrations; optional locally       |
| `DATABASE_PROVIDER`        | `supabase` when hosted, `postgresql` for local development                  |
| `DATABASE_POOL_MAX`        | Maximum driver connections per process; hosted value `2`, local default `5` |
| `JWT_SECRET`               | Independently generated secret, at least 48 characters                      |
| `PAYMENT_WEBHOOK_SECRET`   | Separate HMAC secret, at least 48 characters                                |
| `APP_ORIGIN`               | Exact browser origin, including protocol/port                               |
| `BUSINESS_TIMEZONE`        | Business day and queue numbering, default `Asia/Manila`                     |
| `PORT`                     | API port, default 4000                                                      |
| `PAYMENT_MODE`             | `disabled`, `sandbox`, `paymongo_test` or `paymongo_live`; see PAYMENTS.md  |
| `PAYMONGO_SECRET_KEY`      | Server secret matching the selected test/live mode                          |
| `PAYMONGO_WEBHOOK_SECRET`  | Signing secret for the matching merchant webhook                            |
| `PAYMONGO_ENABLED_METHODS` | Merchant-approved subset of `GCASH,MAYA,CARD,QRPH`                          |
| `SEED_PASSWORD`            | Initial staff password, minimum 12 characters                               |
| `SEED_DEMO_DATA`           | `true` adds 78 historical and eight live demo orders                        |
| `NODE_ENV`                 | `development`, `test`, or `production`                                      |

Restaurant settings control name, tagline, logo URL, accent color, currency, address/contact, configured tax rate, receipt width, prep thresholds, reservation lifetime and kiosk inactivity. Tax is off by default. Enabling it requires an explicit verified-business-configuration acknowledgement. Currency changes are allowed before the first order to prevent mixed-currency reporting. No regulated discount or jurisdiction-specific fiscal compliance is assumed.

Inventory quantities are integers in their configured unit. Choose grams/milliliters for sub-kilogram/sub-liter recipes; the system does not silently convert units. Costs and all financial values are integer centavos (minor currency units). Percentage values and tax use basis points: 1000 means 10%.

## Database and migrations

```sh
npm run db:generate
npm run db:migrate
npm run db:seed
```

`db:migrate` applies committed migrations without resetting data. For a future schema change, generate and review a new migration rather than editing an applied one. The SQL migrations include nonnegative stock checks, reservation bounds, monetary invariants, lifecycle constraints, unique day/queue and checkout/provider identifiers, and one-open-shift constraints.

The seed provides 54 menu products, nine categories, 52 ingredients, four staff roles, supplier/station data, recipes, modifier recipes, promotions, and optional history. Historical opening inventory is the baseline **after** the seeded historical sales; live demonstration orders use the normal reservation/payment/preparation services. Every product uses a real food photograph with responsive WebP variants, its original aspect ratio, full-image display and bundled image license notices. Combo and family-meal photos show the main dish. The catalog release upgrades the original starter recipes, adds 21 products, and preserves staff prices, existing stock, custom recipes and order snapshots. Repeated seeding and deployments preserve operational data. Production seeding refuses the documented default password and demonstration sales.

See [database schema and generated ERD](docs/SCHEMA.md), [architecture and workflow diagrams](docs/ARCHITECTURE.md), and [API contract](docs/API.md).

## Tests and production build

```sh
npm run typecheck
npm run lint
npm test
# With the dev servers and seeded development database running:
npm run test:e2e
npm run build
```

`npm test` creates a randomly named temporary database on the configured PostgreSQL server, applies every committed migration, runs the unit/integration tests, and drops only that named test database afterward. It requires database creation privileges and refuses `NODE_ENV=production`. It does not clear the development database. Test output is saved under `work/`.

Playwright uses installed Google Chrome, separate browser contexts for each role, and the local development app. It adds explicitly marked development orders/products to that database. Do not point the browser suite at real restaurant operations. Screenshots are generated under `outputs/screenshots/`; failed traces remain under `work/`. See [verification](docs/VERIFICATION.md) for the executed results and any remaining limits.

The production build compiles the client and Express server into `dist/`. To run it:

```sh
# Configure a production PostgreSQL database, HTTPS origin and generated secrets first.
npm run db:migrate
npm run build
npm start
```

Set `NODE_ENV=production` in the deployment environment. Serve HTTPS through a reverse proxy to the loopback API, forward `/socket.io/` with WebSocket support, and use the same public origin for the client/API. Express serves the built frontend and its SPA routes in production. Persist and back up PostgreSQL and the `uploads/` directory. Run one expiry worker per application process; its transactional lock makes concurrent expiry attempts idempotent. Multiple application instances need a shared Socket.IO adapter for cross-instance broadcasting; this repository runs as one application instance. Configure health monitoring using `/api/health`.

For Vercel with Supabase PostgreSQL, deploy the repository root using `vercel.json` and the serverless entry in `api/index.ts`. See [Supabase/Vercel setup and runtime limits](docs/VERCEL.md) for the separate hosted production/preview databases, transaction/session poolers, environment variables, deployment commands, and upload/real-time behavior. Staff authentication and permissions remain in the Express API. The database access migration prevents Supabase browser roles from reading restaurant tables directly.

## Application routes

| Area           | Routes                                                                                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Public         | `/`, `/kiosk`, `/kiosk/cart`, `/kiosk/checkout`, `/kiosk/confirmation`, `/queue`, `/login`                                                                                                                                                                                     |
| Cashier        | `/cashier`, `/cashier/orders`, `/cashier/transactions`, `/cashier/shifts`                                                                                                                                                                                                      |
| Kitchen        | `/kitchen`, `/kitchen/history`                                                                                                                                                                                                                                                 |
| Administration | `/admin`, `/admin/orders`, `/admin/menu`, `/admin/categories`, `/admin/modifiers`, `/admin/inventory`, `/admin/recipes`, `/admin/suppliers`, `/admin/promotions`, `/admin/payments`, `/admin/reports`, `/admin/users`, `/admin/kiosks`, `/admin/audit-logs`, `/admin/settings` |

## Security and business rules

Access JWTs expire after 15 minutes. Refresh sessions expire after seven days, rotate opaque refresh tokens, and are invalidated on account/password changes. Cookies are HttpOnly and SameSite Strict; production cookies also require HTTPS. Mutations check the configured Origin; protected mutations additionally require the session CSRF header. Login, API and checkout limits, Helmet, explicit CORS, Zod validation, Prisma parameterized queries, upload size/pixel limits, raster re-encoding, and sanitized production errors are enabled.

Critical operations run in PostgreSQL transactions under a database advisory lock. The lock intentionally serializes financial/inventory writes for this single-restaurant implementation. A unique checkout key is tied to a request hash and an unguessable customer receipt token. Repeated requests return the existing order; changed payloads conflict. A reviewed total mismatch is rejected. Public receipt retrieval requires the per-order bearer token; staff access requires permission.

Daily queue counters also skip numbers still assigned to active tickets from a previous business day. This prevents ambiguous pickup numbers across midnight without automatically completing or resetting paid orders.

Cash orders stay pending until a cashier verifies payment. Reservations last 15 minutes by default and release on unpaid cancellation, failure or expiry. Paid reservations do not expire. Starting preparation changes reservations to consumed and writes stock movements exactly once. Cancellation/refunds do not replenish consumed ingredients. Ready orders must be collected/completed before a customer-return refund; managers can cancel queued/preparing paid orders and then refund the balance. Completed and cancelled transactions cannot be deleted through the app.

Cash refunds require the approving staff member to open their own shift and confirm that cash has been returned. The refund reduces that drawer’s expected balance, independently of the original collection shift. POS refund retries keep the same idempotency key until their outcome is known. Registered kiosks can be launched from the Kiosks table; the terminal identifier is retained locally and validated during checkout.

## Integration limits

- **Payments:** the hosted PayMongo integration requires a verified merchant account, enabled methods and matching server/webhook credentials. The current public demo accepts test payments and cash recording; PayMongo live collection is not activated. Test-mode verification does not prove live merchant activation. QR Ph is excluded from test checkout because scanning a test QR can move real funds. Refunds require sufficient provider balance and update totals only after confirmation. See [PAYMENTS.md](docs/PAYMENTS.md) for method-specific limits, connection, recovery and expiry-worker behavior.
- **Printing:** 58/80 mm browser layouts, preview and reprint are implemented. Select a matching printer/paper profile in the browser/OS. No direct USB, serial, ESC/POS or network printer communication is claimed. Hardware, drivers and a secured bridge must be integrated and tested separately.
- **Receipts/tax:** demonstration receipts and configurable arithmetic are not BIR/fiscal certification. Verify business requirements before enabling tax or implementing regulated discounts.
- **Language/content:** core kiosk navigation supports English/Filipino. Product names/descriptions and staff tools use administrator-provided English content; food photos are illustrative category assets, not guarantees of a specific dish’s appearance.
- **Offline:** the cart persists locally, but checkout and restaurant state require the database/API. Reconnection triggers authoritative refetches; the app does not accept orders offline.
- **Scale:** one application process and one restaurant; no franchise tenancy, delivery, accounting integration or multi-instance socket adapter is included.

## Troubleshooting

- **Connection refused / empty menu:** keep PostgreSQL and both dev servers running; check `/api/health`, `DATABASE_URL`, and migration output. Run `db:migrate` after pulling schema changes. Do not reset the database.
- **Origin / session verification error:** use exactly the URL in `APP_ORIGIN`, refresh, and sign in again. Configure HTTPS and secure cookies together for production.
- **Cash payment refused:** open a cashier shift, check that the reservation has not expired, and enter at least the payable amount. An expired order must be recreated.
- **Stock movement refused:** counted stock cannot fall below reserved quantities. Resolve eligible unpaid orders or receive more stock; never force a negative balance.
- **Windows native tooling denied:** run npm/Node commands in a normal terminal with the project directory selected. Some restricted execution environments prevent native subprocesses or `os.userInfo`; the application does not need administrator-installed services.
- **Port already in use:** stop only the process you started for this app; avoid terminating unrelated applications. Keep Vite proxy and `APP_ORIGIN` consistent if changing ports.
- **Images missing:** bundled local images include a local SVG fallback. Upload validated JPEG/PNG/WebP files through Menu management. See [asset attribution](docs/ASSETS.md).
