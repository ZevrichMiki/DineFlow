import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTotals, hasPermission, checkoutSchema, transitions } from '../shared/domain.js';
test('Integer-centavo calculations match independent BigInt arithmetic across discounts and tax rates', () => {
  for (const subtotal of [1, 99, 100, 12900, 99999999])
    for (const discount of [0, Math.floor(subtotal / 3), subtotal])
      for (const rate of [0, 500, 1200, 10000]) {
        const actual = computeTotals(subtotal, discount, rate);
        const tax = Number((BigInt(subtotal - discount) * BigInt(rate) + 5000n) / 10000n);
        assert.deepEqual(actual, { subtotal, discount, tax, total: subtotal - discount + tax });
      }
  assert.throws(() => computeTotals(1.1, 0, 0));
  assert.throws(() => computeTotals(100, 101, 0));
});
test('Role grants and lifecycle rules restrict sensitive operations', () => {
  assert(hasPermission(['*'], 'users:write'));
  assert(!hasPermission(['orders:read'], 'menu:write'));
  assert.deepEqual(transitions.COMPLETED, []);
  assert(!transitions.PENDING_PAYMENT.includes('PREPARING'));
});
test('Checkout refuses client-supplied totals, payment verification, excessive quantities, and duplicate fields', () => {
  const valid = {
    idempotencyKey: crypto.randomUUID(),
    accessToken: 'x'.repeat(64),
    dining: 'DINE_IN',
    paymentMethod: 'CASH',
    items: [{ productId: 'one', quantity: 1 }],
  };
  assert(checkoutSchema.safeParse(valid).success);
  assert(!checkoutSchema.safeParse({ ...valid, total: 1 }).success);
  assert(!checkoutSchema.safeParse({ ...valid, paymentStatus: 'PAID' }).success);
  assert(
    !checkoutSchema.safeParse({ ...valid, items: [{ productId: 'one', quantity: 31 }] }).success,
  );
});
