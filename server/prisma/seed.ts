import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';
import { synchronizeCatalog } from './catalog.js';
import { catalogProducts, ingredientDefinitions } from './catalog-data.js';
import { databaseConnectionString } from '../src/database-config.js';
import { randomUUID, randomBytes } from 'node:crypto';
import { permissions } from '../../shared/domain.js';
import { createOrder, verifyPayment, transitionOrder } from '../src/orders.js';
import { transaction } from '../src/db.js';
import { businessDay } from '../src/config.js';
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseConnectionString(process.env.DATABASE_URL!) }),
});
const password = process.env.SEED_PASSWORD;
if (!password || password.length < 12)
  throw new Error('Set SEED_PASSWORD to at least 12 characters.');
if (
  process.env.NODE_ENV === 'production' &&
  (password === 'DineFlow2026!' || process.env.SEED_DEMO_DATA === 'true')
)
  throw new Error('Production seed requires a unique password and no demo data.');
async function main() {
  for (const [roleId, grants] of Object.entries(permissions)) {
    await db.role.upsert({
      where: { id: roleId },
      create: { id: roleId, name: roleId },
      update: {},
    });
    for (const id of new Set([...grants, 'session:use'])) {
      await db.permission.upsert({ where: { id }, create: { id }, update: {} });
      await db.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId: id } },
        create: { roleId, permissionId: id },
        update: {},
      });
    }
  }
  const passwordHash = await bcrypt.hash(password!, 12);
  for (const [roleId, name] of [
    ['ADMIN', 'Alex Rivera'],
    ['MANAGER', 'Sam Santos'],
    ['CASHIER', 'Jamie Cruz'],
    ['KITCHEN', 'Chef Miguel'],
  ])
    await db.user.upsert({
      where: { email: `${roleId.toLowerCase()}@dineflow.local` },
      create: { name, email: `${roleId.toLowerCase()}@dineflow.local`, roleId, passwordHash },
      update: {},
    });
  await db.restaurantSettings.upsert({ where: { id: 'main' }, create: { id: 'main' }, update: {} });
  const existingCatalog = await db.product.count();
  const catalog = await synchronizeCatalog(db);
  if (existingCatalog) {
    console.log('Catalog release checked; preserved existing operational data.');
    return;
  }
  const products = catalog.products;
  const categories = await db.category.findMany({ orderBy: { sortOrder: 'asc' } });
  await db.kiosk.create({ data: { name: 'Kiosk 01', location: 'Main entrance' } });
  const suppliers = await Promise.all(
    [
      ['Metro Fresh Foods', '0917 555 0101'],
      ['Harvest & Co.', '0918 555 0202'],
      ['Golden Pantry Supply', '0919 555 0303'],
    ].map(([name, contact], i) =>
      db.supplier.create({ data: { name, contact, email: `orders${i + 1}@example.com` } }),
    ),
  );
  for (const [i, ingredient] of (
    await db.ingredient.findMany({ orderBy: { sku: 'asc' } })
  ).entries())
    await db.ingredient.update({
      where: { id: ingredient.id },
      data: { supplierId: suppliers[i % 3].id },
    });
  await db.promotion.create({
    data: {
      name: 'A little welcome treat',
      code: 'HELLO10',
      type: 'PERCENT',
      value: 1000,
      minimum: 20000,
      perOrderMax: 10000,
      maxRedemptions: 500,
      startsAt: new Date(Date.now() - 86400000),
      endsAt: new Date(Date.now() + 90 * 86400000),
    },
  });
  await db.promotion.create({
    data: {
      name: 'Barkada savings',
      code: 'BARKADA50',
      type: 'FIXED',
      value: 5000,
      minimum: 50000,
      maxRedemptions: 200,
      startsAt: new Date(Date.now() - 86400000),
      endsAt: new Date(Date.now() + 30 * 86400000),
      categoryIds: [categories[8].id],
    },
  });
  if (process.env.SEED_DEMO_DATA !== 'true') {
    console.log('Catalog and accounts seeded without demonstration sales.');
    return;
  }
  const cashier = await db.user.findUniqueOrThrow({ where: { email: 'cashier@dineflow.local' } });
  const shift = await db.cashierShift.create({ data: { userId: cashier.id, openingCash: 200000 } });
  // Explicitly fictional historical records, persisted and included in actual-record reports.
  for (let day = 13; day >= 1; day--)
    for (let j = 0; j < 6; j++) {
      const p = products[(day * 3 + j * 5) % products.length];
      const quantity = (j % 3) + 1;
      const createdAt = new Date(Date.now() - day * 86400000);
      createdAt.setUTCHours(2 + j * 2, j * 7, 0, 0);
      const dayKey = businessDay(createdAt);
      const counter = await db.queueCounter.upsert({
        where: { day: dayKey },
        create: { day: dayKey, sequence: 1 },
        update: { sequence: { increment: 1 } },
      });
      const reference = `DEMO-${dayKey}-${counter.sequence}`;
      const total = p.price * quantity;
      await db.order.create({
        data: {
          reference,
          businessDay: dayKey,
          queueNumber: counter.sequence,
          idempotencyKey: randomUUID(),
          requestHash: 'seed',
          accessHash: 'inaccessible-demo-history',
          dining: j % 2 ? 'TAKE_OUT' : 'DINE_IN',
          status: 'COMPLETED',
          paymentStatus: 'PAID',
          paymentMethod: j % 3 ? 'CASH' : 'GCASH',
          subtotal: total,
          total,
          expiresAt: createdAt,
          createdAt,
          paidAt: createdAt,
          preparingAt: new Date(+createdAt + 60000),
          readyAt: new Date(+createdAt + (8 + j) * 60000),
          completedAt: new Date(+createdAt + (10 + j) * 60000),
          items: {
            create: {
              productId: p.id,
              name: p.name,
              imageUrl: p.imageUrl,
              unitPrice: p.price,
              quantity,
              lineTotal: total,
              stationName: 'Main kitchen',
              ready: true,
            },
          },
          payments: {
            create: {
              method: j % 3 ? 'CASH' : 'GCASH',
              status: 'PAID',
              amount: total,
              received: total,
              change: 0,
              providerId: `seed_${randomUUID()}`,
              cashierId: cashier.id,
              createdAt,
            },
          },
          history: {
            create: [
              { to: 'PENDING_PAYMENT', createdAt },
              { from: 'PENDING_PAYMENT', to: 'QUEUED', createdAt },
              { from: 'QUEUED', to: 'PREPARING', createdAt: new Date(+createdAt + 60000) },
              { from: 'PREPARING', to: 'READY', createdAt: new Date(+createdAt + 600000) },
              { from: 'READY', to: 'COMPLETED', createdAt: new Date(+createdAt + 720000) },
            ],
          },
          receipt: {
            create: {
              number: `R-${reference}`,
              branding: {
                name: 'DineFlow',
                address: '24 Mabini Street, Makati City',
                phone: '(02) 8123 4567',
                currency: 'PHP',
              },
            },
          },
        },
      });
    }
  const actor = {
    id: cashier.id,
    name: cashier.name,
    email: cashier.email,
    roleId: 'ADMIN',
    permissions: ['*'],
    sessionId: 'seed',
    csrfToken: 'seed',
  };
  for (let j = 0; j < 8; j++) {
    const p = products[[0, 4, 12, 15, 1, 8, 23, 19][j]];
    const order = await createOrder({
      idempotencyKey: randomUUID(),
      accessToken: randomBytes(32).toString('hex'),
      dining: j % 2 ? 'TAKE_OUT' : 'DINE_IN',
      paymentMethod: 'CASH',
      items: [
        {
          productId: p.id,
          quantity: (j % 3) + 1,
          modifierIds: [],
          instructions: j === 1 ? 'Extra crispy, please' : '',
        },
      ],
    });
    if (j < 6) {
      await transaction((tx) => verifyPayment(tx, order.id, cashier.id, order.total));
      if (j < 4) await transitionOrder(order.id, 'PREPARING', actor);
      if (j < 2) await transitionOrder(order.id, 'READY', actor);
    }
  }
  await db.auditLog.create({
    data: {
      action: 'DEMO_SEED',
      entity: 'database',
      details: {
        historicalOrders: 78,
        note: 'Fictional demonstration records. Opening inventory is the baseline after historical consumption.',
        shift: shift.id,
      },
    },
  });
  console.log(
    `Seeded ${catalogProducts.length} products, 9 categories, ${ingredientDefinitions.length} ingredients, 4 roles, 78 historical orders and 8 live orders.`,
  );
}
main().finally(async () => {
  await db.$disconnect();
  const { db: serviceDb } = await import('../src/db.js');
  await serviceDb.$disconnect();
});
