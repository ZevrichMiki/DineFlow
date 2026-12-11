import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { db, transaction, audit, type Tx } from './db.js';
import { assert } from './errors.js';
import { digest, type Actor } from './auth.js';
import { availablePaymentMethods, businessDay, config } from './config.js';
import {
  checkoutSchema,
  computeTotals,
  transitions,
  type CheckoutInput,
  hasPermission,
} from '../../shared/domain.js';
import { provider } from './payments.js';
import { release } from './reservations.js';
import { closeHostedCheckout } from './payment-service.js';
import { isHostedPayment } from './payment-gateway.js';
import { requestHostedRefund } from './payment-refunds.js';
import { verifyPayment } from './payment-state.js';
export { verifyPayment };
import { publish } from './realtime.js';
export const orderInclude = {
  items: { include: { modifiers: true } },
  payments: { include: { cashier: { select: { name: true } } } },
  history: { orderBy: { createdAt: 'asc' as const } },
  receipt: true,
  refunds: true,
};
export function safeOrder<
  T extends {
    accessHash: string;
    requestHash: string;
    idempotencyKey: string;
    payments?: { checkoutUrl?: string | null }[];
  },
>(order: T) {
  const {
    accessHash: _accessHash,
    requestHash: _requestHash,
    idempotencyKey: _key,
    ...safe
  } = order;
  return safe.payments
    ? {
        ...safe,
        payments: safe.payments.map(({ checkoutUrl: _checkoutUrl, ...payment }) => payment),
      }
    : safe;
}
export async function priceCart(
  tx: Tx,
  input: Pick<CheckoutInput, 'items' | 'coupon'>,
  manualDiscount?: number,
) {
  const products = await tx.product.findMany({
    where: { id: { in: input.items.map((x) => x.productId) } },
    include: {
      category: true,
      station: true,
      recipes: { include: { ingredient: true } },
      modifierGroups: {
        include: {
          group: {
            include: { options: { include: { recipes: { include: { ingredient: true } } } } },
          },
        },
      },
    },
  });
  const requirements = new Map<string, number>();
  function need(id: string, quantity: number) {
    requirements.set(id, (requirements.get(id) ?? 0) + quantity);
  }
  const items = input.items.map((line) => {
    const p = products.find((x) => x.id === line.productId);
    assert(
      p && p.available && !p.archived && p.category.active,
      `${p?.name ?? 'Product'} is unavailable.`,
      409,
    );
    assert(new Set(line.modifierIds).size === line.modifierIds.length, 'Duplicate customization.');
    const selected = [] as { optionId: string; name: string; price: number }[];
    for (const link of p.modifierGroups) {
      const g = link.group;
      const chosen = g.options.filter((o) => line.modifierIds.includes(o.id));
      assert(!chosen.length || g.active, 'A customization group is unavailable.', 409);
      if (g.active)
        assert(
          chosen.length >= g.minSelections && chosen.length <= g.maxSelections,
          `Choose ${g.minSelections}–${g.maxSelections} options for ${g.name}.`,
        );
      for (const o of chosen) {
        assert(o.active, `${o.name} is unavailable.`, 409);
        selected.push({ optionId: o.id, name: o.name, price: o.price });
        for (const r of o.recipes) need(r.ingredientId, r.quantity * line.quantity);
      }
    }
    assert(selected.length === line.modifierIds.length, 'Invalid customization for this product.');
    for (const r of p.recipes) need(r.ingredientId, r.quantity * line.quantity);
    const unitPrice = p.price + selected.reduce((n, o) => n + o.price, 0);
    return {
      productId: p.id,
      name: p.name,
      imageUrl: p.imageUrl,
      categoryId: p.categoryId,
      categoryName: p.category.name,
      unitPrice,
      quantity: line.quantity,
      lineTotal: unitPrice * line.quantity,
      stationName: p.station?.name ?? 'Main kitchen',
      instructions: line.instructions,
      modifiers: selected,
    };
  });
  const subtotal = items.reduce((n, i) => n + i.lineTotal, 0);
  assert(subtotal <= 100000000, 'Order exceeds the maximum value.');
  let discount = manualDiscount ?? 0;
  let promotion = null;
  if (input.coupon) {
    promotion = await tx.promotion.findUnique({
      where: { code: input.coupon.toUpperCase() },
      include: { _count: { select: { redemptions: { where: { active: true } } } } },
    });
    assert(
      promotion &&
        promotion.active &&
        promotion.startsAt <= new Date() &&
        promotion.endsAt > new Date(),
      'This promotion is not active.',
    );
    assert(
      subtotal >= promotion.minimum,
      'The minimum spend for this promotion has not been reached.',
    );
    assert(
      promotion._count.redemptions < promotion.maxRedemptions,
      'This promotion has reached its redemption limit.',
    );
    const eligible = items
      .filter(
        (i) =>
          (!promotion!.productIds.length && !promotion!.categoryIds.length) ||
          promotion!.productIds.includes(i.productId) ||
          promotion!.categoryIds.includes(i.categoryId),
      )
      .reduce((n, i) => n + i.lineTotal, 0);
    assert(eligible > 0, 'This promotion does not apply to these products.');
    discount = Math.min(
      eligible,
      promotion.perOrderMax,
      promotion.type === 'PERCENT'
        ? Math.floor((eligible * promotion.value + 5000) / 10000)
        : promotion.value,
    );
  }
  assert(discount <= subtotal, 'Discount exceeds order subtotal.');
  const settings = await tx.restaurantSettings.findUniqueOrThrow({ where: { id: 'main' } });
  return {
    items,
    requirements,
    promotion,
    settings,
    ...computeTotals(subtotal, discount, settings.taxBps),
  };
}
async function reserve(tx: Tx, orderId: string, requirements: Map<string, number>) {
  for (const [ingredientId, quantity] of [...requirements].sort(([a], [b]) => a.localeCompare(b))) {
    const i = await tx.ingredient.findUniqueOrThrow({ where: { id: ingredientId } });
    assert(
      i.active && i.stock - i.reserved >= quantity,
      `Insufficient stock for ${i.name}. Please update your order.`,
      409,
    );
    await tx.ingredient.update({
      where: { id: ingredientId },
      data: { reserved: { increment: quantity } },
    });
    await tx.inventoryReservation.upsert({
      where: { orderId_ingredientId: { orderId, ingredientId } },
      create: { orderId, ingredientId, quantity },
      update: { quantity, status: 'RESERVED' },
    });
  }
}
export async function createOrder(raw: unknown, actor?: Actor) {
  const input = checkoutSchema.parse(raw);
  const requestHash = digest(
    JSON.stringify({ ...input, idempotencyKey: undefined, accessToken: undefined }),
  );
  const order = await transaction(async (tx) => {
    const existing = await tx.order.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: orderInclude,
    });
    if (existing) {
      assert(
        existing.accessHash === digest(input.accessToken) && existing.requestHash === requestHash,
        'This checkout key has already been used for a different order.',
        409,
      );
      return existing;
    }
    assert(
      availablePaymentMethods().includes(input.paymentMethod),
      'This payment method is unavailable.',
      503,
    );
    if (input.kioskId)
      assert(
        await tx.kiosk.findFirst({ where: { id: input.kioskId, active: true } }),
        'Kiosk is unavailable.',
      );
    const priced = await priceCart(tx, input);
    assert(priced.total > 0, 'Order total must be greater than zero.');
    if (input.paymentMethod !== 'CASH' && isHostedPayment(config.PAYMENT_MODE))
      assert(
        priced.settings.currency === 'PHP' && priced.total >= 100,
        'Online payments require a PHP total of at least PHP 1.00.',
      );
    if (input.expectedTotal !== undefined)
      assert(
        input.expectedTotal === priced.total,
        'Prices changed. Refresh and review the current total before placing your order.',
        409,
      );
    const day = businessDay();
    const previousCounter = await tx.queueCounter.findUnique({ where: { day } });
    const active = await tx.order.aggregate({
      where: { status: { notIn: ['COMPLETED', 'CANCELLED'] } },
      _max: { queueNumber: true },
    });
    const sequence = Math.max(previousCounter?.sequence ?? 0, active._max.queueNumber ?? 0) + 1;
    const counter = await tx.queueCounter.upsert({
      where: { day },
      create: { day, sequence },
      update: { sequence },
    });
    const reference = `DF-${day.replaceAll('-', '')}-${String(counter.sequence).padStart(4, '0')}`;
    const order = await tx.order.create({
      data: {
        reference,
        businessDay: day,
        queueNumber: counter.sequence,
        kioskId: input.kioskId,
        idempotencyKey: input.idempotencyKey,
        requestHash,
        accessHash: digest(input.accessToken),
        dining: input.dining,
        source: actor ? 'COUNTER' : 'KIOSK',
        paymentMethod: input.paymentMethod,
        currency: priced.settings.currency,
        subtotal: priced.subtotal,
        discount: priced.discount,
        tax: priced.tax,
        total: priced.total,
        taxBps: priced.settings.taxBps,
        promotionCode: priced.promotion?.code,
        expiresAt: new Date(Date.now() + priced.settings.reservationMinutes * 60000),
        items: {
          create: priced.items.map(({ categoryId: _categoryId, modifiers, ...i }) => ({
            ...i,
            modifiers: { create: modifiers },
          })),
        },
        history: { create: { to: 'PENDING_PAYMENT', actorId: actor?.id } },
        receipt: {
          create: {
            number: `R-${reference}`,
            branding: {
              name: priced.settings.name,
              address: priced.settings.address,
              phone: priced.settings.phone,
              logoUrl: priced.settings.logoUrl,
              currency: priced.settings.currency,
            },
          },
        },
      },
    });
    await reserve(tx, order.id, priced.requirements);
    if (priced.promotion)
      await tx.promotionRedemption.create({
        data: { promotionId: priced.promotion.id, orderId: order.id, amount: priced.discount },
      });
    const intent =
      input.paymentMethod === 'CASH'
        ? { providerId: `cash_${order.id}`, status: 'PENDING' }
        : isHostedPayment(config.PAYMENT_MODE)
          ? { providerId: `paymongo_pending_${order.id}`, status: 'PENDING' }
          : await provider.createIntent(order.id, order.total, input.paymentMethod);
    await tx.payment.create({
      data: {
        orderId: order.id,
        method: input.paymentMethod,
        amount: order.total,
        gateway: input.paymentMethod === 'CASH' ? 'cash' : config.PAYMENT_MODE,
        ...intent,
      },
    });
    await audit(tx, actor?.id, 'ORDER_CREATED', 'order', order.id, {
      reference,
      total: order.total,
    });
    return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
  });
  publish('orders:created');
  publish('inventory:updated');
  return safeOrder(order);
}
export async function editUnpaid(id: string, raw: unknown, actor: Actor) {
  const input = checkoutSchema.pick({ items: true, coupon: true }).parse(raw);
  const order = await transaction(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({ where: { id } });
    assert(
      order.status === 'PENDING_PAYMENT' &&
        order.paymentStatus === 'PENDING' &&
        order.expiresAt > new Date(),
      'Only unexpired unpaid orders can be edited.',
      409,
    );
    assert(
      !(await tx.payment.findFirst({
        where: { orderId: id, gateway: { in: ['paymongo_test', 'paymongo_live'] } },
      })),
      'Cancel this online checkout and create a new order to change its items or total.',
      409,
    );
    await release(tx, id);
    const priced = await priceCart(tx, input, order.promotionCode ? undefined : order.discount);
    assert(priced.total > 0, 'Total must be positive.');
    await tx.orderItem.deleteMany({ where: { orderId: id } });
    await tx.order.update({
      where: { id },
      data: {
        subtotal: priced.subtotal,
        discount: priced.discount,
        tax: priced.tax,
        total: priced.total,
        taxBps: priced.settings.taxBps,
        promotionCode: priced.promotion?.code ?? null,
        items: {
          create: priced.items.map(({ categoryId: _categoryId, modifiers, ...i }) => ({
            ...i,
            modifiers: { create: modifiers },
          })),
        },
      },
    });
    await reserve(tx, id, priced.requirements);
    await tx.payment.updateMany({
      where: { orderId: id, status: 'PENDING' },
      data: { amount: priced.total },
    });
    await tx.promotionRedemption.deleteMany({ where: { orderId: id } });
    if (priced.promotion)
      await tx.promotionRedemption.create({
        data: { orderId: id, promotionId: priced.promotion.id, amount: priced.discount },
      });
    await audit(tx, actor.id, 'UNPAID_ORDER_EDITED', 'order', id);
    return tx.order.findUniqueOrThrow({ where: { id }, include: orderInclude });
  });
  publish();
  publish('inventory:updated');
  return safeOrder(order);
}
export async function acceptCash(id: string, received: number, actor: Actor) {
  const order = await transaction(async (tx) => {
    const current = await tx.order.findUniqueOrThrow({ where: { id } });
    assert(
      current.paymentMethod === 'CASH',
      'This order requires payment-provider verification; it cannot be marked paid as cash.',
      409,
    );
    return verifyPayment(tx, id, actor.id, received);
  });
  publish('payments:confirmed');
  return order;
}
export async function webhook(raw: Buffer, signature: string) {
  assert(config.PAYMENT_MODE === 'sandbox', 'The sandbox provider is disabled.', 503);
  assert(provider.verifySignature(raw, signature), 'Invalid webhook signature.', 401);
  const { z } = await import('zod');
  const event = z
    .object({
      providerId: z.string(),
      amount: z.number().int(),
      currency: z.string().regex(/^[A-Z]{3}$/),
      status: z.enum(['PAID', 'FAILED']),
      timestamp: z.number().int(),
    })
    .parse(JSON.parse(raw.toString()));
  assert(Math.abs(Date.now() - event.timestamp) < 300000, 'Webhook timestamp expired.', 401);
  const order = await transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { providerId: event.providerId } });
    assert(
      payment &&
        payment.gateway === 'sandbox' &&
        payment.method !== 'CASH' &&
        payment.amount === event.amount,
      'Payment does not match an active provider intent.',
    );
    const intentOrder = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId } });
    assert(intentOrder.currency === event.currency, 'Payment currency does not match the order.');
    if (payment.status === 'PAID')
      return tx.order.findUniqueOrThrow({ where: { id: payment.orderId } });
    if (event.status === 'FAILED') {
      const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId } });
      assert(order.status === 'PENDING_PAYMENT', 'Order cannot fail after processing.', 409);
      await release(tx, order.id);
      await tx.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
      return tx.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: 'FAILED',
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancellationReason: 'Sandbox payment declined',
          history: { create: { from: order.status, to: 'CANCELLED', note: 'Payment failed' } },
        },
      });
    }
    return verifyPayment(tx, payment.orderId);
  });
  publish('payments:confirmed');
  publish('inventory:updated');
  return order;
}
export async function transitionOrder(id: string, next: string, actor: Actor, reason = '') {
  let closedHostedCheckout = false;
  if (next === 'CANCELLED') {
    assert(reason.trim().length >= 3, 'A cancellation reason is required.');
    const current = await db.order.findUniqueOrThrow({
      where: { id },
      include: { payments: true },
    });
    if (
      current.paymentStatus === 'PENDING' &&
      current.payments.some((p) => isHostedPayment(p.gateway))
    ) {
      assert(
        await closeHostedCheckout(id, false),
        'Payment is processing or needs review. Refresh its status before cancellation.',
        409,
      );
      closedHostedCheckout = true;
    }
  }
  const result = await transaction(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({ where: { id } });
    if (closedHostedCheckout && order.status === 'CANCELLED') return order;
    if (closedHostedCheckout)
      assert(
        order.paymentStatus === 'PENDING',
        'Payment was received. Refresh and review this order before cancellation.',
        409,
      );
    assert(
      transitions[order.status]?.includes(next),
      'This status transition is not allowed.',
      409,
    );
    if (next === 'CANCELLED') {
      assert(
        order.paymentStatus === 'PENDING' || hasPermission(actor.permissions, 'orders:approve'),
        'A manager must approve cancellation of paid orders.',
        403,
      );
      assert(reason.trim().length >= 3, 'A cancellation reason is required.');
      await release(tx, id);
      if (order.paymentStatus === 'PENDING')
        await tx.payment.updateMany({
          where: { orderId: id, status: 'PENDING' },
          data: { status: 'CANCELLED' },
        });
    } else {
      assert(
        ['PAID', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus),
        'Payment must be verified first.',
        409,
      );
    }
    if (next === 'PREPARING') {
      for (const r of await tx.inventoryReservation.findMany({
        where: { orderId: id, status: 'RESERVED' },
      })) {
        const i = await tx.ingredient.update({
          where: { id: r.ingredientId },
          data: { stock: { decrement: r.quantity }, reserved: { decrement: r.quantity } },
        });
        await tx.inventoryReservation.update({ where: { id: r.id }, data: { status: 'CONSUMED' } });
        await tx.inventoryTransaction.create({
          data: {
            ingredientId: r.ingredientId,
            orderId: id,
            type: 'CONSUMPTION',
            quantity: -r.quantity,
            balance: i.stock,
            note: order.reference,
            actorId: actor.id,
          },
        });
      }
    }
    const data: Prisma.OrderUpdateInput = {
      status: next,
      history: { create: { from: order.status, to: next, actorId: actor.id, note: reason } },
    };
    if (next === 'PREPARING') data.preparingAt = new Date();
    if (next === 'READY') {
      data.readyAt = new Date();
      await tx.orderItem.updateMany({ where: { orderId: id }, data: { ready: true } });
    }
    if (next === 'COMPLETED') data.completedAt = new Date();
    if (next === 'CANCELLED') {
      data.cancelledAt = new Date();
      data.cancellationReason = reason;
    }
    await audit(tx, actor.id, `ORDER_${next}`, 'order', id, { reason });
    return tx.order.update({ where: { id }, data });
  });
  publish(
    next === 'READY'
      ? 'orders:ready'
      : next === 'CANCELLED'
        ? 'orders:cancelled'
        : 'orders:updated',
  );
  publish('inventory:updated');
  return result;
}
export async function refundOrder(
  id: string,
  amount: number,
  reason: string,
  key: string,
  actor: Actor,
  cashReturned: boolean,
) {
  const payment = await db.payment.findFirstOrThrow({ where: { orderId: id } });
  if (isHostedPayment(payment.gateway))
    return requestHostedRefund(id, amount, reason, key, actor.id);
  const result = await transaction(async (tx) => {
    const existing = await tx.refund.findUnique({ where: { idempotencyKey: key } });
    if (existing) {
      assert(existing.orderId === id && existing.amount === amount, 'Refund key conflict.', 409);
      return existing;
    }
    const order = await tx.order.findUniqueOrThrow({ where: { id } });
    assert(
      ['PAID', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus),
      'Only paid balances can be refunded.',
      409,
    );
    assert(
      amount > 0 && amount <= order.total - order.refunded,
      'Refund exceeds the remaining balance.',
    );
    assert(
      order.paymentMethod !== 'CASH' || cashReturned,
      'Confirm that the cash was returned before recording the refund.',
    );
    assert(
      order.status === 'CANCELLED' || order.status === 'COMPLETED',
      'Complete or cancel this order before issuing a refund.',
      409,
    );
    assert(
      order.paymentMethod === 'CASH' || config.PAYMENT_MODE === 'sandbox',
      'A live refund provider is required.',
      503,
    );
    const refunded = order.refunded + amount;
    let shiftId: string | undefined;
    if (order.paymentMethod === 'CASH') {
      const drawer = await tx.cashierShift.findFirst({
        where: { userId: actor.id, closedAt: null },
      });
      assert(
        drawer,
        'Open your own cashier shift before returning cash, so the refund is reconciled to the correct drawer.',
        409,
      );
      shiftId = drawer.id;
    }
    const r = await tx.refund.create({
      data: {
        orderId: id,
        amount,
        reason,
        idempotencyKey: key,
        actorId: actor.id,
        shiftId,
        providerId: order.paymentMethod === 'CASH' ? undefined : `sandbox_refund_${randomUUID()}`,
      },
    });
    await tx.order.update({
      where: { id },
      data: {
        refunded,
        paymentStatus: refunded === order.total ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
      },
    });
    await audit(tx, actor.id, 'REFUND_COMPLETED', 'order', id, { amount, reason });
    return r;
  });
  publish();
  return result;
}
export async function expireOrders() {
  const hosted = await db.order.findMany({
    where: {
      status: 'PENDING_PAYMENT',
      paymentStatus: 'PENDING',
      expiresAt: { lte: new Date() },
      payments: { some: { gateway: { in: ['paymongo_test', 'paymongo_live'] } } },
    },
    select: { id: true },
    take: 3,
    orderBy: { expiresAt: 'asc' },
  });
  const online = await Promise.allSettled(hosted.map((order) => closeHostedCheckout(order.id)));
  if (online.some((result) => result.status === 'rejected'))
    console.warn('Some online checkouts could not be reconciled; their stock remains reserved.');
  const count = await transaction(async (tx) => {
    const orders = await tx.order.findMany({
      where: {
        status: 'PENDING_PAYMENT',
        paymentStatus: 'PENDING',
        expiresAt: { lte: new Date() },
        payments: { none: { gateway: { in: ['paymongo_test', 'paymongo_live'] } } },
      },
      take: 200,
    });
    for (const o of orders) {
      await release(tx, o.id);
      await tx.payment.updateMany({
        where: { orderId: o.id, status: 'PENDING' },
        data: { status: 'EXPIRED' },
      });
      await tx.order.update({
        where: { id: o.id },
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
      await audit(tx, undefined, 'ORDER_EXPIRED', 'order', o.id);
    }
    return orders.length;
  });
  if (count) {
    publish();
    publish('inventory:updated');
  }
  return count + online.filter((result) => result.status === 'fulfilled' && result.value).length;
}
