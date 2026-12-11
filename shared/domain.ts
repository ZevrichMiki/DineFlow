import { z } from 'zod';
export const roleNames = ['ADMIN', 'MANAGER', 'CASHIER', 'KITCHEN'] as const;
export const statuses = [
  'PENDING_PAYMENT',
  'QUEUED',
  'PREPARING',
  'READY',
  'COMPLETED',
  'CANCELLED',
] as const;
export const methods = ['CASH', 'GCASH', 'MAYA', 'CARD', 'QRPH'] as const;
export const centavos = z.number().int().min(0).max(100000000);
export const cartLine = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().min(1).max(30),
  modifierIds: z.array(z.string()).max(30).default([]),
  instructions: z.string().trim().max(300).default(''),
});
export const checkoutSchema = z
  .object({
    idempotencyKey: z.string().uuid(),
    accessToken: z.string().min(32).max(128),
    dining: z.enum(['DINE_IN', 'TAKE_OUT']),
    paymentMethod: z.enum(methods),
    items: z.array(cartLine).min(1).max(30),
    coupon: z.string().trim().max(40).optional(),
    kioskId: z.string().optional(),
    expectedTotal: centavos.optional(),
  })
  .strict();
export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type RoleName = (typeof roleNames)[number];
export const permissions: Record<RoleName, string[]> = {
  ADMIN: ['*'],
  MANAGER: [
    'orders:read',
    'orders:write',
    'orders:approve',
    'kitchen:write',
    'inventory:write',
    'reports:read',
    'menu:write',
    'promotions:write',
    'payments:write',
    'shifts:write',
    'settings:read',
    'audit:read',
  ],
  CASHIER: ['orders:read', 'orders:write', 'payments:write', 'shifts:write'],
  KITCHEN: ['kitchen:write'],
};
export function hasPermission(grants: string[], permission: string) {
  return grants.includes('*') || grants.includes(permission);
}
export function money(value: number, currency = 'PHP') {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(value / 100);
}
export function computeTotals(subtotal: number, discount: number, taxBps: number) {
  if (
    ![subtotal, discount, taxBps].every(Number.isSafeInteger) ||
    discount < 0 ||
    discount > subtotal ||
    taxBps < 0 ||
    taxBps > 10000
  )
    throw new Error('Invalid monetary calculation');
  const tax = Math.floor(((subtotal - discount) * taxBps + 5000) / 10000);
  return { subtotal, discount, tax, total: subtotal - discount + tax };
}
export const transitions: Record<string, string[]> = {
  PENDING_PAYMENT: ['CANCELLED'],
  QUEUED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};
