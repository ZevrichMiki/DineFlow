# Vercel deployment

The repository root contains both the Vite client and Express API. Deploy the root directory as one Vercel project. `vercel.json` builds the client into `dist/client`, sends `/api/*` and `/socket.io/*` to `api/index.ts`, and serves `index.html` for client-side routes. The API entry exports an HTTP server; Vercel owns its listener and lifetime. Node.js 24 is selected in `package.json`.

## Linked resources

The linked project is `dineflow-kiosk` in the signed-in account's `acme-9e80` scope. Local project IDs live in the ignored `.vercel/project.json`. The GitHub repository is connected; subsequent pushes to its production branch can trigger Vercel deployments.

Two Supabase resources use the explicitly selected **Free** plan and Singapore region:

| Environment | Resource                       | Payment configuration                                                  |
| ----------- | ------------------------------ | ---------------------------------------------------------------------- |
| Production  | `dineflow-supabase-production` | `paymongo_test`: cash recording plus hosted GCash, Maya and card demos |
| Preview     | `dineflow-supabase-preview`    | `sandbox`: simulated electronic payments only                          |

Each environment has its own database and independent authentication/webhook secrets. The provider change preserved these application secrets and the staff credentials. Local development retains its existing PostgreSQL database and `.env` configuration. The original database switch applied four SQL migrations; later interface releases add the palette migration described below. Existing records were copied and checksummed across all 32 application tables.

The Supabase migration and deployments are complete. The [production application](https://dineflow-kiosk-six.vercel.app) is publicly accessible; the [preview application](https://dineflow-kiosk-cekqzs5bw-acme-9e80.vercel.app) uses Vercel sign-in protection. The previous provider resources were disconnected from the project and retained for rollback. Encrypted backups and their separate key are saved under ignored `work/database-switch/`.

## Environment variables

Use the Supabase **transaction pooler on port 6543** for `DATABASE_URL`. Use the **session pooler on port 5432** for `DIRECT_URL`; it supports Prisma migrations over IPv4 without purchasing a direct-connection IPv4 add-on. `DATABASE_URL_UNPOOLED` remains a compatibility alias for the migration connection. The Supabase integration also supplies `POSTGRES_*` and `SUPABASE_*` aliases.

Set `DATABASE_PROVIDER=supabase` and `DATABASE_POOL_MAX=2` in both Vercel environments. Startup rejects a non-Supabase database hostname when this provider is selected. Both connection URLs use verified TLS. Prisma reads `DIRECT_URL` for migrations; the running API uses `DATABASE_URL`.

The public Supabase CA is bundled in `server/certs/supabase-ca.crt` and included in the Vercel function. The runtime verifies the certificate chain and hostname; Prisma Migrate uses its strict certificate option with the same trust anchor. Certificate provenance and fingerprint are documented beside that file.

Configure these application variables separately for **production and preview**, using `npx vercel env add NAME --environment production` or `--environment preview`:

| Variable                 | Value                                                                     |
| ------------------------ | ------------------------------------------------------------------------- |
| `NODE_ENV`               | `production` for both hosted environments                                 |
| `DATABASE_PROVIDER`      | `supabase`                                                                |
| `DATABASE_URL`           | Private Supabase transaction-pooler URL, port 6543                        |
| `DIRECT_URL`             | Private Supabase session-pooler URL, port 5432                            |
| `DATABASE_POOL_MAX`      | `2`                                                                       |
| `JWT_SECRET`             | Independently generated secret of at least 48 characters; store as Secret |
| `PAYMENT_WEBHOOK_SECRET` | A different independently generated secret; store as Secret               |
| `BUSINESS_TIMEZONE`      | `Asia/Manila`                                                             |
| `PAYMENT_MODE`           | See the resource table above                                              |
| `SEED_DEMO_DATA`         | `false`                                                                   |

Keep Vercel system environment variables enabled. The API derives its HTTPS origin from `VERCEL_URL`, trusts the platform-provided `VERCEL_BRANCH_URL` alias, and allows `VERCEL_PROJECT_PRODUCTION_URL` on production deployments. An explicitly configured HTTPS `APP_ORIGIN` can allow a custom domain. `APP_ORIGIN` is not needed for ordinary Vercel preview URLs. Do not set server credentials as `VITE_*` variables: Vite exposes those to the browser.

The bootstrap account password is saved as `SEED_PASSWORD` in the ignored `.env.vercel.production.local` and `.env.vercel.preview.local` files on the setup computer. It is not uploaded as a runtime environment variable. Staff emails are `admin@dineflow.local`, `manager@dineflow.local`, `cashier@dineflow.local`, and `kitchen@dineflow.local`; each environment initially uses its own generated bootstrap password. Change staff passwords in account management after signing in. Do not share or commit these private files.

Supabase hosts PostgreSQL; staff login and permissions continue to use the Express API and its cookie sessions. No Supabase browser SDK is needed for the database switch. The fourth migration enables row security on all restaurant tables and revokes `anon`/`authenticated` table privileges. It also revokes default client-role table and sequence grants. Browser clients use the restaurant API; private database and service-role keys stay on the server.

## Preview deployment

```sh
npx vercel link --yes --project dineflow-kiosk
npx vercel --environment preview
```

The second command explicitly deploys a preview. Vercel CLI can assign a project's first deployment to production when the environment is omitted, so keep the explicit environment flag. Production-only variables do not apply to preview deployments, which is why both targets are configured. Environment changes apply to subsequent deployments.

The `.gitignore` and `.vercelignore` exclude private environment files, dependencies, local PostgreSQL data, uploads, generated deliverables, and test artifacts. Vercel installs dependencies from `package-lock.json`, regenerates Prisma Client, applies pending SQL migrations, checks the versioned catalog release, and runs the production build.

Review future SQL migrations before deploying compatible code. `build:vercel` runs `db:migrate` against the environment-specific direct connection, then `db:catalog`. The catalog updater applies its named release once inside an advisory-locked transaction. It adds the 54-item catalog and missing inventory definitions, updates starter photos and recipes, and records an audit marker. It preserves staff prices, existing stock/reservations, custom recipes and order history. Later builds skip that applied release and preserve subsequent staff edits. The build never runs the account/demo seed or copies another environment's records.

The separately invoked `scripts/migrate-hosted-database.mjs` is a one-time migration tool. It requires an explicit migration flag and private source/target connections, refuses to overwrite a differing populated target, and compares all table contents after importing. Its encrypted backups require the separately saved local key. Normal application builds do not invoke this tool.

## Runtime behavior and limits

- WebSockets are supported by Vercel Functions. The client uses Socket.IO's direct WebSocket transport and reconnects when the function reaches its configured duration. Database state is authoritative; reconnects refetch it.
- Function instances do not share in-memory Socket.IO rooms. Existing 15-second data polling provides convergence across instances. A shared Socket.IO adapter is required for guaranteed immediate broadcasts between instances.
- Reservation expiry runs during API requests, at most every 15 seconds per active instance, and before new checkout/quote requests. Transactional locks make concurrent cleanup idempotent. An idle app performs cleanup on its next request.
- Local filesystem uploads are not persistent on Vercel. File uploads are disabled there; bundled menu images and administrator-entered HTTPS image URLs work. Connect external object storage before enabling hosted uploads.
- Health checks use `/api/health`, which verifies a PostgreSQL query and reports `databaseProvider: "supabase"`. Preview access can require Vercel sign-in according to the account's deployment protection settings.
- Live payment processing, physical printers, and shared real-time infrastructure retain the integration limits in the main README.

References: [Supabase with Prisma](https://supabase.com/docs/guides/database/prisma), [Supabase row security](https://supabase.com/docs/guides/database/postgres/row-level-security), [Vercel Vite deployment](https://vercel.com/docs/frameworks/frontend/vite), [WebSockets](https://vercel.com/docs/functions/websockets), [system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables), [CLI environment variables](https://vercel.com/docs/cli/env), and [marketplace integration CLI](https://vercel.com/docs/cli/integration).

## Full-frame food photographs ? 4 December 2026

The current image refresh keeps all existing `/assets/products/` URLs and all 54 products. Photographs and responsive widths are bundled with the frontend. This update requires no environment-variable, database or catalog-release changes. The production release is deployed from `main` through the existing GitHub integration.

## Restaurant interface palette ? 4 December 2026

The fifth migration, `202612040001_restaurant_palette`, sets the new default accent to `#a7422d`. It updates the `main` restaurant only when its saved color is the original `#ff6b35`. Custom colors and every other business setting are preserved. The existing Vercel build applies this migration before compiling the frontend; no seed or database reset is needed.

The shared interface uses forest `#233f35`, terracotta `#a7422d`, and ivory `#f6f3eb`. Kiosk, cashier, kitchen, queue and management screens use the same tokens. The live accent remains driven by the restaurant settings API.

## PayMongo environments

The additive sixth migration (202612080001_paymongo_checkout) records each payment gateway, checkout state/URL, provider charge and last reconciliation time, and allows system-attributed dashboard refunds. It preserves existing orders, payments, recipes and balances. Existing cash and sandbox workflows remain supported.

The existing public demo uses PAYMENT_MODE=paymongo_test with server-only PayMongo test/signing keys and PAYMONGO_ENABLED_METHODS=GCASH,MAYA,CARD. Live acquiring remains disabled. The default preview environment retains sandbox; the payment feature branch has paymongo_test settings against the separate preview database. Actual webhook delivery was verified on the public demo domain. A protected preview needs its own reachable callback to test delivery. PayMongo webhooks need a public HTTPS endpoint without deployment-protection login. Preview configurations reject paymongo_live. The server never exposes merchant secret keys to Vite or the public settings endpoint.

The test webhook is registered at https://dineflow-kiosk-six.vercel.app/api/payments/paymongo/webhook. The sixth migration is deployed to both Supabase databases. Production and preview application authentication secrets remain independent. Vercel deployment protection is unchanged, and no extra hosting project was created. Actual test checkouts and signed webhooks passed on the public domain; live activation remains outside this demonstration. See [PAYMENTS.md](PAYMENTS.md). Vercel expiry checks run on API traffic; use a reliable external scheduler/worker if idle-time checkout expiry must follow a strict wall-clock deadline.
