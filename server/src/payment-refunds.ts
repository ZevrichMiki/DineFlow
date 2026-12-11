import { db, transaction, audit } from './db.js';
import { AppError, assert } from './errors.js';
import { publish } from './realtime.js';
import { PayMongoError, type GatewayRefund } from './paymongo.js';
import { gatewayClient, isHostedPayment } from './payment-gateway.js';
import { release } from './reservations.js';

export async function recordGatewayRefund(refund: GatewayRefund) {
  const linked = await db.payment.findUnique({
    where: { gatewayPaymentId: refund.attributes.payment_id },
  });
  if (!linked || !isHostedPayment(linked.gateway)) return;
  const result = await transaction(async (tx) => {
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: linked.id } });
    const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId } });
    const a = refund.attributes;
    assert(
      a.livemode === (payment.gateway === 'paymongo_live') &&
        a.currency === order.currency &&
        a.amount <= payment.amount,
      'Refund does not match the verified payment.',
      409,
    );
    const existing = await tx.refund.findFirst({
      where: {
        OR: [
          { providerId: refund.id },
          ...(a.metadata?.dineflow_refund_key
            ? [{ idempotencyKey: a.metadata.dineflow_refund_key }]
            : []),
        ],
      },
    });
    if (existing)
      assert(
        existing.orderId === order.id &&
          existing.amount === a.amount &&
          (!existing.providerId || existing.providerId === refund.id),
        'Refund reference conflict.',
        409,
      );
    const status =
      a.status === 'succeeded' ? 'COMPLETED' : a.status === 'failed' ? 'FAILED' : 'PENDING';
    const row =
      existing?.status === 'COMPLETED'
        ? existing
        : existing
          ? await tx.refund.update({
              where: { id: existing.id },
              data: { status, providerId: refund.id },
            })
          : await tx.refund.create({
              data: {
                orderId: order.id,
                amount: a.amount,
                reason: 'Refund issued through PayMongo',
                origin: 'paymongo_dashboard',
                status,
                providerId: refund.id,
                idempotencyKey: 'paymongo_' + refund.id,
              },
            });
    const total = await tx.refund.aggregate({
      where: { orderId: order.id, status: 'COMPLETED' },
      _sum: { amount: true },
    });
    const refunded = total._sum.amount ?? 0;
    assert(refunded <= order.total, 'Refund reconciliation exceeds the order balance.', 409);
    if (refunded > 0)
      await tx.order.update({
        where: { id: order.id },
        data: {
          refunded,
          paymentStatus: refunded === order.total ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
        },
      });
    if (
      refunded === order.total &&
      ['PENDING_PAYMENT', 'QUEUED', 'PREPARING', 'READY'].includes(order.status)
    ) {
      await release(tx, order.id);
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancellationReason: 'Full refund confirmed by payment provider',
          history: {
            create: { from: order.status, to: 'CANCELLED', note: 'Full online refund confirmed' },
          },
        },
      });
      await audit(tx, undefined, 'ORDER_CANCELLED_AFTER_REFUND', 'order', order.id);
    }
    if (!existing || row.status !== existing.status)
      await audit(
        tx,
        existing?.actorId ?? undefined,
        'GATEWAY_REFUND_' + row.status,
        'order',
        order.id,
        { amount: a.amount, refundId: refund.id },
      );
    return row;
  });
  publish('payments:confirmed');
  publish('orders:updated');
  publish('inventory:updated');
  return result;
}
export async function requestHostedRefund(
  orderId: string,
  amount: number,
  reason: string,
  key: string,
  actorId: string,
) {
  const payment = await db.payment.findFirstOrThrow({
    where: { orderId, gatewayPaymentId: { not: null } },
  });
  assert(
    payment.method !== 'QRPH',
    'QR Ph refunds require a transfer claim link. Process this refund in the PayMongo dashboard and share its link with the customer.',
    409,
  );
  const client = gatewayClient(payment.gateway);
  assert(amount >= 100, 'The minimum online refund is PHP 1.00.');
  const claim = await transaction(async (tx) => {
    const previous = await tx.refund.findUnique({ where: { idempotencyKey: key } });
    if (previous) {
      assert(
        previous.orderId === orderId && previous.amount === amount,
        'Refund key conflict.',
        409,
      );
      return { row: previous, create: false };
    }
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    assert(
      ['PAID', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus) &&
        ['COMPLETED', 'CANCELLED'].includes(order.status),
      'Complete or cancel the paid order before requesting a refund.',
      409,
    );
    const allocated = await tx.refund.aggregate({
      where: { orderId, status: { in: ['PENDING', 'UNKNOWN', 'COMPLETED'] } },
      _sum: { amount: true },
    });
    assert(
      amount > 0 && amount <= order.total - (allocated._sum.amount ?? 0),
      'Refund exceeds the balance available after pending refunds.',
    );
    const row = await tx.refund.create({
      data: { orderId, amount, reason, idempotencyKey: key, actorId, status: 'PENDING' },
    });
    await audit(tx, actorId, 'GATEWAY_REFUND_REQUESTED', 'order', orderId, {
      amount,
      refundRequestId: row.id,
    });
    return { row, create: true };
  });
  if (!claim.create) return claim.row;
  try {
    const remote = await client.createRefund(
      payment.gatewayPaymentId!,
      amount,
      orderId,
      key,
      reason,
    );
    assert(
      remote.attributes.payment_id === payment.gatewayPaymentId &&
        remote.attributes.amount === amount,
      'Refund response does not match the request.',
      502,
    );
    return await recordGatewayRefund(remote);
  } catch (e) {
    const definiteFailure = e instanceof PayMongoError && !e.uncertain;
    await transaction(async (tx) => {
      await tx.refund.updateMany({
        where: { id: claim.row.id, providerId: null, status: 'PENDING' },
        data: { status: definiteFailure ? 'FAILED' : 'UNKNOWN' },
      });
      await audit(tx, actorId, 'GATEWAY_REFUND_REVIEW', 'order', orderId, {
        refundRequestId: claim.row.id,
        uncertain: !definiteFailure,
      });
    });
    if (e instanceof PayMongoError) {
      if (!e.uncertain && e.providerCodes.includes('available_balance_insufficient'))
        throw new AppError(
          409,
          'PayMongo has insufficient refundable balance. No refund was issued. Review the merchant balance before trying again.',
          'REFUND_BALANCE_INSUFFICIENT',
        );
      throw new AppError(
        502,
        e.uncertain
          ? 'The refund result is unconfirmed. Review this saved request before submitting another refund.'
          : 'PayMongo rejected the refund. Review the saved request or merchant dashboard before trying again.',
        e.uncertain ? 'REFUND_UNCERTAIN' : 'REFUND_REJECTED',
      );
    }
    throw e;
  }
}
