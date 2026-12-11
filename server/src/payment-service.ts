import { db, transaction, audit } from './db.js';
import { config } from './config.js';
import { AppError, assert } from './errors.js';
import { release } from './reservations.js';
import { verifyPayment } from './payment-state.js';
import { publish } from './realtime.js';
import { gatewayClient, isHostedPayment } from './payment-gateway.js';
import { recordGatewayRefund } from './payment-refunds.js';
import {
  PayMongoError,
  paymongoMethods,
  parsePayMongoEvent,
  parseGatewayRefund,
  trustedCheckoutUrl,
  verifyPayMongoSignature,
  type GatewayCheckout,
  type GatewaySession,
} from './paymongo.js';

export async function initializeHostedCheckout(orderId: string, returnOrigin: string) {
  const initial = await db.payment.findFirstOrThrow({ where: { orderId } });
  const client = gatewayClient(initial.gateway);
  const claim = await transaction(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { payments: true },
    });
    const payment = order.payments[0];
    assert(payment && isHostedPayment(payment.gateway), 'This order does not use hosted payments.');
    assert(
      order.status === 'PENDING_PAYMENT' &&
        order.paymentStatus === 'PENDING' &&
        order.expiresAt > new Date(),
      'This order is no longer open for online payment.',
      409,
    );
    if (payment.checkoutState === 'READY' && payment.checkoutUrl)
      return { order, payment, create: false, state: 'READY' };
    if (
      payment.checkoutState === 'CREATING' &&
      payment.gatewayCheckedAt &&
      Date.now() - payment.gatewayCheckedAt.getTime() > 60000
    ) {
      await tx.payment.update({ where: { id: payment.id }, data: { checkoutState: 'UNKNOWN' } });
      return { order, payment, create: false, state: 'UNKNOWN' };
    }
    if (['CREATING', 'UNKNOWN', 'CLOSING'].includes(payment.checkoutState))
      return { order, payment, create: false, state: payment.checkoutState };
    assert(
      ['NONE', 'SETUP_FAILED'].includes(payment.checkoutState),
      'This checkout is not available.',
      409,
    );
    await tx.payment.update({
      where: { id: payment.id },
      data: { checkoutState: 'CREATING', gatewayCheckedAt: new Date() },
    });
    return { order, payment, create: true, state: 'CREATING' };
  });
  if (!claim.create) {
    if (claim.state === 'READY')
      return {
        checkoutUrl: trustedCheckoutUrl(claim.payment.checkoutUrl!),
        mode: claim.payment.gateway,
      };
    throw new AppError(
      409,
      claim.state === 'UNKNOWN'
        ? 'Payment setup needs staff review. No second checkout will be created while its result is unknown.'
        : 'The payment checkout is being prepared or closed. Please check this saved order again.',
      'PAYMENT_' + claim.state,
    );
  }
  let created: GatewayCheckout | undefined;
  let remote: GatewaySession | undefined;
  try {
    created = await client.createCheckout(claim.order, returnOrigin);
    const linked = await db.payment.updateMany({
      where: {
        id: claim.payment.id,
        checkoutState: 'CREATING',
        providerId: claim.payment.providerId,
      },
      data: {
        providerId: created.id,
        checkoutUrl: trustedCheckoutUrl(created.attributes.checkout_url),
        gatewayCheckedAt: new Date(),
      },
    });
    assert(linked.count === 1, 'Payment setup changed before the session could be linked.', 409);
    remote = await client.retrieveSession(created.id);
    assert(
      remote.attributes.reference_number === claim.order.reference &&
        remote.attributes.metadata?.dineflow_order_id === claim.order.id &&
        remote.attributes.checkout_url,
      'The provider checkout does not match this order.',
      502,
    );
    validateSession(remote, claim.order, claim.payment.gateway);
    const url = trustedCheckoutUrl(remote.attributes.checkout_url);
    const saved = await transaction(async (tx) => {
      const result = await tx.payment.updateMany({
        where: {
          id: claim.payment.id,
          checkoutState: 'CREATING',
          providerId: created!.id,
        },
        data: {
          providerId: remote!.id,
          checkoutUrl: url,
          checkoutState: 'READY',
          gatewayCheckedAt: new Date(),
        },
      });
      assert(result.count === 1, 'Payment setup changed before it could be saved.', 409);
      await audit(tx, undefined, 'GATEWAY_CHECKOUT_CREATED', 'order', orderId, {
        checkoutId: remote!.id,
        mode: claim.payment.gateway,
      });
      return tx.order.findUniqueOrThrow({ where: { id: orderId } });
    });
    assert(
      saved.expiresAt > new Date() && saved.status === 'PENDING_PAYMENT',
      'The order payment window has ended. Check its payment status.',
      409,
    );
    return { checkoutUrl: url, mode: claim.payment.gateway };
  } catch (e) {
    // An unknown POST result must never be retried as a fresh provider checkout.
    if (created) {
      try {
        await client.expireSession(created.id);
      } catch {
        /* Keep the reservation until the existing checkout can be reconciled. */
      }
    }
    const definiteFailure = e instanceof PayMongoError && !e.uncertain && !created;
    await db.payment.updateMany({
      where: { id: claim.payment.id, checkoutState: 'CREATING' },
      data: { checkoutState: definiteFailure ? 'SETUP_FAILED' : 'UNKNOWN' },
    });
    throw e;
  }
}
function validateSession(
  session: GatewaySession,
  order: { id: string; reference: string; total: number; currency: string; paymentMethod: string },
  gateway: string,
) {
  const total = session.attributes.line_items.reduce(
    (sum, item) => sum + item.amount * item.quantity,
    0,
  );
  const method = paymongoMethods[order.paymentMethod as keyof typeof paymongoMethods];
  assert(
    Number.isSafeInteger(total) &&
      total === order.total &&
      session.attributes.line_items.every((item) => item.currency === order.currency) &&
      session.attributes.payment_method_types.length === 1 &&
      session.attributes.payment_method_types[0] === method,
    'The checkout total, currency or allowed payment method does not match the order.',
    409,
  );
  assert(
    session.attributes.livemode === (gateway === 'paymongo_live') &&
      session.attributes.reference_number === order.reference &&
      session.attributes.metadata?.dineflow_order_id === order.id,
    'The payment session does not match this order.',
    409,
  );
}
async function applySession(orderId: string, session: GatewaySession) {
  const result = await transaction(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { payments: true },
    });
    const payment = order.payments.find(
      (p) => p.providerId === session.id && isHostedPayment(p.gateway),
    );
    assert(payment, 'Payment session is not linked to this order.', 409);
    validateSession(session, order, payment.gateway);
    const paid = session.attributes.payments.filter((p) => p.attributes.status === 'paid');
    assert(
      paid.length <= 1,
      'Unexpected multiple successful payments. Staff review is required.',
      409,
    );
    await tx.payment.update({ where: { id: payment.id }, data: { gatewayCheckedAt: new Date() } });
    if (paid.length) {
      const charge = paid[0],
        a = charge.attributes;
      assert(
        a.amount === payment.amount &&
          a.amount === order.total &&
          a.currency === order.currency &&
          a.currency === 'PHP' &&
          a.livemode === (payment.gateway === 'paymongo_live') &&
          a.source.type === paymongoMethods[payment.method as keyof typeof paymongoMethods],
        'The verified payment amount, currency or method does not match the order.',
        409,
      );
      if (payment.status === 'PAID') {
        assert(payment.gatewayPaymentId === charge.id, 'Payment reference conflict.', 409);
        return;
      }
      if (order.status === 'CANCELLED') {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: 'PAID',
            checkoutState: 'REVIEW',
            gatewayPaymentId: charge.id,
            received: a.amount,
            change: 0,
          },
        });
        await tx.order.update({
          where: { id: order.id },
          data: { paymentStatus: 'PAID', paidAt: new Date() },
        });
        await audit(tx, undefined, 'PAID_CANCELLED_ORDER_REVIEW', 'order', order.id, {
          paymentId: charge.id,
          amount: a.amount,
        });
      } else {
        await verifyPayment(tx, order.id, undefined, undefined, {
          paymentId: payment.id,
          gatewayPaymentId: charge.id,
        });
      }
    } else if (
      session.attributes.status === 'expired' &&
      order.status === 'PENDING_PAYMENT' &&
      order.paymentStatus === 'PENDING'
    ) {
      await release(tx, order.id);
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'EXPIRED', checkoutState: 'EXPIRED' },
      });
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'CANCELLED',
          paymentStatus: 'EXPIRED',
          cancelledAt: new Date(),
          cancellationReason: 'Online checkout expired',
          history: {
            create: { from: 'PENDING_PAYMENT', to: 'CANCELLED', note: 'PayMongo checkout expired' },
          },
        },
      });
      await audit(tx, undefined, 'ORDER_EXPIRED', 'order', order.id);
    } else if (
      session.attributes.status === 'active' &&
      order.status === 'PENDING_PAYMENT' &&
      order.paymentStatus === 'PENDING' &&
      payment.checkoutState === 'UNKNOWN'
    ) {
      assert(session.attributes.checkout_url, 'The provider checkout URL is unavailable.', 502);
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          checkoutState: 'READY',
          checkoutUrl: trustedCheckoutUrl(session.attributes.checkout_url),
        },
      });
    }
  });
  for (const charge of session.attributes.payments.filter((p) => p.attributes.status === 'paid')) {
    for (const refund of charge.attributes.refunds) await recordGatewayRefund(refund);
  }
  publish('payments:confirmed');
  publish('inventory:updated');
  return result;
}
export async function syncHostedPayment(orderId: string) {
  const payment = await db.payment.findFirstOrThrow({ where: { orderId } });
  assert(isHostedPayment(payment.gateway), 'This order does not use hosted payments.');
  if (!payment.providerId.startsWith('cs_')) return;
  const session = await gatewayClient(payment.gateway).retrieveSession(payment.providerId);
  await applySession(orderId, session);
  // The payment resource also reconciles refunds made directly in the merchant dashboard.
  const fresh = await db.payment.findUniqueOrThrow({ where: { id: payment.id } });
  if (fresh.gatewayPaymentId) {
    const charge = await gatewayClient(payment.gateway).retrievePayment(fresh.gatewayPaymentId);
    for (const refund of charge.attributes.refunds) await recordGatewayRefund(refund);
  }
}
export async function closeHostedCheckout(orderId: string, finalize = true) {
  const claim = await transaction(async (tx) => {
    const payment = await tx.payment.findFirstOrThrow({ where: { orderId } });
    if (!isHostedPayment(payment.gateway)) return { payment, close: true };
    if (payment.status !== 'PENDING') return { payment, close: false };
    if (payment.checkoutState === 'CREATING') {
      if (payment.gatewayCheckedAt && Date.now() - payment.gatewayCheckedAt.getTime() > 60000)
        await tx.payment.update({ where: { id: payment.id }, data: { checkoutState: 'UNKNOWN' } });
      return { payment, close: false };
    }
    if (payment.checkoutState === 'UNKNOWN' && !payment.providerId.startsWith('cs_'))
      return { payment, close: false };
    await tx.payment.update({ where: { id: payment.id }, data: { checkoutState: 'CLOSING' } });
    return { payment, close: true };
  });
  if (!claim.close) return false;
  if (!claim.payment.providerId.startsWith('cs_')) {
    if (finalize)
      await transaction(async (tx) => {
        const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
        if (
          order.status !== 'PENDING_PAYMENT' ||
          order.paymentStatus !== 'PENDING' ||
          order.expiresAt > new Date()
        )
          return;
        await release(tx, order.id);
        await tx.payment.update({
          where: { id: claim.payment.id },
          data: { status: 'EXPIRED', checkoutState: 'EXPIRED' },
        });
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: 'CANCELLED',
            paymentStatus: 'EXPIRED',
            cancelledAt: new Date(),
            cancellationReason: 'Payment reservation expired',
            history: {
              create: { from: 'PENDING_PAYMENT', to: 'CANCELLED', note: 'Reservation expired' },
            },
          },
        });
        await audit(tx, undefined, 'ORDER_EXPIRED', 'order', order.id);
      });
    publish('payments:confirmed');
    publish('inventory:updated');
    return true;
  }
  const client = gatewayClient(claim.payment.gateway);
  let session = await client.retrieveSession(claim.payment.providerId);
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  validateSession(session, order, claim.payment.gateway);
  if (session.attributes.payments.some((p) => p.attributes.status === 'paid')) {
    await applySession(orderId, session);
    return false;
  }
  if (session.attributes.status === 'expired') {
    if (finalize) await applySession(orderId, session);
    return true;
  }
  try {
    session = await client.expireSession(claim.payment.providerId);
  } catch (e) {
    if (!(e instanceof PayMongoError) || e.gatewayStatus !== 400) throw e;
    // A 400 can mean a wallet/card payment is still in flight. Keep its stock reserved.
    session = await client.retrieveSession(claim.payment.providerId);
    if (
      session.attributes.payments.some((p) => p.attributes.status === 'paid') ||
      (finalize && session.attributes.status === 'expired')
    )
      await applySession(orderId, session);
    return session.attributes.status === 'expired';
  }
  assert(
    session.attributes.status === 'expired',
    'Provider has not confirmed checkout expiration.',
    502,
  );
  if (finalize) await applySession(orderId, session);
  return true;
}
export async function recoverHostedCheckout(orderId: string, sessionId: string, actorId?: string) {
  const payment = await db.payment.findFirstOrThrow({ where: { orderId } });
  assert(
    isHostedPayment(payment.gateway) && ['UNKNOWN', 'CREATING'].includes(payment.checkoutState),
    'Only an unresolved checkout can be recovered.',
    409,
  );
  assert(
    payment.checkoutState !== 'CREATING' ||
      !payment.gatewayCheckedAt ||
      Date.now() - payment.gatewayCheckedAt.getTime() > 60000,
    'The existing checkout request is still running.',
    409,
  );
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  const session = await gatewayClient(payment.gateway).retrieveSession(sessionId);
  validateSession(session, order, payment.gateway);
  await transaction(async (tx) => {
    const changed = await tx.payment.updateMany({
      where: {
        id: payment.id,
        providerId: payment.providerId,
        checkoutState: payment.checkoutState,
      },
      data: {
        providerId: session.id,
        checkoutUrl: session.attributes.checkout_url
          ? trustedCheckoutUrl(session.attributes.checkout_url)
          : null,
        checkoutState: 'READY',
        gatewayCheckedAt: new Date(),
      },
    });
    assert(changed.count === 1, 'This checkout changed during recovery.', 409);
    await audit(tx, actorId, 'GATEWAY_CHECKOUT_RECOVERED', 'order', orderId, {
      checkoutId: session.id,
    });
  });
  await applySession(orderId, session);
}
export async function hostedWebhook(raw: Buffer, signature: string) {
  assert(
    isHostedPayment(config.PAYMENT_MODE),
    'The hosted payment provider is not connected.',
    503,
  );
  const live = config.PAYMENT_MODE === 'paymongo_live';
  assert(
    verifyPayMongoSignature(raw, signature, config.PAYMONGO_WEBHOOK_SECRET, live),
    'Invalid payment webhook signature.',
    401,
  );
  let event;
  try {
    event = parsePayMongoEvent(raw);
  } catch {
    throw new AppError(400, 'Invalid payment webhook payload.', 'INVALID_WEBHOOK');
  }
  assert(event.livemode === live, 'Payment webhook environment mismatch.', 400);
  if (event.type === 'checkout_session.payment.paid') {
    const payment = await db.payment.findUnique({ where: { providerId: event.data.id } });
    if (!payment) {
      const session = await gatewayClient(config.PAYMENT_MODE).retrieveSession(event.data.id);
      const orderId = session.attributes.metadata?.dineflow_order_id;
      if (!orderId) return { accepted: true };
      const linked = await db.payment.findFirst({
        where: { orderId, gateway: config.PAYMENT_MODE },
      });
      if (!linked) return { accepted: true };
      if (['CREATING', 'UNKNOWN'].includes(linked.checkoutState)) {
        await recoverHostedCheckout(orderId, session.id);
        return { accepted: true };
      }
      throw new AppError(
        503,
        'The checkout needs payment reconciliation. Please retry delivery.',
        'PAYMENT_NOT_LINKED',
      );
    }
    assert(payment.gateway === config.PAYMENT_MODE, 'Payment environment mismatch.', 409);
    await syncHostedPayment(payment.orderId);
  } else if (['payment.refund.updated', 'payment.refunded'].includes(event.type)) {
    if (event.data.id.startsWith('ref_')) {
      const signedRefund = event.data.attributes ? parseGatewayRefund(event.data) : null;
      const linked = signedRefund
        ? await db.payment.findUnique({
            where: { gatewayPaymentId: signedRefund.attributes.payment_id },
          })
        : null;
      if (linked?.method === 'QRPH') await recordGatewayRefund(signedRefund!);
      else
        await recordGatewayRefund(
          await gatewayClient(config.PAYMENT_MODE).retrieveRefund(event.data.id),
        );
    } else if (event.data.id.startsWith('pay_')) {
      const payment = await db.payment.findUnique({ where: { gatewayPaymentId: event.data.id } });
      if (payment) await syncHostedPayment(payment.orderId);
    }
  }
  return { accepted: true };
}
