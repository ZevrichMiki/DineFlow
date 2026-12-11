# PayMongo payments

DineFlow supports PayMongo Hosted Checkout v2 for GCash, Maya, credit/debit cards and QR Ph. Customers pay on PayMongo's page. DineFlow does not collect card numbers, wallet PINs or OTPs. A redirect back to the kiosk never marks an order paid.

## Connection status

The public DineFlow demo is connected to PayMongo Test Mode for GCash, Maya and cards. Actual provider test successes and signed webhook delivery were verified on the existing website. The automated unit suite uses controlled fixtures; separate browser checks exercised the real provider test environment. Live merchant collection is not activated or verified.

Use the real business owner or authorized representative for PayMongo registration and verification. Sample DineFlow business/contact details are demonstration data. Account verification and enabled payment methods are determined by PayMongo. Complete sign-up, agreements and verification directly on [PayMongo](https://dashboard.paymongo.com); do not send passwords or identity documents through chat.

## Configuration

| Variable                     | Meaning                                                                                       |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| `PAYMENT_MODE=disabled`      | Cash remains available; online choices are hidden.                                            |
| `PAYMENT_MODE=sandbox`       | Existing local demonstration provider; staff can simulate outcomes.                           |
| `PAYMENT_MODE=paymongo_test` | Real PayMongo API integration using `sk_test_...`; no real funds.                             |
| `PAYMENT_MODE=paymongo_live` | Approved live merchant integration using `sk_live_...`. Preview deployments reject this mode. |
| `PAYMONGO_SECRET_KEY`        | Server-only secret key matching the chosen mode.                                              |
| `PAYMONGO_WEBHOOK_SECRET`    | Signing secret for the endpoint in the same environment.                                      |
| `PAYMONGO_WEBHOOK_ID`        | Optional endpoint ID retained by the connection helper.                                       |
| `PAYMONGO_ENABLED_METHODS`   | Comma-separated merchant-approved methods: `GCASH,MAYA,CARD,QRPH`.                            |

Keep production and preview keys, webhook secrets and databases separate. Never add these keys to a `VITE_` variable, client code, a repository or a command argument. `.env` and `.env.*` are ignored; safe `.example` files remain tracked.

## Test merchant connection

1. In PayMongo, open **Developers > API Keys** and put the test secret in the local root `.env` as `PAYMONGO_SECRET_KEY`. Leave `PAYMENT_MODE` unchanged while preparing the connection.
2. Run `npm run payments:connect -- --check --mode test`. This validates API authentication without printing keys.
3. Deploy a public HTTPS test instance of this code against the preview database. The webhook endpoint must be reachable without a Vercel login or deployment-protection screen.
4. Run `npm run payments:connect -- --register --mode test --origin https://YOUR-PUBLIC-TEST-DEPLOYMENT`. The helper creates or reuses the matching webhook, subscribes to payment/refund events and saves its signing secret and ID in the ignored local `.env`. It does not change the payment mode.
5. Add `PAYMONGO_SECRET_KEY`, `PAYMONGO_WEBHOOK_SECRET`, `PAYMONGO_ENABLED_METHODS` and `PAYMENT_MODE=paymongo_test` to that Vercel preview environment, then redeploy. For local testing, use the corresponding values and restart the API.
6. Make a test order through DineFlow, use PayMongo's documented test payment flow, and verify the signed webhook and the order's confirmed status. Test GCash, Maya, cards, cancellation, decline/retry and the methods actually enabled for the merchant. Verify a refund separately.

The public production endpoint is `https://dineflow-kiosk-six.vercel.app/api/payments/paymongo/webhook`. Use it for the production connection only after the live merchant setup is ready. Return URLs are constructed from the trusted application request origin so the customer returns to the same kiosk/browser origin and retains the saved order. Opening the return URL in a different browser does not transfer the customer's private order token; staff can find the reference if needed.

## Live activation

Complete merchant verification and confirm each required payment method is active in PayMongo. Obtain live keys and a separate live webhook signing secret. Configure the production environment with `PAYMENT_MODE=paymongo_live`, enable only the approved methods, redeploy, and have the merchant verify a real checkout and refund from its own account. Test keys cannot accept real money. The connection helper can register the production webhook with explicit `--mode live`; it only manages the webhook configuration.

## Checkout and order integrity

The API prices and reserves the order before contacting PayMongo. The provider receives the exact PHP total, including configured tax and discounts, with fees paid by the merchant (`pass_on_fees=false`). There is one durable checkout-creation claim per order. The v2 creation response contains only the session identity, URL, mode and timestamps. DineFlow saves that identity before retrieving the complete session for pricing and reference validation. A failed follow-up read can reconcile the existing session without creating another one. Repeated clicks reuse the existing session. A timeout with an uncertain provider result blocks automatic session creation until the existing checkout is recovered; it does not create another potentially payable checkout.

Checkout line totals, currency, allowed payment method, reference and internal order metadata must match before a payment link is returned. Provider calls run outside the global inventory transaction. Online orders cannot be edited or discounted while their amount is committed; cancel the unpaid checkout and create a new order instead.

The webhook verifies the raw request-body signature, a five-minute signature timestamp and test/live mode. It then retrieves the session using the server key and validates the actual paid amount, currency, method and payment ID. Duplicate delivery cannot queue an order or consume stock twice. Failed attempts inside an active hosted checkout do not cancel the order, since the provider can allow a retry.

## Expiry and recovery

PayMongo Checkout Sessions do not expire automatically. DineFlow closes the external checkout before releasing inventory. If PayMongo reports an in-flight payment or cannot be reached, stock stays reserved until the payment is reconciled. A delayed verified payment can settle while its reservation is still held. A paid cancelled order is recorded for staff/refund review and is never silently sent to the kitchen without stock.

Local/server deployments run expiry checks every 15 seconds. Vercel runs bounded checks on API traffic; an idle deployment needs an external scheduler/worker if a strict wall-clock expiry guarantee is required. A missed check keeps stock held rather than allowing a late payable session to oversell inventory.

If checkout creation is unresolved, an administrator/manager can recover the existing `cs_...` ID from the PayMongo dashboard using the matching order reference. The server validates the full session before linking it. Never create an extra payment manually as a shortcut around an unknown result.

## Refunds

GCash, Maya and card refunds can be requested from the POS after the order is completed or cancelled. Refund requests are idempotent. Pending or uncertain refunds reserve that part of the refundable balance; completed refunds update the order only after the provider confirms them. A provider-dashboard refund can be reconciled without falsely assigning it to a cashier. A full refund of an active order cancels that order and releases only unconsumed reservations.

QR Ph uses a different provider transfer-link refund flow. Issue that refund in PayMongo's dashboard and give the claim link to the customer. DineFlow does not create or collect the customer's bank/wallet recipient details. The refunded balance updates only when a signed provider refund event or reconciliation confirms completion. The POS links to this workflow instead of sending an unsupported ordinary-refund request.

If PayMongo returns available_balance_insufficient, DineFlow reports REFUND_BALANCE_INSUFFICIENT (HTTP 409), retains a failed request for audit and leaves the refunded total unchanged. The current merchant test account rejected Maya and card refund requests for this reason; a GCash test refund completed successfully. See [PayMongo refund errors](https://docs.paymongo.com/docs/payment-acceptance-errors-refund).

Unknown refund results require provider review before another request; do not resubmit a fresh refund while the first result is unknown. Gateway fees and payout settlement remain visible in the merchant dashboard; restaurant sales reports are not a reconciliation of provider payout fees.

## Primary references

- [Hosted Checkout v2](https://docs.paymongo.com/docs/payment-channels-hosted-checkout)
- [Webhook setup and signature verification](https://docs.paymongo.com/docs/developer-tools-webhook-setup-management)
- [Refund states](https://docs.paymongo.com/reference/refund-resource)
- [QR Ph refund claim links](https://docs.paymongo.com/docs/qrph-refunds)
- [Merchant account requirements](https://docs.paymongo.com/docs/account-settings-account-setup)

## QR Ph in test mode

PayMongo documents that scanning a QR Ph code generated with test credentials can still process a real transaction. DineFlow therefore excludes QR Ph from paymongo_test checkout choices even if configured, and rejects new test QR Ph orders at the API. Test GCash, Maya and cards through the provider simulator. QR Ph remains available for an approved live connection; existing QR Ph payment/refund records can still be reconciled. See [PayMongo testing](https://docs.paymongo.com/docs/payment-acceptance-testing).

## Verified public demo - 12 December 2026

The existing application at https://dineflow-kiosk-six.vercel.app uses PAYMENT_MODE=paymongo_test. Its server-only test key and webhook signing secret are stored in Vercel; local copies remain in ignored environment files. Cash, GCash, Maya and cards are available. No additional hosting project was created, and Vercel deployment protection was not changed. The separate Supabase preview database was resumed and the protected preview API was checked before updating main.

The enabled test webhook is https://dineflow-kiosk-six.vercel.app/api/payments/paymongo/webhook, subscribed to checkout_session.payment.paid, payment.refund.updated and payment.refunded. Actual GCash, Maya and card test payments reached Paid/Queued while the browser return was held and no payment-status POST had been made. This verifies server-to-server confirmation independently of the redirect.

The insufficient-funds test card stayed unpaid; retrying that same checkout with a successful test Visa produced one successful payment. Mobile cancellation returned to an unpaid saved order, offered its existing checkout again and showed no horizontal overflow. A GCash test refund completed. Maya/card refund requests were rejected by PayMongo for insufficient refundable payout balance; their orders retained zero refunded amounts. No real funds were collected, refunded or deposited.

For a demo card use PayMongo's published test Visa 4343434343434345, a future expiry and any three-digit CVC. GCash and Maya open an Authorize Test Payment simulator. Use only the documented test flow. See [PayMongo testing](https://docs.paymongo.com/docs/payment-acceptance-testing).
