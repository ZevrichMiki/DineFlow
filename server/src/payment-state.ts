import { audit, type Tx } from './db.js';
import { assert } from './errors.js';
import { config } from './config.js';
export async function verifyPayment(
  tx: Tx,
  id: string,
  actorId?: string,
  received?: number,
  online?: { paymentId: string; gatewayPaymentId: string },
) {
  const order = await tx.order.findUniqueOrThrow({ where: { id }, include: { payments: true } });
  if (order.paymentStatus === 'PAID') return order;
  assert(
    order.status === 'PENDING_PAYMENT' &&
      order.paymentStatus === 'PENDING' &&
      (online || order.expiresAt > new Date()),
    'This order is no longer eligible for payment.',
    409,
  );
  if (online) {
    const reservations = await tx.inventoryReservation.findMany({ where: { orderId: id } });
    assert(
      reservations.length > 0 && reservations.every((r) => r.status === 'RESERVED'),
      'This payment needs staff review because the stock reservation is no longer active.',
      409,
    );
  }
  let shiftId: string | undefined;
  if (order.paymentMethod === 'CASH') {
    assert(actorId, 'Cash requires a cashier.');
    assert(
      received !== undefined && received >= order.total,
      'Amount received is below the total.',
    );
    const shift = await tx.cashierShift.findFirst({ where: { userId: actorId, closedAt: null } });
    assert(shift, 'Open your cashier shift before accepting cash.', 409);
    shiftId = shift.id;
  }
  await tx.payment.update({
    where: { id: online?.paymentId ?? order.payments[0].id },
    data: {
      status: 'PAID',
      ...(online ? { gatewayPaymentId: online.gatewayPaymentId, checkoutState: 'PAID' } : {}),
      cashierId: actorId,
      shiftId,
      received: received ?? order.total,
      change: received === undefined ? 0 : received - order.total,
    },
  });
  const updated = await tx.order.update({
    where: { id },
    data: {
      paymentStatus: 'PAID',
      status: 'QUEUED',
      paidAt: new Date(),
      history: {
        create: {
          from: order.status,
          to: 'QUEUED',
          actorId,
          note:
            order.paymentMethod === 'CASH'
              ? 'Cash verified'
              : online
                ? 'PayMongo payment verified'
                : 'Sandbox provider verified',
        },
      },
    },
  });
  await audit(tx, actorId, 'PAYMENT_VERIFIED', 'order', id, {
    method: order.paymentMethod,
    total: order.total,
    mode: order.paymentMethod === 'CASH' ? 'cash' : config.PAYMENT_MODE,
  });
  return updated;
}
