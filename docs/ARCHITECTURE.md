# System architecture and workflows

These diagrams describe the implemented single-restaurant, single-application deployment. PostgreSQL remains authoritative; socket messages invalidate caches rather than carrying private records to public clients.

```mermaid
flowchart LR
  Customer[Anonymous customer kiosk] -->|Validated REST checkout / order token| API[Express + Zod API]
  POS[Authenticated cashier POS] -->|Cookie JWT + CSRF| API
  KDS[Authenticated kitchen display] -->|Preparation actions| API
  Admin[Administrator / manager] -->|Permission checked CRUD / reports| API
  Queue[Public queue screen] -->|Only queue number + status| API
  API --> Services[Order / payment / recipe / inventory services]
  Services -->|Prisma PostgreSQL adapter| DB[(PostgreSQL)]
  Services -->|After commit| Sockets[Socket.IO invalidations]
  Sockets -->|Public room: queue + menu only| Customer
  Sockets -->|Public room| Queue
  Sockets -->|Protected rooms| POS
  Sockets -->|Protected rooms| KDS
  Sockets -->|Protected rooms| Admin
  Sandbox[Explicit sandbox provider] -->|HMAC verified timestamped test webhook| API
  API --> Files[Validated raster uploads]
  Customer --> Print[Browser receipt printing]
  POS --> Print
```

```mermaid
flowchart TD
  Customer((Customer)) --> Browse[Browse / search / customize]
  Customer --> Checkout[Review quote and submit order]
  Customer --> Receipt[View / print receipt with order token]
  Public((Public viewer)) --> Queue[Read queue numbers]
  Cashier((Cashier)) --> WalkIn[Create / edit unpaid orders]
  Cashier --> Cash[Verify cash or sandbox payment]
  Cashier --> Shifts[Open / close own shift]
  Cashier --> Collection[Confirm ready-order collection]
  Kitchen((Kitchen staff)) --> Prepare[Read tickets / start preparing]
  Kitchen --> Ready[Mark items / orders ready]
  Kitchen --> Collection
  Manager((Manager)) --> Approval[Approve discounts / paid cancellations / refunds]
  Manager --> Inventory[Manage inventory / recipes / suppliers]
  Manager --> Menu[Manage menu / promotions]
  Manager --> Reports[Read actual-record reports]
  Admin((Administrator)) --> Approval
  Admin --> Inventory
  Admin --> Menu
  Admin --> Reports
  Admin --> Accounts[Manage accounts / kiosks / restaurant settings]
```

```mermaid
flowchart TD
  Welcome[Welcome / dining selection] --> Menu[Browse and customize]
  Menu --> Cart[Persistent cart]
  Cart --> Review[Server quote and payment choice]
  Review --> Valid{Current prices, modifiers, coupon and stock valid?}
  Valid -->|No| Error[Accessible error / review again]
  Error --> Review
  Valid -->|Yes| Tx[Transactional queue allocation + order snapshots + reservations]
  Tx --> Pending[Pending payment]
  Pending -->|Unpaid expiry / cancellation / decline| Released[Release unconsumed reservations]
  Released --> Cancelled[Cancelled retained record]
  Pending -->|Cashier verifies cash / signed sandbox success| Queued[Paid and queued]
  Queued -->|Kitchen starts preparation| Consumed[Consume reserved stock once]
  Consumed --> Preparing[Preparing]
  Preparing --> Ready[Ready for pickup]
  Ready --> Collected[Collected / completed]
  Queued -->|Manager cancellation| Cancelled
  Preparing -->|Manager cancellation; stock stays consumed| Cancelled
  Cancelled -->|Paid balance, authorized refund| Refund[Refund record / updated paid balance]
  Collected -->|Authorized customer-return refund| Refund
```

```mermaid
sequenceDiagram
  participant C as Customer kiosk
  participant API as Express API
  participant DB as PostgreSQL
  participant POS as Cashier
  participant K as Kitchen
  participant Q as Public queue
  C->>API: POST /orders/quote (IDs, quantities, choices, coupon)
  API->>DB: Read current catalog and promotion rules
  API-->>C: Authoritative line amounts and totals
  C->>API: POST /orders (unique key, access token, reviewed total)
  API->>DB: BEGIN + advisory lock
  API->>DB: Validate; allocate daily queue; snapshot order; reserve stock
  API->>DB: COMMIT
  API-->>C: Queue ticket, pending status, receipt
  API-->>POS: Authenticated order invalidation
  POS->>API: POST /orders/:id/cash (received amount, CSRF)
  API->>DB: Verify open shift and pending balance; mark paid / queued
  API-->>K: Paid-order invalidation
  K->>API: GET /kitchen
  API-->>K: Eligible ticket and preparation details
  K->>API: Start preparing
  API->>DB: Consume reservations and record stock movements once
  K->>API: Mark order ready
  API->>DB: Validate transition; persist status and timeline
  API-->>Q: Public queue invalidation without private fields
  Q->>API: GET /queue
  API-->>Q: Queue number + status only
  K->>API: Confirm collection
  API->>DB: Persist completed status
```

## Boundaries

JWTs identify staff sessions; role permissions are loaded from the database on requests. Per-order bearer tokens allow anonymous customers to read only their own ticket/receipt. Protected sockets validate the same cookie session and periodically disconnect expired sessions. Socket data contains resynchronization flags; public clients refetch sanitized endpoints.

Financial and inventory writes serialize under PostgreSQL advisory transaction lock `7142026`. This is an intentional throughput tradeoff for clear correctness across multiple kiosks. Unique database constraints enforce checkout/provider identity, queue numbering and reservation identity. The expiry worker uses the same lock as payment and preparation, preventing release-versus-payment races.

Inventory is reserved at order placement and consumed at preparation start. Recipe quantities and modifier requirements are captured by reservation rows, so later recipe edits do not change existing reservations. Historical names, category, prices, modifiers, branding, tax basis and amounts are stored on order records.

Analytics use an order’s business-day cohort and its current recognized financial state. Cancelled/unpaid orders contribute no recognized revenue; completed refunds reduce the cohort’s net amount. Product/category totals are gross item subtotals, while the net revenue KPI includes configured tax, discounts and completed refunds. This is an operational cohort report, not a cash-basis accounting ledger or fiscal return.
