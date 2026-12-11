import type { Tx } from './db.js';
export async function release(tx: Tx, orderId: string) {
  const reservations = await tx.inventoryReservation.findMany({
    where: { orderId, status: 'RESERVED' },
  });
  for (const r of reservations) {
    await tx.ingredient.update({
      where: { id: r.ingredientId },
      data: { reserved: { decrement: r.quantity } },
    });
    await tx.inventoryReservation.update({ where: { id: r.id }, data: { status: 'RELEASED' } });
  }
  await tx.promotionRedemption.updateMany({ where: { orderId }, data: { active: false } });
}
