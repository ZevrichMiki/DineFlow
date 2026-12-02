import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createServer, type Server } from 'node:http';
import { randomUUID, createHmac } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { io as clientSocket, type Socket } from 'socket.io-client';
import { createApp } from '../server/src/app.js';
import { attachSockets } from '../server/src/realtime.js';
import { db } from '../server/src/db.js';
import { config, businessDay } from '../server/src/config.js';
import { permissions } from '../shared/domain.js';
import { expireOrders } from '../server/src/orders.js';
import type { Server as SocketServer } from 'socket.io';
let server: Server;
let sockets: SocketServer;
let base: string;
let admin: any, cashier: any;
let ingredient: any, product: any, group: any, option: any, category: any;
const origin = config.APP_ORIGIN;
const auth: Record<string, { agent: any; csrf: string; cookie: string }> = {};
function send(role: string, method: string, path: string, body?: unknown) {
  const req = auth[role].agent[method](path)
    .set('Origin', origin)
    .set('X-CSRF-Token', auth[role].csrf);
  return body ? req.send(body) : req;
}
function body(productId = product.id, extra: Record<string, unknown> = {}) {
  return {
    idempotencyKey: randomUUID(),
    accessToken: randomUUID() + randomUUID(),
    dining: 'DINE_IN',
    paymentMethod: 'CASH',
    items: [{ productId, quantity: 1, modifierIds: [], instructions: '' }],
    ...extra,
  };
}
async function order(extra: Record<string, unknown> = {}, productId = product.id) {
  const payload = body(productId, extra);
  const response = await request(server).post('/api/orders').set('Origin', origin).send(payload);
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return { ...response.body.data, token: payload.accessToken };
}
async function openShift() {
  if (!(await db.cashierShift.findFirst({ where: { userId: cashier.id, closedAt: null } }))) {
    const r = await send('CASHIER', 'post', '/api/shifts', { openingCash: 100000 });
    assert.equal(r.status, 201);
  }
}
async function pay(o: any) {
  await openShift();
  const r = await send('CASHIER', 'post', `/api/orders/${o.id}/cash`, {
    received: o.total + 10000,
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.data;
}
async function status(o: any, value: string, role = 'KITCHEN') {
  const r = await send(
    role,
    'post',
    `/api/${role === 'KITCHEN' ? 'kitchen' : 'orders'}/${o.id}/status`,
    { status: value, reason: 'Integration verification' },
  );
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.data;
}
before(async () => {
  server = createServer(createApp());
  sockets = attachSockets(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
  await db.restaurantSettings.create({ data: { id: 'main' } });
  const hash = await bcrypt.hash('IntegrationTest2026!', 4);
  for (const [id, grants] of Object.entries(permissions)) {
    await db.role.create({ data: { id, name: id } });
    for (const permissionId of new Set([...grants, 'session:use'])) {
      await db.permission.upsert({
        where: { id: permissionId },
        create: { id: permissionId },
        update: {},
      });
      await db.rolePermission.create({ data: { roleId: id, permissionId } });
    }
    const user = await db.user.create({
      data: { name: id, email: `${id.toLowerCase()}@test.local`, roleId: id, passwordHash: hash },
    });
    if (id === 'ADMIN') admin = user;
    if (id === 'CASHIER') cashier = user;
    const agent = request.agent(server);
    const login = await agent
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ email: user.email, password: 'IntegrationTest2026!' });
    assert.equal(login.status, 200);
    auth[id] = {
      agent,
      csrf: login.body.data.csrfToken,
      cookie: (login.headers['set-cookie'] as unknown as string[])
        .map((c) => c.split(';')[0])
        .join('; '),
    };
  }
  category = await db.category.create({ data: { name: 'Test burgers' } });
  ingredient = await db.ingredient.create({
    data: {
      name: 'Patty',
      sku: 'TEST-PATTY',
      category: 'Fresh',
      stock: 1000,
      minimum: 5,
      cost: 2500,
    },
  });
  product = await db.product.create({
    data: {
      name: 'Test Burger',
      description: 'A fixture with a real recipe',
      price: 12900,
      imageUrl: '/assets/burger.jpg',
      categoryId: category.id,
      recipes: { create: { ingredientId: ingredient.id, quantity: 1 } },
    },
  });
  group = await db.modifierGroup.create({
    data: { name: 'Extras', minSelections: 0, maxSelections: 1 },
  });
  option = await db.modifierOption.create({
    data: {
      name: 'Extra patty',
      price: 3500,
      groupId: group.id,
      recipes: { create: { ingredientId: ingredient.id, quantity: 1 } },
    },
  });
  await db.productModifierGroup.create({ data: { productId: product.id, groupId: group.id } });
});
after(async () => {
  await new Promise<void>((resolve) => sockets.close(() => resolve()));
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.$disconnect();
});
test('Daily queue allocation avoids numbers still displayed from the previous business day', async () => {
  const previous = new Date(Date.now() - 86400000);
  await db.order.create({
    data: {
      reference: 'CARRYOVER-FIXTURE',
      businessDay: businessDay(previous),
      queueNumber: 900,
      idempotencyKey: randomUUID(),
      requestHash: 'carryover-fixture',
      accessHash: 'carryover-fixture',
      dining: 'DINE_IN',
      status: 'READY',
      paymentStatus: 'PAID',
      paymentMethod: 'CASH',
      subtotal: 12900,
      total: 12900,
      expiresAt: previous,
      createdAt: previous,
      paidAt: previous,
      preparingAt: previous,
      readyAt: previous,
      items: {
        create: {
          productId: product.id,
          name: product.name,
          imageUrl: product.imageUrl,
          unitPrice: 12900,
          quantity: 1,
          lineTotal: 12900,
          stationName: 'Grill Station',
          ready: true,
        },
      },
      payments: {
        create: {
          method: 'CASH',
          status: 'PAID',
          amount: 12900,
          received: 12900,
          change: 0,
          providerId: 'carryover-fixture',
          cashierId: cashier.id,
        },
      },
    },
  });
  const fresh = await order();
  assert(fresh.queueNumber > 900);
  const active = await db.order.findMany({
    where: { status: { notIn: ['COMPLETED', 'CANCELLED'] } },
    select: { queueNumber: true },
  });
  assert.equal(new Set(active.map((o) => o.queueNumber)).size, active.length);
});
test('Staff login uses HttpOnly cookies and rejects incorrect credentials', async () => {
  assert(auth.ADMIN.cookie.includes('df_access='));
  const r = await send('ADMIN', 'get', '/api/auth/me');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.roleId, 'ADMIN');
  assert(!('passwordHash' in r.body.data));
  const bad = await request(server)
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ email: admin.email, password: 'wrong' });
  assert.equal(bad.status, 401);
  const login = await request(server)
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ email: admin.email, password: 'IntegrationTest2026!' });
  assert(
    (login.headers['set-cookie'] as unknown as string[]).every(
      (s) => s.includes('HttpOnly') && s.includes('SameSite=Strict'),
    ),
  );
});
test('Backend authorization, Origin and CSRF checks protect every staff mutation', async () => {
  assert.equal((await request(server).get('/api/users')).status, 401);
  assert.equal((await send('CASHIER', 'get', '/api/users')).status, 403);
  assert.equal((await send('KITCHEN', 'post', '/api/products', {})).status, 403);
  assert.equal(
    (await auth.ADMIN.agent.post('/api/categories').set('Origin', origin).send({ name: 'No csrf' }))
      .status,
    403,
  );
  assert.equal((await request(server).post('/api/orders').send(body())).status, 403);
  assert.equal((await send('CASHIER', 'get', '/api/reports')).status, 403);
});
test('Product creation, editing and archiving preserve historical order snapshots', async () => {
  const created = await send('ADMIN', 'post', '/api/products', {
    name: 'Editable product',
    description: 'Original description',
    price: 10000,
    categoryId: category.id,
    imageUrl: '/assets/burger.jpg',
  });
  assert.equal(created.status, 201);
  const o = await order({}, created.body.data.id);
  const edited = await send('ADMIN', 'patch', `/api/products/${created.body.data.id}`, {
    price: 99000,
    name: 'Renamed product',
    archived: true,
  });
  assert.equal(edited.status, 200);
  const item = await db.orderItem.findFirstOrThrow({ where: { orderId: o.id } });
  assert.equal(item.name, 'Editable product');
  assert.equal(item.unitPrice, 10000);
  assert.equal(
    (
      await request(server)
        .post('/api/orders')
        .set('Origin', origin)
        .send(body(created.body.data.id))
    ).status,
    409,
  );
});
test('Customization validates required groups, limits, active options and server-calculated prices', async () => {
  await db.modifierGroup.update({ where: { id: group.id }, data: { minSelections: 1 } });
  assert.equal(
    (await request(server).post('/api/orders').set('Origin', origin).send(body())).status,
    400,
  );
  const o = await order({
    items: [
      { productId: product.id, quantity: 2, modifierIds: [option.id], instructions: 'No onions' },
    ],
  });
  assert.equal(o.total, 32800);
  assert.equal(o.items[0].modifiers[0].name, 'Extra patty');
  assert.equal(o.items[0].instructions, 'No onions');
  assert.equal(
    (
      await request(server)
        .post('/api/orders')
        .set('Origin', origin)
        .send(
          body(product.id, {
            items: [{ productId: product.id, quantity: 1, modifierIds: ['foreign'] }],
          }),
        )
    ).status,
    400,
  );
  await db.modifierGroup.update({ where: { id: group.id }, data: { minSelections: 0 } });
});
test('Duplicate checkout submissions create one order and one set of reservations', async () => {
  const payload = body();
  const responses = await Promise.all(
    Array.from({ length: 5 }, () =>
      request(server).post('/api/orders').set('Origin', origin).send(payload),
    ),
  );
  assert(responses.every((r) => r.status === 201));
  assert.equal(new Set(responses.map((r) => r.body.data.id)).size, 1);
  assert.equal(await db.order.count({ where: { idempotencyKey: payload.idempotencyKey } }), 1);
  const id = responses[0].body.data.id;
  assert.equal(await db.inventoryReservation.count({ where: { orderId: id } }), 1);
  assert.equal(
    (
      await request(server)
        .post('/api/orders')
        .set('Origin', origin)
        .send({ ...payload, dining: 'TAKE_OUT' })
    ).status,
    409,
  );
});
test('Order access tokens and the public queue disclose only permitted data', async () => {
  const o = await order();
  assert.equal((await request(server).get(`/api/orders/${o.id}`)).status, 403);
  const own = await request(server)
    .get(`/api/orders/${o.id}`)
    .set('Authorization', `Bearer ${o.token}`);
  assert.equal(own.status, 200);
  assert(!('accessHash' in own.body.data));
  const queue = await request(server).get('/api/queue');
  assert(
    queue.body.data.every((row: any) => Object.keys(row).sort().join(',') === 'queueNumber,status'),
  );
});
test('Cash payment requires an open shift, computes change, and queues the order exactly once', async () => {
  const o = await order();
  assert.equal(
    (await send('CASHIER', 'post', `/api/orders/${o.id}/cash`, { received: o.total })).status,
    409,
  );
  await openShift();
  assert.equal(
    (await send('CASHIER', 'post', `/api/orders/${o.id}/cash`, { received: o.total - 1 })).status,
    400,
  );
  await pay(o);
  await pay(o);
  const saved = await db.order.findUniqueOrThrow({
    where: { id: o.id },
    include: { payments: true, history: true },
  });
  assert.equal(saved.status, 'QUEUED');
  assert.equal(saved.payments[0].change, 10000);
  assert.equal(saved.history.filter((h) => h.to === 'QUEUED').length, 1);
  assert.equal(saved.payments[0].cashierId, cashier.id);
});
test('Sandbox payment verification requires a valid signed, fresh, matching provider webhook', async () => {
  const o = await order({ paymentMethod: 'GCASH' });
  const p = o.payments[0];
  assert.equal(
    (
      await request(server)
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('x-payment-signature', 'bad')
        .send('{}')
    ).status,
    401,
  );
  const raw = JSON.stringify({
    providerId: p.providerId,
    amount: o.total + 1,
    currency: 'PHP',
    status: 'PAID',
    timestamp: Date.now(),
  });
  const signature = createHmac('sha256', config.PAYMENT_WEBHOOK_SECRET).update(raw).digest('hex');
  assert.equal(
    (
      await request(server)
        .post('/api/payments/webhook')
        .set('Content-Type', 'application/json')
        .set('x-payment-signature', signature)
        .send(raw)
    ).status,
    400,
  );
  const verified = await send('CASHIER', 'post', `/api/payments/${p.id}/sandbox`, {
    status: 'PAID',
  });
  assert.equal(verified.status, 200);
  assert.equal(verified.body.data.mode, 'sandbox');
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status, 'QUEUED');
});
test('Concurrent inventory reservations cannot oversell the final ingredient', async () => {
  const scarce = await db.ingredient.create({
    data: { name: 'Last bun', sku: randomUUID(), category: 'Fresh', stock: 1 },
  });
  const p = await db.product.create({
    data: {
      name: 'Last burger',
      description: 'Concurrency fixture',
      price: 10000,
      imageUrl: '/assets/burger.jpg',
      categoryId: category.id,
      recipes: { create: { ingredientId: scarce.id, quantity: 1 } },
    },
  });
  const result = await Promise.all(
    Array.from({ length: 4 }, () =>
      request(server).post('/api/orders').set('Origin', origin).send(body(p.id)),
    ),
  );
  assert.equal(result.filter((r) => r.status === 201).length, 1);
  assert.equal(result.filter((r) => r.status === 409).length, 3);
  const stock = await db.ingredient.findUniqueOrThrow({ where: { id: scarce.id } });
  assert.equal(stock.stock, 1);
  assert.equal(stock.reserved, 1);
  const menu = await request(server).get('/api/products');
  assert.equal(menu.body.data.find((x: any) => x.id === p.id).available, false);
});
test('Kitchen transitions consume recipe and modifier stock exactly once and update the queue', async () => {
  const before = await db.ingredient.findUniqueOrThrow({ where: { id: ingredient.id } });
  const o = await order({
    items: [{ productId: product.id, quantity: 2, modifierIds: [option.id] }],
  });
  await pay(o);
  const reserved = await db.ingredient.findUniqueOrThrow({ where: { id: ingredient.id } });
  assert.equal(reserved.stock, before.stock);
  assert.equal(reserved.reserved, before.reserved + 4);
  assert.equal(
    (await send('KITCHEN', 'post', `/api/kitchen/${o.id}/status`, { status: 'READY' })).status,
    409,
  );
  await status(o, 'PREPARING');
  assert.equal(
    (await send('KITCHEN', 'post', `/api/kitchen/${o.id}/status`, { status: 'PREPARING' })).status,
    409,
  );
  const consumed = await db.ingredient.findUniqueOrThrow({ where: { id: ingredient.id } });
  assert.equal(consumed.stock, before.stock - 4);
  assert.equal(consumed.reserved, before.reserved);
  assert.equal(
    await db.inventoryTransaction.count({ where: { orderId: o.id, type: 'CONSUMPTION' } }),
    1,
  );
  const item = o.items[0];
  assert.equal(
    (await send('KITCHEN', 'post', `/api/kitchen/${o.id}/items/${item.id}/ready`, {})).status,
    200,
  );
  await status(o, 'READY');
  const queue = await request(server).get('/api/queue');
  assert(queue.body.data.some((x: any) => x.queueNumber === o.queueNumber && x.status === 'READY'));
  await status(o, 'COMPLETED');
  assert(
    !(await request(server).get('/api/queue')).body.data.some(
      (x: any) => x.queueNumber === o.queueNumber,
    ),
  );
});
test('Unpaid edits replace reservations transactionally and preserve the same queue number', async () => {
  const o = await order();
  const r = await send('CASHIER', 'put', `/api/orders/${o.id}`, {
    items: [{ productId: product.id, quantity: 3, modifierIds: [] }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.total, 38700);
  assert.equal(r.body.data.queueNumber, o.queueNumber);
  assert.equal(
    (await db.inventoryReservation.findFirstOrThrow({ where: { orderId: o.id } })).quantity,
    3,
  );
});
test('Cancellations and expiration release reservations but never restore consumed stock', async () => {
  const o = await order();
  await status(o, 'CANCELLED', 'CASHIER');
  assert.equal(
    (await db.inventoryReservation.findFirstOrThrow({ where: { orderId: o.id } })).status,
    'RELEASED',
  );
  const expired = await order();
  await db.order.update({
    where: { id: expired.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  assert.equal(await expireOrders(), 1);
  assert.equal(
    (await db.order.findUniqueOrThrow({ where: { id: expired.id } })).paymentStatus,
    'EXPIRED',
  );
  const prepared = await order();
  await pay(prepared);
  await status(prepared, 'PREPARING');
  const stock = await db.ingredient.findUniqueOrThrow({ where: { id: ingredient.id } });
  assert.equal(
    (
      await send('CASHIER', 'post', `/api/orders/${prepared.id}/status`, {
        status: 'CANCELLED',
        reason: 'Not authorized',
      })
    ).status,
    403,
  );
  await status(prepared, 'CANCELLED', 'ADMIN');
  assert.equal(
    (await db.ingredient.findUniqueOrThrow({ where: { id: ingredient.id } })).stock,
    stock.stock,
  );
});
test('Discounts enforce eligibility, minimum spend and atomic redemption limits', async () => {
  const promo = await db.promotion.create({
    data: {
      name: 'One use',
      code: 'TEST10',
      type: 'PERCENT',
      value: 1000,
      minimum: 10000,
      maxRedemptions: 1,
      startsAt: new Date(Date.now() - 10000),
      endsAt: new Date(Date.now() + 86400000),
    },
  });
  const results = await Promise.all([
    order({ coupon: promo.code }),
    request(server)
      .post('/api/orders')
      .set('Origin', origin)
      .send(body(product.id, { coupon: promo.code })),
  ]);
  assert.equal(results[0].discount, 1290);
  assert.equal((results[1] as any).status, 400);
  const manual = await order();
  assert.equal(
    (
      await send('CASHIER', 'post', `/api/orders/${manual.id}/discount`, {
        amount: 1000,
        reason: 'Unauthorized',
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await send('ADMIN', 'post', `/api/orders/${manual.id}/discount`, {
        amount: 1000,
        reason: 'Manager goodwill',
      })
    ).status,
    200,
  );
});
test('Refund processing preserves history, enforces remaining balance and is idempotent', async () => {
  const o = await order();
  await pay(o);
  await status(o, 'CANCELLED', 'ADMIN');
  const payload = {
    orderId: o.id,
    amount: 5000,
    reason: 'Customer requested refund',
    idempotencyKey: randomUUID(),
    cashReturned: true,
  };
  assert.equal((await send('ADMIN', 'post', '/api/refunds', payload)).status, 409);
  const drawer = await send('ADMIN', 'post', '/api/shifts', { openingCash: 100000 });
  assert.equal(drawer.status, 201);
  const first = await send('ADMIN', 'post', '/api/refunds', payload);
  assert.equal(first.status, 201);
  assert.equal(first.body.data.shiftId, drawer.body.data.id);
  const second = await send('ADMIN', 'post', '/api/refunds', payload);
  assert.equal(second.body.data.id, first.body.data.id);
  assert.equal(
    (await db.order.findUniqueOrThrow({ where: { id: o.id } })).paymentStatus,
    'PARTIALLY_REFUNDED',
  );
  assert.equal(
    (
      await send('ADMIN', 'post', '/api/refunds', {
        ...payload,
        idempotencyKey: randomUUID(),
        amount: o.total,
      })
    ).status,
    400,
  );
  const closed = await send('ADMIN', 'post', `/api/shifts/${drawer.body.data.id}/close`, {
    closingCash: 95000,
    note: 'Refund drawer reconciliation',
  });
  assert.equal(closed.status, 200);
  assert.equal(closed.body.data.expectedCash, 95000);
});
test('Sales reports reconcile with persisted orders and exclude unpaid/cancelled revenue', async () => {
  const r = await send('ADMIN', 'get', `/api/reports?from=${businessDay()}&to=${businessDay()}`);
  assert.equal(r.status, 200);
  const orders = await db.order.findMany({ where: { businessDay: businessDay() } });
  const recognized = orders.filter(
    (o) =>
      o.status !== 'CANCELLED' &&
      ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(o.paymentStatus),
  );
  assert.equal(
    r.body.data.kpis.sales,
    recognized.reduce((n, o) => n + o.total - o.refunded, 0),
  );
  assert.equal(r.body.data.kpis.totalOrders, orders.length);
  assert.equal(r.body.data.hourly.length, 24);
  const csv = await send('ADMIN', 'get', '/api/reports/export.csv');
  assert.equal(csv.status, 200);
  assert(csv.text.includes('net_centavos'));
  const pdf = await send('ADMIN', 'get', '/api/reports/export.pdf');
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers['content-type'], 'application/pdf');
  assert(Buffer.from(pdf.body).subarray(0, 4).equals(Buffer.from('%PDF')));
});
test('Real-time kitchen and queue notifications resynchronize from authoritative records without private broadcasts', async () => {
  let publicClient: Socket | undefined, staffClient: Socket | undefined;
  try {
    publicClient = clientSocket(base, {
      transports: ['websocket'],
      extraHeaders: { Origin: origin },
      forceNew: true,
    });
    staffClient = clientSocket(base, {
      transports: ['websocket'],
      extraHeaders: { Origin: origin, Cookie: auth.CASHIER.cookie },
      forceNew: true,
    });
    await Promise.all([
      new Promise<void>((r) => publicClient!.on('sync', () => r())),
      new Promise<void>((r) => staffClient!.on('sync', () => r())),
    ]);
    let leaked = false;
    publicClient.on('orders:created', () => {
      leaked = true;
    });
    const queueEvent = new Promise<any>((r) => publicClient!.once('queue:updated', r));
    const staffEvent = new Promise<any>((r) => staffClient!.once('orders:created', r));
    const o = await order();
    assert.deepEqual(await staffEvent, { resync: true });
    assert.deepEqual(await queueEvent, { resync: true });
    assert.equal(leaked, false);
    await pay(o);
    const kitchenOrders = await send('KITCHEN', 'get', '/api/kitchen');
    assert(kitchenOrders.body.data.some((x: any) => x.id === o.id));
  } finally {
    publicClient?.disconnect();
    staffClient?.disconnect();
  }
});
test('Stock adjustments cannot violate reservations and shift close reconciles actual cash collections', async () => {
  const o = await order();
  const ing = await db.ingredient.findUniqueOrThrow({ where: { id: ingredient.id } });
  const denied = await send('ADMIN', 'post', `/api/inventory/${ingredient.id}/movements`, {
    type: 'ADJUSTMENT',
    quantity: 0,
    note: 'Should not remove reserved stock',
  });
  assert.equal(denied.status, 409);
  assert.equal(
    (await db.ingredient.findUniqueOrThrow({ where: { id: ingredient.id } })).stock,
    ing.stock,
  );
  await pay(o);
  const shift = await db.cashierShift.findFirstOrThrow({
    where: { userId: cashier.id, closedAt: null },
  });
  const close = await send('CASHIER', 'post', `/api/shifts/${shift.id}/close`, {
    closingCash: 100000,
    note: 'Test reconciliation',
  });
  assert.equal(close.status, 200);
  assert(Number.isSafeInteger(close.body.data.expectedCash));
  assert.equal(close.body.data.difference, 100000 - close.body.data.expectedCash);
});

test('Reviewed totals and database constraints prevent price races and negative stock', async () => {
  const payload = body(product.id, { expectedTotal: 1 });
  const rejected = await request(server).post('/api/orders').set('Origin', origin).send(payload);
  assert.equal(rejected.status, 409);
  assert.equal(await db.order.count({ where: { idempotencyKey: payload.idempotencyKey } }), 0);
  await assert.rejects(db.ingredient.update({ where: { id: ingredient.id }, data: { stock: -1 } }));
});
test('Refresh token rotation rejects replay and logout revokes the access session', async () => {
  const agent = request.agent(server);
  const login = await agent
    .post('/api/auth/login')
    .set('Origin', origin)
    .send({ email: admin.email, password: 'IntegrationTest2026!' });
  assert.equal(login.status, 200);
  const original = (login.headers['set-cookie'] as unknown as string[])
    .find((c: string) => c.startsWith('df_refresh='))!
    .split(';')[0];
  const refreshed = await agent.post('/api/auth/refresh').set('Origin', origin);
  assert.equal(refreshed.status, 200);
  assert.equal(
    (await request(server).post('/api/auth/refresh').set('Origin', origin).set('Cookie', original))
      .status,
    401,
  );
  assert.equal(
    (
      await agent
        .post('/api/auth/logout')
        .set('Origin', origin)
        .set('X-CSRF-Token', login.body.data.csrfToken)
    ).status,
    200,
  );
  assert.equal((await agent.get('/api/auth/me')).status, 401);
});
test('Management sorting and inventory reporting use database values and reject unsafe fields', async () => {
  const sorted = await send(
    'ADMIN',
    'get',
    '/api/manage/products?sort=price&direction=desc&limit=2',
  );
  assert.equal(sorted.status, 200);
  assert(sorted.body.data[0].price >= sorted.body.data[1].price);
  assert.equal((await send('ADMIN', 'get', '/api/manage/products?sort=passwordHash')).status, 400);
  const report = await send('ADMIN', 'get', '/api/reports');
  assert(report.body.data.consumption.some((r: any) => r.name === 'Patty' && r.quantity > 0));
  assert.equal((await send('ADMIN', 'get', '/api/reports/inventory.csv')).status, 200);
  assert.equal(
    (await send('ADMIN', 'get', '/api/reports?from=2026-02-30&to=2026-03-10')).status,
    400,
  );
});

test('Restaurant tables enforce row security while the server owner retains authorized access', async () => {
  const tables = await db.$queryRaw<Array<{ tablename: string; rowsecurity: boolean }>>`
    SELECT tablename, rowsecurity FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  `;
  assert.equal(tables.length, 32);
  assert(
    tables.every((table) => table.rowsecurity),
    'Every restaurant table must enable RLS.',
  );
  assert((await db.user.count()) > 0, 'The server database role must retain access.');
  assert.equal((await send('ADMIN', 'get', '/api/orders')).status, 200);
});

test('Catalog release adopts starter products once and preserves prices, stock, custom recipes and order history', async () => {
  const { synchronizeCatalog } = await import('../server/prisma/catalog.js');
  const { catalogProducts, ingredientDefinitions, legacyRecipe } =
    await import('../server/prisma/catalog-data.js');
  const burgers = await db.category.create({ data: { name: 'Burgers' } });
  const ids = new Map<string, string>();
  for (const definition of ingredientDefinitions.slice(0, 5)) {
    const row = await db.ingredient.create({
      data: {
        name: definition.name,
        sku: definition.sku,
        category: 'Fresh',
        unit: definition.unit,
        stock: 731,
        reserved: 2,
        cost: 777,
        minimum: 23,
      },
    });
    ids.set(definition.key, row.id);
  }
  const classic = await db.product.create({
    data: {
      name: 'Classic Cheeseburger',
      description: 'Original starter burger',
      categoryId: burgers.id,
      price: 13700,
      available: false,
      imageUrl: '/assets/burger.jpg',
      recipes: {
        create: Object.entries(legacyRecipe(0, 0, 'Classic Cheeseburger')).map(
          ([key, quantity]) => ({ ingredientId: ids.get(key)!, quantity }),
        ),
      },
      images: { create: { url: '/assets/burger.jpg', alt: 'Old starter image' } },
    },
  });
  const customRecipeProduct = await db.product.create({
    data: {
      name: 'Chicken Fillet Sandwich',
      description: 'Staff custom recipe',
      categoryId: burgers.id,
      price: 17100,
      imageUrl: '/assets/burger.jpg',
      recipes: { create: { ingredientId: ingredient.id, quantity: 2 } },
    },
  });
  const history = await db.orderItem.findMany({ orderBy: { id: 'asc' } });
  const stock = await db.ingredient.findUniqueOrThrow({ where: { id: ids.get('bun') } });
  const users = await db.user.count();
  const result = await synchronizeCatalog(db);
  assert.equal(result.applied, true);
  assert.equal(result.created, 52);
  assert.equal(result.updated, 2);
  const upgraded = await db.product.findUniqueOrThrow({
    where: { id: classic.id },
    include: { recipes: { include: { ingredient: true } } },
  });
  assert.equal(upgraded.price, 13700);
  assert.equal(upgraded.available, false);
  assert.equal(upgraded.imageUrl, '/assets/products/classic-cheeseburger.webp');
  assert.equal(upgraded.recipes.find((row) => row.ingredient.name === 'Tomato')?.quantity, 30);
  assert.deepEqual(await db.ingredient.findUniqueOrThrow({ where: { id: stock.id } }), stock);
  assert.deepEqual(await db.orderItem.findMany({ orderBy: { id: 'asc' } }), history);
  assert.equal(await db.user.count(), users);
  const custom = await db.product.findUniqueOrThrow({
    where: { id: customRecipeProduct.id },
    include: { recipes: true },
  });
  assert.equal(custom.description, 'Staff custom recipe');
  assert.equal(custom.price, 17100);
  assert.deepEqual(
    custom.recipes.map((row) => [row.ingredientId, row.quantity]),
    [[ingredient.id, 2]],
  );
  assert.equal(
    await db.product.count({ where: { name: { in: catalogProducts.map((p) => p.name) } } }),
    54,
  );
  await db.product.update({
    where: { id: classic.id },
    data: { price: 14100, imageUrl: '/assets/fallback.svg' },
  });
  assert.equal((await synchronizeCatalog(db)).applied, false);
  const edited = await db.product.findUniqueOrThrow({ where: { id: classic.id } });
  assert.equal(edited.price, 14100);
  assert.equal(edited.imageUrl, '/assets/fallback.svg');
  assert.equal(await db.auditLog.count({ where: { action: 'CATALOG_RELEASE' } }), 1);
});

test('New combo checkout reserves six nuggets, fries and exactly the selected drink', async () => {
  const combo = await db.product.findFirstOrThrow({
    where: { name: 'Nuggets & Fries Combo' },
    include: { modifierGroups: { include: { group: { include: { options: true } } } } },
  });
  const mango = combo.modifierGroups
    .flatMap((row) => row.group.options)
    .find((option) => option.name === 'Mango Cooler')!;
  const payload = body(combo.id, {
    items: [{ productId: combo.id, quantity: 1, modifierIds: [mango.id], instructions: '' }],
  });
  const response = await request(server).post('/api/orders').set('Origin', origin).send(payload);
  assert.equal(response.status, 201, JSON.stringify(response.body));
  assert.equal(response.body.data.total, combo.price + 3000);
  const reservations = await db.inventoryReservation.findMany({
    where: { orderId: response.body.data.id },
    include: { ingredient: true },
  });
  const quantities = Object.fromEntries(
    reservations.map((row) => [row.ingredient.name, row.quantity]),
  );
  assert.equal(quantities.Nugget, 6);
  assert.equal(quantities['French Fries'], 120);
  assert.equal(quantities['Mango Puree'], 30);
  assert.equal(quantities['Food Grade Ice'], 150);
  assert.equal(quantities['Tea Concentrate'], undefined);
  assert.equal(quantities['Burger Bun'], undefined);
  const cancelled = await send('ADMIN', 'post', `/api/orders/${response.body.data.id}/status`, {
    status: 'CANCELLED',
    reason: 'Catalog integration verification',
  });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
  assert(
    (await db.inventoryReservation.findMany({ where: { orderId: response.body.data.id } })).every(
      (row) => row.status === 'RELEASED',
    ),
  );
});
