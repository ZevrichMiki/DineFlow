# REST and real-time API

The API prefix is `/api`. Successful responses contain `{ "data": ... }`; paginated lists also contain `meta: { page, limit, total }`. Validation/business/authentication errors contain `{ "error": { "code", "message" } }`. Typical statuses are 200/201, 400 validation, 401 authentication/signature, 403 role/CSRF/origin, 404 missing record, 409 lifecycle/stock/unique conflict, 413 image size and 429 rate limit.

## Authentication and request rules

| Method / endpoint     | Input / result                                                                                      |
| --------------------- | --------------------------------------------------------------------------------------------------- |
| `POST /auth/login`    | Email/password; sets HttpOnly access/refresh cookies; returns identity, role, grants and CSRF token |
| `GET /auth/me`        | Current session identity, grants and CSRF token; never password hash                                |
| `POST /auth/refresh`  | Refresh cookie; rotates opaque token and issues a 15-minute access JWT                              |
| `POST /auth/logout`   | Session CSRF header; deletes current server session and clears cookies                              |
| `POST /auth/password` | Current password and new password (12–128 chars); invalidates all user sessions                     |
| `GET /health`         | Database connectivity, database provider (`supabase` when hosted), and explicit payment mode        |

Every browser mutation must have `Origin` equal to `APP_ORIGIN`. Protected mutations additionally need `X-CSRF-Token` from login/me and the session cookies. The frontend supplies these automatically. API prices, roles, paid statuses and stock balances supplied outside the documented schemas are rejected or ignored as untrusted; they never become the financial source of truth.

## Public catalog and ordering

| Method / endpoint                 | Behavior                                                                                                                               |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /settings`                   | Public branding/operational configuration and sandbox/disabled mode; no environment secrets                                            |
| `GET /categories`                 | Active categories in configured sort order                                                                                             |
| `GET /products?search=&category=` | Active-category, non-archived products; ingredient-derived availability and configured option groups; no private supplier/stock ledger |
| `POST /orders/quote`              | `{items,coupon?}`; current validated line amounts, discounts, tax and payable total; no reservation                                    |
| `POST /orders`                    | Validated checkout; reserves stock, creates snapshots, pending payment intent and unique queue ticket; retry-safe                      |
| `GET /orders/:id`                 | Staff with `orders:read`, or anonymous `Authorization: Bearer <per-order-token>`                                                       |
| `GET /queue`                      | Array of `{queueNumber,status}` only; no reference, items, amounts, staff or customer details                                          |

Checkout body:

```json
{
  "idempotencyKey": "a-new-uuid-for-this-checkout-attempt",
  "accessToken": "an-unguessable-client-generated-token-at-least-32-characters",
  "dining": "DINE_IN",
  "paymentMethod": "CASH",
  "expectedTotal": 14900,
  "items": [
    {
      "productId": "database-product-id",
      "quantity": 1,
      "modifierIds": ["database-option-id"],
      "instructions": "No onions"
    }
  ],
  "coupon": "HELLO10",
  "kioskId": "optional-active-terminal-id"
}
```

Use a real UUID; the text above is explanatory. `coupon`, `kioskId`, and `expectedTotal` are optional at API level; the browser always sends its reviewed total. Amounts are minor currency units. Supported dining values are `DINE_IN`/`TAKE_OUT`; payment choices are `CASH`/`GCASH`/`MAYA`/`CARD`/`QRPH`. Online availability comes from `GET /api/settings` (`paymentMode`, `paymentMethods`); methods must be configured for the merchant. Quantity is 1–30 per line and 1–30 lines per order. A changed reviewed price returns 409. Reuse the same key/token/body after a network failure; a changed body must use a new key. The server stores only a digest of the customer access token.

## POS, payments and refunds

| Method / endpoint                          | Permission / behavior                                                                                                                                           |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /orders?page=&limit=&status=&search=` | `orders:read`; paginated records, item/modifier/receipt snapshots, payments and timeline                                                                        |
| `PUT /orders/:id`                          | `orders:write`; `{items,coupon?}`; replace an unexpired unpaid order and its reservations atomically                                                            |
| `POST /orders/:id/cash`                    | `payments:write`; `{received}`; open own shift required; computes change and queues paid order                                                                  |
| `POST /orders/:id/status`                  | `orders:write`; `CANCELLED` with reason or `COMPLETED` from ready; paid cancellation additionally requires approval grant                                       |
| `POST /orders/:id/discount`                | `orders:approve`; unpaid manual `{amount,reason}`; cannot stack with a coupon                                                                                   |
| `GET /payments`                            | `payments:write`; latest 200 actual payment records                                                                                                             |
| `POST /payments/:id/sandbox`               | `payments:write`; explicit `{status:"PAID"}` or `FAILED`; creates a signed sandbox event; disabled outside sandbox mode                                         |
| `POST /payments/webhook`                   | Raw JSON, `X-Payment-Signature`; HMAC-SHA256 over exact raw bytes; timestamp freshness ±5 min; provider ID, currency and amount must match the persisted intent |
| `POST /refunds`                            | `orders:approve`; `{orderId,amount,reason,idempotencyKey,cashReturned}`; cancelled/completed paid balance only; repeat-safe                                     |
| `GET /shifts`                              | `shifts:write`; cashier sees own shifts; managers/admins can review shifts                                                                                      |
| `POST /shifts`                             | `{openingCash}`; one open shift per cashier                                                                                                                     |
| `POST /shifts/:id/close`                   | `{closingCash,note}`; own shift or managerial approval; expected cash = float + collected cash − refunds returned from this drawer                              |

Cash refunds require an open shift belonging to the approving actor and explicit cash-return acknowledgement. They attach to the refunding drawer, not necessarily the original collection shift. Electronic refunds are clearly sandbox records; a live provider is not implemented. Completed refunds reduce the order’s remaining balance; consumed ingredients are not restored.

Sandbox webhook shape:

```json
{
  "providerId": "sandbox_GCASH_order-id",
  "amount": 14900,
  "currency": "PHP",
  "status": "PAID",
  "timestamp": 1796000000000
}
```

Never copy secrets into browser code. The staff sandbox button exercises the signing/verification path without exposing the secret. Provider-specific live signatures, hosted checkout and merchant reconciliation must replace the sandbox adapter for live funds.

## Kitchen

| Method / endpoint                       | Behavior; requires `kitchen:write`                                                                         |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `GET /kitchen?history=false`            | Paid queued/preparing/ready tickets with items, quantities, station snapshots, modifiers, notes and timing |
| `GET /kitchen?history=true`             | Recent completed/cancelled paid tickets                                                                    |
| `POST /kitchen/:id/status`              | `PREPARING`, `READY`, or `COMPLETED`, subject to the server transition graph                               |
| `POST /kitchen/:id/items/:itemId/ready` | Mark an item ready only while its own order is preparing                                                   |

Starting preparation consumes the order’s existing reserved ingredient quantities once. Readiness and collection update the public queue after the database commit.

## Management resources

For the resources below, `GET /manage/:resource` lists records, `POST /:resource` creates and `PATCH /:resource/:id` updates. Lists accept `page`, `limit` (1–200), `search`, a whitelisted `sort` and `direction=asc|desc`. Product lists also accept `category`. Nested category/supplier/group names and modifier option count have explicit safe sort mappings. Unknown sort fields are rejected. Soft archive/deactivate fields replace destructive deletion.

| Resource           | Permission         | Main fields                                                                                                                                                       |
| ------------------ | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `products`         | `menu:write`       | name, description, price, categoryId, stationId, imageUrl, available, archived, featured, bestseller, isCombo, prepMinutes, allergens, dietary, recommendationIds |
| `categories`       | `menu:write`       | name, icon, sortOrder, active                                                                                                                                     |
| `modifiers`        | `menu:write`       | name, minSelections, maxSelections, active                                                                                                                        |
| `modifier-options` | `menu:write`       | name, groupId, price, active                                                                                                                                      |
| `stations`         | `menu:write`       | name, active                                                                                                                                                      |
| `inventory`        | `inventory:write`  | ingredient name, sku, category, unit, minimum, cost, supplierId, active; balances change only through movements/orders                                            |
| `suppliers`        | `inventory:write`  | name, contact, email, active                                                                                                                                      |
| `promotions`       | `promotions:write` | name, code, PERCENT/FIXED, value, minimum, perOrderMax, maxRedemptions, productIds/categoryIds, startsAt/endsAt, active                                           |
| `kiosks`           | Administrator      | name, location, active                                                                                                                                            |

Except for the public product/category endpoints, `GET /:resource` is also an alias for its protected management list. Percent promotion values are basis points; fixed values are minor currency units. Product/category restrictions use OR matching when both are configured; empty lists mean all products. Only one coupon is accepted per order.

| Other method / endpoint                            | Behavior                                                                                                                                               |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PUT /products/:id/modifiers`                      | `menu:write`; `{groupIds}` replaces product/group links                                                                                                |
| `GET /recipes`                                     | `inventory:write`; products and actual ingredient recipes                                                                                              |
| `PUT /recipes/:productId`                          | `inventory:write`; `{entries:[{ingredientId,quantity}]}` replaces recipe                                                                               |
| `PUT /modifier-recipes/:optionId`                  | Same, for modifier ingredient consumption                                                                                                              |
| `POST /inventory/:id/movements`                    | `inventory:write`; STOCK_IN / STOCK_OUT / ADJUSTMENT / WASTAGE; integer quantity, reason; ADJUSTMENT sets counted balance                              |
| `GET /inventory/movements?ingredientId=`           | `inventory:write`; latest 200 ledger entries                                                                                                           |
| `POST /uploads`                                    | `menu:write`; one multipart `image`, ≤5 MB; raster validation, pixel limit, metadata stripping/re-encoding to WebP                                     |
| `GET /users?page=&limit=&search=&sort=&direction=` | Administrator; safe identity fields only                                                                                                               |
| `POST /users`                                      | Administrator; name, email, roleId, password, active                                                                                                   |
| `PATCH /users/:id`                                 | Administrator; activation, identity, role or password; invalidates sessions; protects last active admin                                                |
| `PATCH /settings`                                  | Administrator; validated branding/operation settings; nonzero tax requires `X-Confirm-Tax-Config: verified`; currency can change only before any order |
| `GET /audit-logs?page=&search=`                    | `audit:read`; paginated, retained activity trail                                                                                                       |

## Reports and accounting semantics

`GET /reports?from=YYYY-MM-DD&to=YYYY-MM-DD` requires `reports:read` and permits at most 366 days. It returns actual persisted orders in the selected **order business-day cohort**, their current net recognized financial state, hourly/daily/weekly/monthly series, categories, product rankings, payment/dining splits, low-stock/valuation, inventory consumption and wastage, and transaction rows. Invalid dates are rejected. Unpaid/cancelled revenue is zero; completed refunds reduce the order cohort’s net sales. Category/product values are gross menu subtotals, documented separately from net recognized revenue.

- `GET /reports/export.csv`: all transaction rows in the date range, integer monetary columns, spreadsheet-formula escaping.
- `GET /reports/export.pdf`: printable demonstration operational report.
- `GET /reports/inventory.csv`: actual movement ledger in the selected date range.

The UI adds transaction search/sorting/pagination and range filtering; exports cover the complete selected range. Shift reports/reconciliation live in the shifts interface. The application is not a fiscal reporting or accounting certification system.

## Socket.IO

The same server hosts `/socket.io/`. Public clients join `public`; validated kitchen sessions join `kitchen`; other staff sessions join `staff`. Protected sessions are periodically revalidated. Messages contain `{resync:true}` and clients refetch the database-backed endpoints after events or reconnection.

| Event                                                | Audience / effect                                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `sync`                                               | Newly connected client; full refetch                                                       |
| `orders:created`                                     | Protected staff/kitchen; fetch eligible records                                            |
| `payments:confirmed`                                 | Protected staff/kitchen; refetch payment/order eligibility                                 |
| `orders:updated`, `orders:ready`, `orders:cancelled` | Protected rooms; refetch tickets, timelines and analytics                                  |
| `inventory:updated`, `menu:updated`                  | Protected rooms; refresh catalog/stock; public clients receive sanitized menu invalidation |
| `queue:updated`                                      | Public room; fetch queue numbers/statuses only                                             |

Availability and threshold indicators are derived from the refreshed database balances; no private ledger payload is broadcast to public screens. Fallback refetches run every 15 seconds. For multiple server instances, deploy a shared Socket.IO adapter before claiming cross-instance real-time delivery.

## PayMongo hosted payments

| Method | Path                             | Authorization and behavior                                                                                                                                                                                                               |
| ------ | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | /api/orders/:id/payment-session  | Customer order bearer token, or payment operator session + CSRF. Creates/reuses one hosted checkout for the server-priced order; returns a validated checkout URL.                                                                       |
| POST   | /api/orders/:id/payment-status   | Same order/payment authorization. Retrieves provider facts and reconciles payment/refund status; returns the safe order. A browser success parameter never verifies payment.                                                             |
| POST   | /api/orders/:id/payment-recovery | Manager/administrator with orders:approve + CSRF. Body: {sessionId: 'cs\_...'}; recovers a matching existing unresolved checkout.                                                                                                        |
| POST   | /api/payments/paymongo/webhook   | Public raw JSON endpoint authenticated by Paymongo-Signature. Handles checkout_session.payment.paid and provider refund events. No customer authentication or browser Origin header is required for a correctly signed provider request. |

Payment-session/status requests still require the restaurant Origin. Order access tokens and server keys are never put in return URLs. Checkout URLs are omitted from ordinary order responses. Hosted payment order items and totals are immutable after creation; unpaid cancellation closes the external checkout before releasing stock. Refund requests use the existing /api/refunds permission boundary and remain pending until confirmed. QR Ph refunds use the provider dashboard claim-link flow. See [PAYMENTS.md](PAYMENTS.md).

PayMongo refund requests return HTTP 409 / REFUND_BALANCE_INSUFFICIENT when the provider rejects them for insufficient refundable balance. The request remains FAILED for audit and the refunded total stays unchanged. Ambiguous refund outcomes return REFUND_UNCERTAIN and retain their allocation pending reconciliation.
