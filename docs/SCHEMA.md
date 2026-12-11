# Database schema and entity-relationship diagram

Generated from the committed Prisma schema by `npm run docs:schema`. SQL migrations add checks and the partial unique shift index described below.

The schema contains **32 models**. Relational fields in the table descriptions correspond to actual Prisma foreign keys. Historical modifier references use retained, deactivated options rather than deleting them.

```mermaid
erDiagram
  Role {
    String id PK
    String name UK
  }
  Permission {
    String id PK
  }
  RolePermission {
    String roleId FK
    String permissionId FK
  }
  User {
    String id PK
    String name
    String email UK
    String passwordHash
    String roleId FK
    Boolean active
    DateTime createdAt
    DateTime updatedAt
  }
  Session {
    String id PK
    String userId FK
    String refreshHash UK
    String csrfToken
    DateTime expiresAt
    DateTime createdAt
  }
  RestaurantSettings {
    String id PK
    String name
    String tagline
    String address
    String phone
    String logoUrl
    String primaryColor
    String currency
    Int taxBps
    Int receiptWidth
    Int prepWarningMinutes
    Int prepDelayedMinutes
    Int inactivitySeconds
    Int reservationMinutes
    Int estimatedMinutes
    DateTime updatedAt
  }
  Kiosk {
    String id PK
    String name
    String location
    Boolean active
    DateTime createdAt
    DateTime updatedAt
  }
  Category {
    String id PK
    String name UK
    String icon
    Int sortOrder
    Boolean active
    DateTime createdAt
    DateTime updatedAt
  }
  KitchenStation {
    String id PK
    String name UK
    Boolean active
    DateTime createdAt
    DateTime updatedAt
  }
  Product {
    String id PK
    String name
    String description
    Int price
    String categoryId FK
    String stationId FK
    String imageUrl
    Boolean available
    Boolean archived
    Boolean featured
    Boolean bestseller
    Boolean isCombo
    Int prepMinutes
    String allergens
    String dietary
    String recommendationIds
    DateTime createdAt
    DateTime updatedAt
  }
  ProductImage {
    String id PK
    String productId FK
    String url
    String alt
    Int sortOrder
  }
  ModifierGroup {
    String id PK
    String name
    Int minSelections
    Int maxSelections
    Boolean active
    DateTime createdAt
    DateTime updatedAt
  }
  ModifierOption {
    String id PK
    String groupId FK
    String name
    Int price
    Boolean active
    DateTime createdAt
    DateTime updatedAt
  }
  ProductModifierGroup {
    String productId FK
    String groupId FK
  }
  Supplier {
    String id PK
    String name
    String contact
    String email
    Boolean active
    DateTime createdAt
    DateTime updatedAt
  }
  Ingredient {
    String id PK
    String name
    String sku UK
    String category
    Int stock
    Int reserved
    String unit
    Int minimum
    Int cost
    String supplierId FK
    Boolean active
    DateTime createdAt
    DateTime updatedAt
  }
  ProductRecipe {
    String productId FK
    String ingredientId FK
    Int quantity
  }
  ModifierRecipe {
    String optionId FK
    String ingredientId FK
    Int quantity
  }
  InventoryTransaction {
    String id PK
    String ingredientId FK
    String orderId FK
    String type
    Int quantity
    Int balance
    String note
    String actorId FK
    DateTime createdAt
  }
  InventoryReservation {
    String id PK
    String orderId FK
    String ingredientId FK
    Int quantity
    String status
    DateTime createdAt
    DateTime updatedAt
  }
  QueueCounter {
    String day PK
    Int sequence
  }
  Order {
    String id PK
    String reference UK
    String businessDay
    Int queueNumber
    String kioskId FK
    String idempotencyKey UK
    String requestHash
    String accessHash
    String dining
    String source
    String status
    String paymentStatus
    String paymentMethod
    String currency
    Int subtotal
    Int discount
    Int tax
    Int total
    Int refunded
    String promotionCode
    Int taxBps
    DateTime expiresAt
    DateTime paidAt
    DateTime preparingAt
    DateTime readyAt
    DateTime completedAt
    DateTime cancelledAt
    String cancellationReason
    DateTime createdAt
    DateTime updatedAt
  }
  OrderItem {
    String id PK
    String orderId FK
    String productId FK
    String name
    String categoryName
    String imageUrl
    Int unitPrice
    Int quantity
    Int lineTotal
    String stationName
    String instructions
    Boolean ready
    DateTime createdAt
  }
  OrderItemModifier {
    String id PK
    String itemId FK
    String optionId FK
    String name
    Int price
  }
  OrderStatusHistory {
    String id PK
    String orderId FK
    String from
    String to
    String actorId FK
    String note
    DateTime createdAt
  }
  Payment {
    String id PK
    String orderId FK
    String method
    String status
    Int amount
    Int received
    Int change
    String providerId UK
    String gateway
    String checkoutUrl
    String checkoutState
    String gatewayPaymentId UK
    DateTime gatewayCheckedAt
    String cashierId FK
    String shiftId FK
    DateTime createdAt
    DateTime updatedAt
  }
  Refund {
    String id PK
    String orderId FK
    Int amount
    String reason
    String status
    String idempotencyKey UK
    String providerId UK
    String shiftId FK
    String actorId FK
    String origin
    DateTime createdAt
  }
  Receipt {
    String id PK
    String orderId FK
    String number UK
    Json branding
    DateTime createdAt
  }
  Promotion {
    String id PK
    String name
    String code UK
    String type
    Int value
    Int minimum
    Int maxRedemptions
    Int perOrderMax
    String productIds
    String categoryIds
    DateTime startsAt
    DateTime endsAt
    Boolean active
    DateTime createdAt
    DateTime updatedAt
  }
  PromotionRedemption {
    String id PK
    String promotionId FK
    String orderId FK
    Int amount
    Boolean active
    DateTime createdAt
  }
  CashierShift {
    String id PK
    String userId FK
    Int openingCash
    Int closingCash
    Int expectedCash
    Int difference
    DateTime openedAt
    DateTime closedAt
    String note
  }
  AuditLog {
    String id PK
    String actorId FK
    String action
    String entity
    String entityId
    Json details
    DateTime createdAt
  }
  Role ||--o{ RolePermission : role
  Permission ||--o{ RolePermission : permission
  Role ||--o{ User : role
  User ||--o{ Session : user
  Category ||--o{ Product : category
  KitchenStation |o--o{ Product : station
  Product ||--o{ ProductImage : product
  ModifierGroup ||--o{ ModifierOption : group
  Product ||--o{ ProductModifierGroup : product
  ModifierGroup ||--o{ ProductModifierGroup : group
  Supplier |o--o{ Ingredient : supplier
  Product ||--o{ ProductRecipe : product
  Ingredient ||--o{ ProductRecipe : ingredient
  ModifierOption ||--o{ ModifierRecipe : option
  Ingredient ||--o{ ModifierRecipe : ingredient
  Ingredient ||--o{ InventoryTransaction : ingredient
  Order |o--o{ InventoryTransaction : order
  User |o--o{ InventoryTransaction : actor
  Order ||--o{ InventoryReservation : order
  Ingredient ||--o{ InventoryReservation : ingredient
  Kiosk |o--o{ Order : kiosk
  Order ||--o{ OrderItem : order
  Product ||--o{ OrderItem : product
  OrderItem ||--o{ OrderItemModifier : item
  ModifierOption ||--o{ OrderItemModifier : option
  Order ||--o{ OrderStatusHistory : order
  User |o--o{ OrderStatusHistory : actor
  Order ||--o{ Payment : order
  User |o--o{ Payment : cashier
  CashierShift |o--o{ Payment : shift
  Order ||--o{ Refund : order
  CashierShift |o--o{ Refund : shift
  User |o--o{ Refund : actor
  Order ||--o| Receipt : order
  Promotion ||--o{ PromotionRedemption : promotion
  Order ||--o| PromotionRedemption : order
  User ||--o{ CashierShift : user
  User |o--o{ AuditLog : actor
```

## Role

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id |
| name | String | @unique |
| users | User[] | — |
| permissions | RolePermission[] | — |

## Permission

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id |
| roles | RolePermission[] | — |

## RolePermission

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| roleId | String | — |
| permissionId | String | — |
| role | Role | @relation(fields:[roleId],references:[id]) |
| permission | Permission | @relation(fields:[permissionId],references:[id]) |

Indexes / compound constraints: `@@id([roleId,permissionId])`.

## User

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| name | String | — |
| email | String | @unique |
| passwordHash | String | — |
| roleId | String | — |
| role | Role | @relation(fields:[roleId],references:[id]) |
| active | Boolean | @default(true) |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |
| sessions | Session[] | — |
| shifts | CashierShift[] | — |
| auditLogs | AuditLog[] | — |
| payments | Payment[] | — |
| refunds | Refund[] | — |
| statusChanges | OrderStatusHistory[] | — |
| inventoryMovements | InventoryTransaction[] | — |

## Session

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| userId | String | — |
| user | User | @relation(fields:[userId],references:[id]) |
| refreshHash | String | @unique |
| csrfToken | String | — |
| expiresAt | DateTime | — |
| createdAt | DateTime | @default(now()) |

Indexes / compound constraints: `@@index([userId])`.

## RestaurantSettings

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default("main") |
| name | String | @default("DineFlow") |
| tagline | String | @default("Good food, great mood.") |
| address | String | @default("24 Mabini Street, Makati City") |
| phone | String | @default("(02) 8123 4567") |
| logoUrl | String | @default("") |
| primaryColor | String | @default("#a7422d") |
| currency | String | @default("PHP") |
| taxBps | Int | @default(0) |
| receiptWidth | Int | @default(80) |
| prepWarningMinutes | Int | @default(10) |
| prepDelayedMinutes | Int | @default(15) |
| inactivitySeconds | Int | @default(180) |
| reservationMinutes | Int | @default(15) |
| estimatedMinutes | Int | @default(12) |
| updatedAt | DateTime | @updatedAt |

## Kiosk

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| name | String | — |
| location | String | — |
| active | Boolean | @default(true) |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |
| orders | Order[] | — |

## Category

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| name | String | @unique |
| icon | String | @default("Utensils") |
| sortOrder | Int | @default(0) |
| active | Boolean | @default(true) |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |
| products | Product[] | — |

## KitchenStation

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| name | String | @unique |
| active | Boolean | @default(true) |
| products | Product[] | — |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |

## Product

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| name | String | — |
| description | String | — |
| price | Int | — |
| categoryId | String | — |
| category | Category | @relation(fields:[categoryId],references:[id]) |
| stationId | String? | — |
| station | KitchenStation? | @relation(fields:[stationId],references:[id]) |
| imageUrl | String | — |
| available | Boolean | @default(true) |
| archived | Boolean | @default(false) |
| featured | Boolean | @default(false) |
| bestseller | Boolean | @default(false) |
| isCombo | Boolean | @default(false) |
| prepMinutes | Int | @default(10) |
| allergens | String | @default("") |
| dietary | String | @default("") |
| recommendationIds | String[] | @default([]) |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |
| images | ProductImage[] | — |
| modifierGroups | ProductModifierGroup[] | — |
| recipes | ProductRecipe[] | — |
| orderItems | OrderItem[] | — |

Indexes / compound constraints: `@@index([categoryId,archived])`.

## ProductImage

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| productId | String | — |
| product | Product | @relation(fields:[productId],references:[id],onDelete:Cascade) |
| url | String | — |
| alt | String | — |
| sortOrder | Int | @default(0) |

## ModifierGroup

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| name | String | — |
| minSelections | Int | @default(0) |
| maxSelections | Int | @default(1) |
| active | Boolean | @default(true) |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |
| options | ModifierOption[] | — |
| products | ProductModifierGroup[] | — |

## ModifierOption

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| groupId | String | — |
| group | ModifierGroup | @relation(fields:[groupId],references:[id]) |
| name | String | — |
| price | Int | @default(0) |
| active | Boolean | @default(true) |
| recipes | ModifierRecipe[] | — |
| orderSnapshots | OrderItemModifier[] | — |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |

## ProductModifierGroup

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| productId | String | — |
| groupId | String | — |
| product | Product | @relation(fields:[productId],references:[id],onDelete:Cascade) |
| group | ModifierGroup | @relation(fields:[groupId],references:[id]) |

Indexes / compound constraints: `@@id([productId,groupId])`.

## Supplier

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| name | String | — |
| contact | String | — |
| email | String | @default("") |
| active | Boolean | @default(true) |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |
| ingredients | Ingredient[] | — |

## Ingredient

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| name | String | — |
| sku | String | @unique |
| category | String | — |
| stock | Int | @default(0) |
| reserved | Int | @default(0) |
| unit | String | @default("pcs") |
| minimum | Int | @default(10) |
| cost | Int | @default(0) |
| supplierId | String? | — |
| supplier | Supplier? | @relation(fields:[supplierId],references:[id]) |
| active | Boolean | @default(true) |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |
| recipes | ProductRecipe[] | — |
| modifiers | ModifierRecipe[] | — |
| movements | InventoryTransaction[] | — |
| reservations | InventoryReservation[] | — |

## ProductRecipe

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| productId | String | — |
| ingredientId | String | — |
| quantity | Int | — |
| product | Product | @relation(fields:[productId],references:[id],onDelete:Cascade) |
| ingredient | Ingredient | @relation(fields:[ingredientId],references:[id]) |

Indexes / compound constraints: `@@id([productId,ingredientId])`.

## ModifierRecipe

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| optionId | String | — |
| ingredientId | String | — |
| quantity | Int | — |
| option | ModifierOption | @relation(fields:[optionId],references:[id],onDelete:Cascade) |
| ingredient | Ingredient | @relation(fields:[ingredientId],references:[id]) |

Indexes / compound constraints: `@@id([optionId,ingredientId])`.

## InventoryTransaction

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| ingredientId | String | — |
| ingredient | Ingredient | @relation(fields:[ingredientId],references:[id]) |
| orderId | String? | — |
| order | Order? | @relation(fields:[orderId],references:[id]) |
| type | String | — |
| quantity | Int | — |
| balance | Int | — |
| note | String | — |
| actorId | String? | — |
| actor | User? | @relation(fields:[actorId],references:[id]) |
| createdAt | DateTime | @default(now()) |

Indexes / compound constraints: `@@index([ingredientId,createdAt])`.

## InventoryReservation

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| orderId | String | — |
| order | Order | @relation(fields:[orderId],references:[id]) |
| ingredientId | String | — |
| ingredient | Ingredient | @relation(fields:[ingredientId],references:[id]) |
| quantity | Int | — |
| status | String | @default("RESERVED") |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |

Indexes / compound constraints: `@@unique([orderId,ingredientId])`.

## QueueCounter

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| day | String | @id |
| sequence | Int | @default(0) |

## Order

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| reference | String | @unique |
| businessDay | String | — |
| queueNumber | Int | — |
| kioskId | String? | — |
| kiosk | Kiosk? | @relation(fields:[kioskId],references:[id]) |
| idempotencyKey | String | @unique |
| requestHash | String | — |
| accessHash | String | — |
| dining | String | — |
| source | String | @default("KIOSK") |
| status | String | @default("PENDING_PAYMENT") |
| paymentStatus | String | @default("PENDING") |
| paymentMethod | String | — |
| currency | String | @default("PHP") |
| subtotal | Int | — |
| discount | Int | @default(0) |
| tax | Int | @default(0) |
| total | Int | — |
| refunded | Int | @default(0) |
| promotionCode | String? | — |
| taxBps | Int | @default(0) |
| expiresAt | DateTime | — |
| paidAt | DateTime? | — |
| preparingAt | DateTime? | — |
| readyAt | DateTime? | — |
| completedAt | DateTime? | — |
| cancelledAt | DateTime? | — |
| cancellationReason | String? | — |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |
| items | OrderItem[] | — |
| payments | Payment[] | — |
| refunds | Refund[] | — |
| history | OrderStatusHistory[] | — |
| reservations | InventoryReservation[] | — |
| movements | InventoryTransaction[] | — |
| redemption | PromotionRedemption? | — |
| receipt | Receipt? | — |

Indexes / compound constraints: `@@unique([businessDay,queueNumber])`, `@@index([status,createdAt])`, `@@index([paymentStatus,paidAt])`.

## OrderItem

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| orderId | String | — |
| order | Order | @relation(fields:[orderId],references:[id]) |
| productId | String | — |
| product | Product | @relation(fields:[productId],references:[id]) |
| name | String | — |
| categoryName | String | @default("") |
| imageUrl | String | — |
| unitPrice | Int | — |
| quantity | Int | — |
| lineTotal | Int | — |
| stationName | String | — |
| instructions | String | @default("") |
| ready | Boolean | @default(false) |
| modifiers | OrderItemModifier[] | — |
| createdAt | DateTime | @default(now()) |

## OrderItemModifier

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| itemId | String | — |
| item | OrderItem | @relation(fields:[itemId],references:[id],onDelete:Cascade) |
| optionId | String | — |
| option | ModifierOption | @relation(fields:[optionId],references:[id]) |
| name | String | — |
| price | Int | — |

## OrderStatusHistory

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| orderId | String | — |
| order | Order | @relation(fields:[orderId],references:[id]) |
| from | String? | — |
| to | String | — |
| actorId | String? | — |
| actor | User? | @relation(fields:[actorId],references:[id]) |
| note | String | @default("") |
| createdAt | DateTime | @default(now()) |

## Payment

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| orderId | String | — |
| order | Order | @relation(fields:[orderId],references:[id]) |
| method | String | — |
| status | String | @default("PENDING") |
| amount | Int | — |
| received | Int? | — |
| change | Int? | — |
| providerId | String | @unique |
| gateway | String | @default("sandbox") |
| checkoutUrl | String? | — |
| checkoutState | String | @default("NONE") |
| gatewayPaymentId | String? | @unique |
| gatewayCheckedAt | DateTime? | — |
| cashierId | String? | — |
| cashier | User? | @relation(fields:[cashierId],references:[id]) |
| shiftId | String? | — |
| shift | CashierShift? | @relation(fields:[shiftId],references:[id]) |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |

Indexes / compound constraints: `@@index([orderId,status])`.

## Refund

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| orderId | String | — |
| order | Order | @relation(fields:[orderId],references:[id]) |
| amount | Int | — |
| reason | String | — |
| status | String | @default("COMPLETED") |
| idempotencyKey | String | @unique |
| providerId | String? | @unique |
| shiftId | String? | — |
| shift | CashierShift? | @relation(fields:[shiftId],references:[id]) |
| actorId | String? | — |
| origin | String | @default("staff") |
| actor | User? | @relation(fields:[actorId],references:[id]) |
| createdAt | DateTime | @default(now()) |

## Receipt

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| orderId | String | @unique |
| order | Order | @relation(fields:[orderId],references:[id]) |
| number | String | @unique |
| branding | Json | — |
| createdAt | DateTime | @default(now()) |

## Promotion

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| name | String | — |
| code | String | @unique |
| type | String | — |
| value | Int | — |
| minimum | Int | @default(0) |
| maxRedemptions | Int | @default(1000) |
| perOrderMax | Int | @default(1000000) |
| productIds | String[] | @default([]) |
| categoryIds | String[] | @default([]) |
| startsAt | DateTime | — |
| endsAt | DateTime | — |
| active | Boolean | @default(true) |
| createdAt | DateTime | @default(now()) |
| updatedAt | DateTime | @updatedAt |
| redemptions | PromotionRedemption[] | — |

## PromotionRedemption

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| promotionId | String | — |
| promotion | Promotion | @relation(fields:[promotionId],references:[id]) |
| orderId | String | @unique |
| order | Order | @relation(fields:[orderId],references:[id]) |
| amount | Int | — |
| active | Boolean | @default(true) |
| createdAt | DateTime | @default(now()) |

## CashierShift

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| userId | String | — |
| user | User | @relation(fields:[userId],references:[id]) |
| openingCash | Int | — |
| closingCash | Int? | — |
| expectedCash | Int? | — |
| difference | Int? | — |
| openedAt | DateTime | @default(now()) |
| closedAt | DateTime? | — |
| payments | Payment[] | — |
| refunds | Refund[] | — |
| note | String | @default("") |

Indexes / compound constraints: `@@index([userId,closedAt])`.

## AuditLog

| Field | Type | Constraints / relationship |
| --- | --- | --- |
| id | String | @id @default(cuid()) |
| actorId | String? | — |
| actor | User? | @relation(fields:[actorId],references:[id]) |
| action | String | — |
| entity | String | — |
| entityId | String? | — |
| details | Json | — |
| createdAt | DateTime | @default(now()) |

Indexes / compound constraints: `@@index([createdAt])`.

## Critical database invariants

- Unique daily queue numbers, daily counter rows, checkout keys, payment provider IDs, refund keys and receipt/order relationships.
- Ingredient stock and reservations are nonnegative; reservations never exceed stock. Recipe and reservation quantities are positive.
- Monetary totals equal subtotal minus discount plus configured tax; refunds cannot exceed the order total. Item line totals equal unit price times quantity.
- Order/preparation and payment statuses use checked value sets. Modifier minimum/maximum bounds and nonnegative prices are checked.
- A partial unique index permits only one open shift per cashier. Refunds point to the shift returning cash, independently of the payment-collection shift.
- Historical products, modifiers, accounts, suppliers and categories are retained through archive/deactivation workflows. There is no transaction deletion endpoint.

All financial fields are integer minor currency units; inventory quantities use whole configured units. Timestamp fields are PostgreSQL timestamps stored through Prisma DateTime. The business timezone is applied when assigning queue days and displaying/reporting records.
