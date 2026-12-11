import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../server/src/app.js';
import { db } from '../server/src/db.js';
import { config } from '../server/src/config.js';
import { expireOrders } from '../server/src/orders.js';
import {
  PayMongoClient,
  PayMongoError,
  trustedCheckoutUrl,
  verifyPayMongoSignature,
  parsePayMongoEvent,
} from '../server/src/paymongo.js';

const fakeKey = 'sk_test_fixture_only_not_a_real_secret';
const signingSecret = 'fixture_webhook_key_not_a_real_secret_2026';
const savedConfig = {
  PAYMENT_MODE: config.PAYMENT_MODE,
  PAYMONGO_SECRET_KEY: config.PAYMONGO_SECRET_KEY,
  PAYMONGO_WEBHOOK_SECRET: config.PAYMONGO_WEBHOOK_SECRET,
  PAYMONGO_ENABLED_METHODS: config.PAYMONGO_ENABLED_METHODS,
};
const originalFetch = globalThis.fetch;
let server: Server, ingredientId: string, productId: string;
let admin: ReturnType<typeof request.agent>, csrf: string;
let sequence = 0,
  sessionPosts = 0,
  refundPosts = 0,
  lostNextResponse = false,
  failNextSessionRead = false,
  failNextExpire = false,
  rejectNextRefundBalance = false;
let creationStarted: (() => void) | undefined, creationRelease: (() => void) | undefined;
const sessions = new Map<string, any>(),
  charges = new Map<string, any>(),
  refunds = new Map<string, any>();
const providerRequests: { method: string; path: string; body: any }[] = [];
function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
function signature(raw: Buffer, live = false, stamp = Math.floor(Date.now() / 1000)) {
  const digest = createHmac('sha256', signingSecret)
    .update(String(stamp) + '.')
    .update(raw)
    .digest('hex');
  return `t=${stamp},te=${live ? '' : digest},li=${live ? digest : ''}`;
}
async function providerFetch(input: string | URL | Request, init?: RequestInit) {
  const url = new URL(String(input)),
    method = init?.method ?? 'GET';
  assert.equal(url.origin, 'https://api.paymongo.com');
  assert.equal(
    new Headers(init?.headers).get('authorization'),
    'Basic ' + Buffer.from(fakeKey + ':').toString('base64'),
  );
  const body = init?.body ? JSON.parse(String(init.body)).data.attributes : undefined;
  providerRequests.push({ method, path: url.pathname, body });
  if (method === 'POST' && url.pathname === '/v2/checkout_sessions') {
    sessionPosts++;
    const id = 'cs_fixture' + ++sequence;
    const item = {
      id,
      type: 'checkout_session',
      attributes: {
        ...body,
        status: 'active',
        livemode: false,
        checkout_url: 'https://checkout.paymongo.com/' + id + '#fixture',
        payments: [],
      },
    };
    sessions.set(id, item);
    if (creationStarted) {
      const notify = creationStarted;
      creationStarted = undefined;
      notify();
      await new Promise<void>((resolve) => {
        creationRelease = resolve;
      });
    }
    if (lostNextResponse) {
      lostNextResponse = false;
      throw new TypeError('Simulated connection lost after provider creation');
    }
    return json({
      data: {
        id,
        type: 'checkout_session',
        attributes: { livemode: false, checkout_url: item.attributes.checkout_url },
      },
    });
  }
  const sessionMatch = /^\/v1\/checkout_sessions\/(cs_[A-Za-z0-9]+)(\/expire)?$/.exec(url.pathname);
  if (sessionMatch) {
    const item = sessions.get(sessionMatch[1]);
    assert(item, 'Unknown fixture checkout');
    if (method === 'GET' && failNextSessionRead) {
      failNextSessionRead = false;
      throw new TypeError('Session read unavailable after successful creation');
    }
    if (sessionMatch[2]) {
      if (failNextExpire) {
        failNextExpire = false;
        throw new TypeError('Expiry temporarily unavailable');
      }
      if (
        item.inFlight ||
        item.attributes.payments.some((p: any) => p.attributes.status === 'paid')
      )
        return json({ errors: [{ code: 'checkout_processing' }] }, 400);
      item.attributes.status = 'expired';
    }
    return json({ data: item });
  }
  if (method === 'GET' && url.pathname.startsWith('/v1/payments/')) {
    const item = charges.get(url.pathname.split('/').pop()!);
    assert(item, 'Unknown fixture charge');
    return json({ data: item });
  }
  if (method === 'POST' && url.pathname === '/v1/refunds') {
    refundPosts++;
    if (rejectNextRefundBalance) {
      rejectNextRefundBalance = false;
      return json(
        {
          errors: [
            { code: 'available_balance_insufficient', detail: 'private_provider_detail_fixture' },
          ],
        },
        400,
      );
    }
    const item = {
      id: 'ref_fixture' + ++sequence,
      attributes: { ...body, currency: 'PHP', livemode: false, status: 'pending' },
    };
    refunds.set(item.id, item);
    charges.get(body.payment_id).attributes.refunds.push(item);
    return json({ data: item });
  }
  if (method === 'GET' && url.pathname.startsWith('/v1/refunds/'))
    return json({ data: refunds.get(url.pathname.split('/').pop()!) });
  throw new Error('Unexpected provider request: ' + method + ' ' + url.pathname);
}
function markPaid(id: string) {
  const session = sessions.get(id);
  assert(session);
  const charge: any = {
    id: 'pay_fixture' + ++sequence,
    attributes: {
      amount: session.attributes.line_items[0].amount,
      currency: 'PHP',
      livemode: false,
      status: 'paid',
      source: { type: session.attributes.payment_method_types[0] },
      refunds: [],
    },
  };
  session.attributes.payments = [charge];
  charges.set(charge.id, charge);
  return charge;
}
async function notify(type: string, id: string, signed = true, modern = false) {
  const event = { type, livemode: false, data: { id } };
  const raw = Buffer.from(
    JSON.stringify(
      modern
        ? { event_type: 'send.webhook', data: event }
        : { data: { id: 'evt_fixture', type: 'event', attributes: event } },
    ),
  );
  return request(server)
    .post('/api/payments/paymongo/webhook')
    .set('Content-Type', 'application/json')
    .set('Paymongo-Signature', signed ? signature(raw) : 'invalid')
    .send(raw.toString());
}
async function makeOrder(method = 'GCASH') {
  const token = randomUUID() + randomUUID();
  const response = await request(server)
    .post('/api/orders')
    .set('Origin', config.APP_ORIGIN)
    .send({
      idempotencyKey: randomUUID(),
      accessToken: token,
      dining: 'DINE_IN',
      paymentMethod: method,
      items: [{ productId, quantity: 1 }],
    });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return { order: response.body.data, token };
}
function customer(path: string, token: string, body?: Record<string, unknown>) {
  const req = request(server)
    .post('/api' + path)
    .set('Origin', config.APP_ORIGIN)
    .set('Authorization', 'Bearer ' + token);
  return body ? req.send(body) : req;
}
function staff(path: string, body: Record<string, unknown>) {
  return admin
    .post('/api' + path)
    .set('Origin', config.APP_ORIGIN)
    .set('X-CSRF-Token', csrf)
    .send(body);
}
async function prepared(method = 'GCASH') {
  const entry = await makeOrder(method);
  const response = await customer(`/orders/${entry.order.id}/payment-session`, entry.token);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  const payment = await db.payment.findFirstOrThrow({ where: { orderId: entry.order.id } });
  return { ...entry, sessionId: payment.providerId };
}

before(async () => {
  assert.equal(
    config.NODE_ENV,
    'test',
    'Run these tests through npm test against its disposable database.',
  );
  assert.match(new URL(config.DATABASE_URL).pathname, /^\/dineflow_test_/);
  Object.assign(config, {
    PAYMENT_MODE: 'paymongo_test',
    PAYMONGO_SECRET_KEY: fakeKey,
    PAYMONGO_WEBHOOK_SECRET: signingSecret,
    PAYMONGO_ENABLED_METHODS: ['GCASH', 'MAYA', 'CARD', 'QRPH'],
  });
  globalThis.fetch = providerFetch as typeof fetch;
  await db.restaurantSettings.upsert({
    where: { id: 'main' },
    update: { currency: 'PHP', taxBps: 0 },
    create: { id: 'main' },
  });
  await db.permission.upsert({ where: { id: '*' }, update: {}, create: { id: '*' } });
  const role = await db.role.create({
    data: {
      id: 'PAYMENT_FIXTURE',
      name: 'Payment fixture administrator',
      permissions: { create: { permissionId: '*' } },
    },
  });
  const password = 'PaymentFixture2026!';
  await db.user.create({
    data: {
      name: 'Payment test operator',
      email: 'payment-fixture@dineflow.test',
      passwordHash: await bcrypt.hash(password, 4),
      roleId: role.id,
    },
  });
  const category = await db.category.create({ data: { name: 'Payment fixture dishes' } });
  const ingredient = await db.ingredient.create({
    data: {
      name: 'Payment fixture ingredient',
      sku: 'PM-FIXTURE',
      category: 'Test',
      unit: 'piece',
      stock: 100000,
      minimum: 1,
      cost: 100,
    },
  });
  ingredientId = ingredient.id;
  const product = await db.product.create({
    data: {
      name: 'Payment fixture meal',
      description: 'Isolated payment fixture',
      imageUrl: '/assets/fallback.svg',
      price: 12345,
      categoryId: category.id,
      recipes: { create: { ingredientId, quantity: 1 } },
    },
  });
  productId = product.id;
  server = createServer(createApp());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  admin = request.agent(server);
  const login = await admin
    .post('/api/auth/login')
    .set('Origin', config.APP_ORIGIN)
    .send({ email: 'payment-fixture@dineflow.test', password });
  assert.equal(login.status, 200);
  csrf = login.body.data.csrfToken;
});
after(async () => {
  creationRelease?.();
  globalThis.fetch = originalFetch;
  Object.assign(config, savedConfig);
  if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  await db.$disconnect();
});

test('PayMongo signatures bind raw bytes, freshness and the correct test/live environment', () => {
  const raw = Buffer.from('{"test":true}');
  assert(verifyPayMongoSignature(raw, signature(raw), signingSecret, false));
  assert(!verifyPayMongoSignature(raw, signature(raw), signingSecret, true));
  assert(
    !verifyPayMongoSignature(Buffer.from('{"test":false}'), signature(raw), signingSecret, false),
  );
  assert(
    !verifyPayMongoSignature(
      raw,
      signature(raw, false, Math.floor(Date.now() / 1000) - 301),
      signingSecret,
      false,
    ),
  );
  assert(!verifyPayMongoSignature(raw, signature(raw) + ',te=bad', signingSecret, false));
  assert.throws(() => trustedCheckoutUrl('https://checkout.paymongo.com.attacker.test/'));
  assert.throws(() => trustedCheckoutUrl('http://checkout.paymongo.com/'));
  assert.throws(() => trustedCheckoutUrl('https://secret@checkout.paymongo.com/'));
  assert.deepEqual(
    parsePayMongoEvent(
      Buffer.from(
        JSON.stringify({
          data: {
            attributes: {
              type: 'checkout_session.payment.paid',
              livemode: false,
              data: { id: 'cs_fixture1' },
            },
          },
        }),
      ),
    ).data,
    { id: 'cs_fixture1' },
  );
  assert.equal(
    parsePayMongoEvent(
      Buffer.from(
        JSON.stringify({
          data: {
            type: 'checkout_session.payment.paid',
            livemode: false,
            data: { id: 'cs_fixture1' },
          },
        }),
      ),
    ).type,
    'checkout_session.payment.paid',
  );
});

test('Hosted checkout uses server totals, supported wallet names and the v2 API without exposing secrets', async () => {
  for (const [method, gatewayMethod] of [
    ['GCASH', 'gcash'],
    ['MAYA', 'paymaya'],
    ['CARD', 'card'],
  ]) {
    const { order, token } = await makeOrder(method);
    const beforePosts = sessionPosts;
    const result = await customer(`/orders/${order.id}/payment-session`, token, {
      amount: 1,
      paid: true,
    });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(sessionPosts, beforePosts + 1);
    const sent = providerRequests.filter((r) => r.path === '/v2/checkout_sessions').at(-1)!.body;
    assert.equal(sent.line_items[0].amount, order.total);
    assert.deepEqual(sent.payment_method_types, [gatewayMethod]);
    assert.equal(sent.pass_on_fees, false);
    assert.equal(sent.metadata.dineflow_order_id, order.id);
    assert(!JSON.stringify(sent).includes(token));
    assert(!JSON.stringify(sent).includes(fakeKey));
    assert.equal(sent.success_url, config.APP_ORIGIN + '/kiosk/confirmation?payment=return');
    const saved = await request(server)
      .get(`/api/orders/${order.id}?payment=success`)
      .set('Authorization', 'Bearer ' + token);
    assert.equal(saved.body.data.paymentStatus, 'PENDING');
    assert.equal(saved.body.data.payments[0].checkoutUrl, undefined);
  }
});

test('Only the order owner or a CSRF-authenticated payment operator can open or reconcile a checkout', async () => {
  const { order, token } = await makeOrder();
  const beforePosts = sessionPosts;
  assert.equal((await customer(`/orders/${order.id}/payment-session`, 'wrong-token')).status, 403);
  assert.equal((await customer(`/orders/${order.id}/payment-status`, 'wrong-token')).status, 403);
  assert.equal(
    (await admin.post(`/api/orders/${order.id}/payment-session`).set('Origin', config.APP_ORIGIN))
      .status,
    403,
  );
  assert.equal(sessionPosts, beforePosts);
  assert.equal((await customer(`/orders/${order.id}/payment-session`, token)).status, 200);
});

test('Concurrent and repeated checkout requests reuse one provider session', async () => {
  const entry = await makeOrder();
  const beforePosts = sessionPosts;
  const results = await Promise.all([
    customer(`/orders/${entry.order.id}/payment-session`, entry.token),
    customer(`/orders/${entry.order.id}/payment-session`, entry.token),
  ]);
  assert.equal(sessionPosts, beforePosts + 1);
  assert(results.some((r) => r.status === 200));
  assert(results.every((r) => [200, 409].includes(r.status)));
  const retry = await customer(`/orders/${entry.order.id}/payment-session`, entry.token);
  assert.equal(retry.status, 200);
  assert.equal(sessionPosts, beforePosts + 1);
});

test('A transport timeout is surfaced without silently repeating a checkout POST', async () => {
  let calls = 0;
  const transport = (async () => {
    calls++;
    throw new TypeError('offline');
  }) as typeof fetch;
  const client = new PayMongoClient(fakeKey, 'paymongo_test', transport);
  await assert.rejects(
    client.createCheckout(
      { id: 'test', reference: 'DF-FIXTURE', total: 12345, currency: 'PHP', paymentMethod: 'CARD' },
      config.APP_ORIGIN,
    ),
    (e: unknown) => e instanceof PayMongoError && e.uncertain,
  );
  assert.equal(calls, 1);
});

test('An active checkout or a forged webhook cannot mark an order paid; a verified charge settles only once', async () => {
  const entry = await prepared('CARD');
  const pending = await customer(`/orders/${entry.order.id}/payment-status`, entry.token, {
    paid: true,
  });
  assert.equal(pending.status, 200);
  assert.equal(pending.body.data.paymentStatus, 'PENDING');
  assert.equal((await notify('checkout_session.payment.paid', entry.sessionId, false)).status, 401);
  const charge = markPaid(entry.sessionId);
  const first = await notify('checkout_session.payment.paid', entry.sessionId);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(
    (await notify('checkout_session.payment.paid', entry.sessionId, true, true)).status,
    200,
  );
  const saved = await db.order.findUniqueOrThrow({
    where: { id: entry.order.id },
    include: { payments: true, history: true, reservations: true },
  });
  assert.equal(saved.paymentStatus, 'PAID');
  assert.equal(saved.status, 'QUEUED');
  assert.equal(saved.payments[0].gatewayPaymentId, charge.id);
  assert.equal(saved.payments[0].received, saved.total);
  assert.equal(saved.history.filter((h) => h.to === 'QUEUED').length, 1);
  assert(saved.reservations.every((r) => r.status === 'RESERVED'));
  assert.equal(
    await db.inventoryTransaction.count({ where: { orderId: saved.id, type: 'CONSUMPTION' } }),
    0,
  );
});

test('Amount, currency, method and environment mismatches are rejected even with a valid webhook signature', async () => {
  for (const change of [
    (a: any) => {
      a.amount++;
    },
    (a: any) => {
      a.currency = 'USD';
    },
    (a: any) => {
      a.source.type = 'card';
    },
    (a: any) => {
      a.livemode = true;
    },
  ]) {
    const entry = await prepared('GCASH');
    const charge = markPaid(entry.sessionId);
    change(charge.attributes);
    const response = await notify('checkout_session.payment.paid', entry.sessionId);
    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(
      (await db.order.findUniqueOrThrow({ where: { id: entry.order.id } })).paymentStatus,
      'PENDING',
    );
  }
});

test('Unknown checkout creation outcomes cannot create a second session and can recover the verified existing checkout', async () => {
  const entry = await makeOrder();
  const beforePosts = sessionPosts;
  lostNextResponse = true;
  const response = await customer(`/orders/${entry.order.id}/payment-session`, entry.token);
  assert.equal(response.status, 502);
  let payment = await db.payment.findFirstOrThrow({ where: { orderId: entry.order.id } });
  assert.equal(payment.checkoutState, 'UNKNOWN');
  assert.equal(
    (await customer(`/orders/${entry.order.id}/payment-session`, entry.token)).status,
    409,
  );
  assert.equal(sessionPosts, beforePosts + 1);
  const remote = [...sessions.values()].find(
    (s) => s.attributes.metadata.dineflow_order_id === entry.order.id,
  )!;
  const recovered = await staff(`/orders/${entry.order.id}/payment-recovery`, {
    sessionId: remote.id,
  });
  assert.equal(recovered.status, 200, JSON.stringify(recovered.body));
  payment = await db.payment.findFirstOrThrow({ where: { orderId: entry.order.id } });
  assert.equal(payment.providerId, remote.id);
  assert.equal(
    (await customer(`/orders/${entry.order.id}/payment-session`, entry.token)).status,
    200,
  );
  assert.equal(sessionPosts, beforePosts + 1);
});

test('Slow provider creation holds no global inventory lock and cannot race with local cancellation', async () => {
  const entry = await makeOrder();
  const started = new Promise<void>((resolve) => {
    creationStarted = resolve;
  });
  const preparing = customer(`/orders/${entry.order.id}/payment-session`, entry.token).then(
    (r) => r,
  );
  await started;
  try {
    const cashToken = randomUUID() + randomUUID();
    const cash = await request(server)
      .post('/api/orders')
      .set('Origin', config.APP_ORIGIN)
      .send({
        idempotencyKey: randomUUID(),
        accessToken: cashToken,
        dining: 'DINE_IN',
        paymentMethod: 'CASH',
        items: [{ productId, quantity: 1 }],
      })
      .timeout({ deadline: 5000 });
    assert.equal(cash.status, 201, 'A cash order must remain usable while the provider is slow.');
    const cancelled = await staff(`/orders/${entry.order.id}/status`, {
      status: 'CANCELLED',
      reason: 'Do not race a pending provider call',
    });
    assert.equal(cancelled.status, 409);
    assert.equal(
      (await db.inventoryReservation.findFirstOrThrow({ where: { orderId: entry.order.id } }))
        .status,
      'RESERVED',
    );
  } finally {
    creationRelease?.();
    creationRelease = undefined;
  }
  assert.equal((await preparing).status, 200);
});

test('Live-provider order items and discounts remain immutable while their checkout is payable', async () => {
  const entry = await prepared();
  assert.equal(
    (
      await admin
        .put(`/api/orders/${entry.order.id}`)
        .set('Origin', config.APP_ORIGIN)
        .set('X-CSRF-Token', csrf)
        .send({ items: [{ productId, quantity: 2 }] })
    ).status,
    409,
  );
  assert.equal(
    (
      await staff(`/orders/${entry.order.id}/discount`, {
        amount: 100,
        reason: 'Attempt mismatched provider total',
      })
    ).status,
    409,
  );
  const order = await db.order.findUniqueOrThrow({ where: { id: entry.order.id } });
  assert.equal(order.total, entry.order.total);
  assert.equal(
    (await db.payment.findFirstOrThrow({ where: { orderId: order.id } })).amount,
    order.total,
  );
});

test('Unpaid cancellation expires the remote checkout before releasing its inventory', async () => {
  const entry = await prepared();
  const response = await staff(`/orders/${entry.order.id}/status`, {
    status: 'CANCELLED',
    reason: 'Customer cancelled the online checkout',
  });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(sessions.get(entry.sessionId).attributes.status, 'expired');
  assert.equal(
    (await db.order.findUniqueOrThrow({ where: { id: entry.order.id } })).status,
    'CANCELLED',
  );
  assert.equal(
    (await db.inventoryReservation.findFirstOrThrow({ where: { orderId: entry.order.id } })).status,
    'RELEASED',
  );
});

test('Expiry keeps stock reserved for an in-flight payment, and a delayed verified payment can still settle safely', async () => {
  const entry = await prepared();
  sessions.get(entry.sessionId).inFlight = true;
  await db.order.update({
    where: { id: entry.order.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await expireOrders();
  assert.equal(
    (await db.order.findUniqueOrThrow({ where: { id: entry.order.id } })).status,
    'PENDING_PAYMENT',
  );
  assert.equal(
    (await db.inventoryReservation.findFirstOrThrow({ where: { orderId: entry.order.id } })).status,
    'RESERVED',
  );
  markPaid(entry.sessionId);
  const response = await notify('checkout_session.payment.paid', entry.sessionId);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(
    (await db.order.findUniqueOrThrow({ where: { id: entry.order.id } })).status,
    'QUEUED',
  );
});

test('Confirmed remote expiry cancels an unpaid order and releases its reservations once', async () => {
  const entry = await prepared();
  await db.order.update({
    where: { id: entry.order.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await expireOrders();
  await expireOrders();
  const saved = await db.order.findUniqueOrThrow({
    where: { id: entry.order.id },
    include: { history: true },
  });
  assert.equal(saved.paymentStatus, 'EXPIRED');
  assert.equal(saved.status, 'CANCELLED');
  assert.equal(saved.history.filter((h) => h.to === 'CANCELLED').length, 1);
  assert.equal(
    (await db.inventoryReservation.findFirstOrThrow({ where: { orderId: entry.order.id } })).status,
    'RELEASED',
  );
});

test('Sandbox staff controls cannot approve a PayMongo payment after the environment changes', async () => {
  const entry = await prepared();
  const payment = await db.payment.findFirstOrThrow({ where: { orderId: entry.order.id } });
  config.PAYMENT_MODE = 'sandbox';
  try {
    assert.equal((await staff(`/payments/${payment.id}/sandbox`, { status: 'PAID' })).status, 400);
  } finally {
    config.PAYMENT_MODE = 'paymongo_test';
  }
  assert.equal(
    (await db.order.findUniqueOrThrow({ where: { id: entry.order.id } })).paymentStatus,
    'PENDING',
  );
});

test('Provider refunds remain pending until confirmed and prevent concurrent over-refunds', async () => {
  const entry = await prepared();
  markPaid(entry.sessionId);
  assert.equal((await notify('checkout_session.payment.paid', entry.sessionId)).status, 200);
  assert.equal(
    (
      await staff(`/orders/${entry.order.id}/status`, {
        status: 'CANCELLED',
        reason: 'Manager approved customer return',
      })
    ).status,
    200,
  );
  const key = randomUUID(),
    beforePosts = refundPosts,
    payload = {
      orderId: entry.order.id,
      amount: 5000,
      reason: 'Customer requested a partial return',
      idempotencyKey: key,
    };
  const first = await staff('/refunds', payload);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.data.status, 'PENDING');
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: entry.order.id } })).refunded, 0);
  assert.equal((await staff('/refunds', payload)).status, 201);
  assert.equal(refundPosts, beforePosts + 1);
  assert.equal(
    (
      await staff('/refunds', {
        ...payload,
        idempotencyKey: randomUUID(),
        amount: entry.order.total,
      })
    ).status,
    400,
  );
  const refund = refunds.get(first.body.data.providerId);
  assert(refund);
  refund.attributes.status = 'succeeded';
  assert.equal((await notify('payment.refund.updated', refund.id)).status, 200);
  assert.equal((await notify('payment.refund.updated', refund.id, true, true)).status, 200);
  const saved = await db.order.findUniqueOrThrow({
    where: { id: entry.order.id },
    include: { refunds: true },
  });
  assert.equal(saved.refunded, 5000);
  assert.equal(saved.paymentStatus, 'PARTIALLY_REFUNDED');
  assert.equal(saved.refunds.length, 1);
  assert.equal(saved.refunds[0].status, 'COMPLETED');
});

test('A full refund made in the provider dashboard is reconciled without falsely attributing it to a cashier or preparing a refunded order', async () => {
  const entry = await prepared();
  const charge = markPaid(entry.sessionId);
  assert.equal((await notify('checkout_session.payment.paid', entry.sessionId)).status, 200);
  const remote = {
    id: 'ref_external' + ++sequence,
    attributes: {
      payment_id: charge.id,
      amount: entry.order.total,
      currency: 'PHP',
      livemode: false,
      status: 'succeeded',
      metadata: {},
    },
  };
  refunds.set(remote.id, remote);
  charge.attributes.refunds.push(remote);
  assert.equal((await notify('payment.refund.updated', remote.id)).status, 200);
  const saved = await db.order.findUniqueOrThrow({
    where: { id: entry.order.id },
    include: { refunds: true, reservations: true },
  });
  assert.equal(saved.paymentStatus, 'REFUNDED');
  assert.equal(saved.refunded, saved.total);
  assert.equal(saved.status, 'CANCELLED');
  assert.equal(saved.refunds[0].actorId, null);
  assert.equal(saved.refunds[0].origin, 'paymongo_dashboard');
  assert(saved.reservations.every((r) => r.status === 'RELEASED'));
});

test('QR Ph refunds use the provider claim-link workflow and only a signed confirmed refund updates the balance', async () => {
  // Reconcile a pre-existing QR Ph payment without offering new test QR codes.
  const entry = await prepared();
  await db.order.update({ where: { id: entry.order.id }, data: { paymentMethod: 'QRPH' } });
  await db.payment.updateMany({ where: { orderId: entry.order.id }, data: { method: 'QRPH' } });
  sessions.get(entry.sessionId).attributes.payment_method_types = ['qrph'];
  const charge = markPaid(entry.sessionId);
  assert.equal((await notify('checkout_session.payment.paid', entry.sessionId)).status, 200);
  assert.equal(
    (
      await staff(`/orders/${entry.order.id}/status`, {
        status: 'CANCELLED',
        reason: 'QR Ph refund fixture',
      })
    ).status,
    200,
  );
  const before = refundPosts;
  const rejected = await staff('/refunds', {
    orderId: entry.order.id,
    amount: entry.order.total,
    reason: 'Requires customer claim link',
    idempotencyKey: randomUUID(),
  });
  assert.equal(rejected.status, 409);
  assert.equal(refundPosts, before);
  const resource = {
    id: 'ref_qr' + ++sequence,
    attributes: {
      payment_id: charge.id,
      amount: entry.order.total,
      currency: 'PHP',
      livemode: false,
      status: 'processing',
    },
  };
  async function signedRefund() {
    const raw = Buffer.from(
      JSON.stringify({
        data: { attributes: { type: 'payment.refund.updated', livemode: false, data: resource } },
      }),
    );
    return request(server)
      .post('/api/payments/paymongo/webhook')
      .set('Content-Type', 'application/json')
      .set('Paymongo-Signature', signature(raw))
      .send(raw.toString());
  }
  let response = await signedRefund();
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: entry.order.id } })).refunded, 0);
  resource.attributes.status = 'succeeded';
  response = await signedRefund();
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(
    (await db.order.findUniqueOrThrow({ where: { id: entry.order.id } })).paymentStatus,
    'REFUNDED',
  );
});

test('The cash endpoint cannot mark a hosted online payment as paid', async () => {
  const entry = await prepared('CARD');
  const response = await staff(`/orders/${entry.order.id}/cash`, { received: entry.order.total });
  assert.equal(response.status, 409, JSON.stringify(response.body));
  const order = await db.order.findUniqueOrThrow({
    where: { id: entry.order.id },
    include: { payments: true },
  });
  assert.equal(order.paymentStatus, 'PENDING');
  assert.equal(order.payments[0].status, 'PENDING');
  assert.equal(order.payments[0].gatewayPaymentId, null);
});

test('Test mode cannot open a QR Ph checkout even when the method is configured', async () => {
  const before = sessionPosts;
  const response = await request(server)
    .post('/api/orders')
    .set('Origin', config.APP_ORIGIN)
    .send({
      idempotencyKey: randomUUID(),
      accessToken: randomUUID() + randomUUID(),
      dining: 'DINE_IN',
      paymentMethod: 'QRPH',
      items: [{ productId, quantity: 1 }],
    });
  assert.equal(response.status, 503, JSON.stringify(response.body));
  assert.equal(sessionPosts, before);
});

test('A minimal v2 creation response is linked durably before retrieval, and a failed read can reconcile without another checkout', async () => {
  const entry = await makeOrder();
  const before = sessionPosts;
  failNextSessionRead = true;
  failNextExpire = true;
  const first = await customer(`/orders/${entry.order.id}/payment-session`, entry.token);
  assert.equal(first.status, 502, JSON.stringify(first.body));
  const linked = await db.payment.findFirstOrThrow({ where: { orderId: entry.order.id } });
  assert.match(linked.providerId, /^cs_/);
  assert.equal(linked.checkoutState, 'UNKNOWN');
  assert(linked.checkoutUrl?.startsWith('https://checkout.paymongo.com/'));
  const checked = await customer(`/orders/${entry.order.id}/payment-status`, entry.token);
  assert.equal(checked.status, 200, JSON.stringify(checked.body));
  assert.equal(checked.body.data.paymentStatus, 'PENDING');
  const retry = await customer(`/orders/${entry.order.id}/payment-session`, entry.token);
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(sessionPosts, before + 1);
  assert.equal(
    (
      await staff(`/orders/${entry.order.id}/status`, {
        status: 'CANCELLED',
        reason: 'Recovered checkout fixture cleanup',
      })
    ).status,
    200,
  );
});

test('Insufficient provider refund balance leaves the order unchanged and reports a safe actionable error', async () => {
  const entry = await prepared('CARD');
  markPaid(entry.sessionId);
  assert.equal((await notify('checkout_session.payment.paid', entry.sessionId)).status, 200);
  assert.equal(
    (
      await staff(`/orders/${entry.order.id}/status`, {
        status: 'CANCELLED',
        reason: 'Refund balance fixture',
      })
    ).status,
    200,
  );
  rejectNextRefundBalance = true;
  const response = await staff('/refunds', {
    orderId: entry.order.id,
    amount: entry.order.total,
    reason: 'Test unavailable provider balance',
    idempotencyKey: randomUUID(),
  });
  assert.equal(response.status, 409, JSON.stringify(response.body));
  assert.equal(response.body.error.code, 'REFUND_BALANCE_INSUFFICIENT');
  assert.match(response.body.error.message, /insufficient refundable balance/);
  assert(!JSON.stringify(response.body).includes('private_provider_detail_fixture'));
  const saved = await db.order.findUniqueOrThrow({
    where: { id: entry.order.id },
    include: { refunds: true },
  });
  assert.equal(saved.refunded, 0);
  assert.equal(saved.paymentStatus, 'PAID');
  assert.equal(saved.refunds.length, 1);
  assert.equal(saved.refunds[0].status, 'FAILED');
  assert.equal(saved.refunds[0].providerId, null);
});
