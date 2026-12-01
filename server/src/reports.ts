import { Router } from 'express';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { db } from './db.js';
import { requirePermission } from './auth.js';
import { assert } from './errors.js';
import { businessDay, config } from './config.js';
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export async function getReport(query: Record<string, unknown>) {
  const from = date.parse(query.from ?? businessDay(new Date(Date.now() - 6 * 86400000)));
  const to = date.parse(query.to ?? businessDay());
  assert(
    Number.isFinite(Date.parse(from)) &&
      Number.isFinite(Date.parse(to)) &&
      new Date(from).toISOString().slice(0, 10) === from &&
      new Date(to).toISOString().slice(0, 10) === to,
    'Choose valid calendar dates.',
  );
  assert(from <= to, 'Start date must precede end date.');
  assert(
    (Date.parse(to) - Date.parse(from)) / 86400000 <= 366,
    'Choose a range of at most 366 days.',
  );
  // Filter business-day snapshots rather than the server machine timezone.
  const orders = await db.order.findMany({
    where: { businessDay: { gte: from, lte: to } },
    include: {
      items: { include: { product: { include: { category: true } } } },
      refunds: true,
      payments: true,
    },
    orderBy: { createdAt: 'asc' },
  });
  const recognized = orders.filter(
    (o) =>
      o.status !== 'CANCELLED' &&
      ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(o.paymentStatus),
  );
  const aggregate = (key: (o: (typeof orders)[number]) => string) => {
    const map = new Map<string, { name: string; sales: number; orders: number }>();
    for (const o of recognized) {
      const name = key(o);
      const row = map.get(name) ?? { name, sales: 0, orders: 0 };
      row.sales += o.total - o.refunded;
      row.orders++;
      map.set(name, row);
    }
    return [...map.values()];
  };
  const products = new Map<string, { name: string; quantity: number; sales: number }>();
  const categories = new Map<string, number>();
  for (const o of recognized)
    for (const i of o.items) {
      const p = products.get(i.name) ?? { name: i.name, quantity: 0, sales: 0 };
      p.quantity += i.quantity;
      p.sales += i.lineTotal;
      products.set(i.name, p);
      categories.set(
        i.categoryName || i.product.category.name,
        (categories.get(i.categoryName || i.product.category.name) ?? 0) + i.lineTotal,
      );
    }
  const sales = recognized.reduce((n, o) => n + o.total - o.refunded, 0);
  const completed = orders.filter((o) => o.status === 'COMPLETED').length;
  const ready = recognized.filter((o) => o.preparingAt && o.readyAt);
  const days = Math.floor((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  const priorTo = businessDay(new Date(Date.parse(from + 'T12:00:00Z') - 86400000));
  const priorFrom = businessDay(new Date(Date.parse(from + 'T12:00:00Z') - days * 86400000));
  const previous = await db.order.aggregate({
    where: {
      businessDay: { gte: priorFrom, lte: priorTo },
      status: { not: 'CANCELLED' },
      paymentStatus: { in: ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
    },
    _sum: { total: true, refunded: true },
  });
  const previousSales = (previous._sum.total ?? 0) - (previous._sum.refunded ?? 0);
  const ingredients = await db.ingredient.findMany({
    where: { active: true },
    orderBy: { stock: 'asc' },
  });
  const daily = aggregate((o) => o.businessDay);
  const dailyFilled = Array.from({ length: days }, (_, i) => {
    const name = businessDay(new Date(Date.parse(from + 'T12:00:00Z') + i * 86400000));
    return daily.find((x) => x.name === name) ?? { name, sales: 0, orders: 0 };
  });
  const hourly = aggregate(
    (o) =>
      new Intl.DateTimeFormat('en-GB', {
        timeZone: config.BUSINESS_TIMEZONE,
        hour: '2-digit',
        hourCycle: 'h23',
      }).format(o.createdAt) + ':00',
  );
  const movementCandidates = await db.inventoryTransaction.findMany({
    where: {
      createdAt: {
        gte: new Date(Date.parse(from) - 86400000),
        lt: new Date(Date.parse(to) + 2 * 86400000),
      },
    },
    include: { ingredient: { select: { name: true, unit: true } } },
    orderBy: { createdAt: 'desc' },
  });
  const inventoryMovements = movementCandidates.filter(
    (m) => businessDay(m.createdAt) >= from && businessDay(m.createdAt) <= to,
  );
  const consumptionMap = new Map<
    string,
    { name: string; unit: string; quantity: number; wastage: number }
  >();
  for (const m of inventoryMovements) {
    if (!['CONSUMPTION', 'WASTAGE'].includes(m.type)) continue;
    const row = consumptionMap.get(m.ingredientId) ?? {
      name: m.ingredient.name,
      unit: m.ingredient.unit,
      quantity: 0,
      wastage: 0,
    };
    if (m.type === 'CONSUMPTION') row.quantity -= m.quantity;
    else row.wastage -= m.quantity;
    consumptionMap.set(m.ingredientId, row);
  }
  return {
    from,
    to,
    kpis: {
      sales,
      totalOrders: orders.length,
      paidOrders: recognized.length,
      averageOrder: recognized.length ? Math.round(sales / recognized.length) : 0,
      completed,
      pending: orders.filter((o) => !['COMPLETED', 'CANCELLED'].includes(o.status)).length,
      cancelled: orders.filter((o) => o.status === 'CANCELLED').length,
      refunds: orders.reduce((n, o) => n + o.refunded, 0),
      discounts: recognized.reduce((n, o) => n + o.discount, 0),
      averagePrepMinutes: ready.length
        ? Math.round(
            ready.reduce(
              (n, o) => n + (o.readyAt!.getTime() - o.preparingAt!.getTime()) / 60000,
              0,
            ) / ready.length,
          )
        : 0,
      previousSales,
      changePercent: previousSales
        ? Math.round(((sales - previousSales) * 100) / previousSales)
        : null,
      inventoryValue: ingredients.reduce((n, i) => n + i.stock * i.cost, 0),
    },
    daily: dailyFilled,
    hourly: Array.from(
      { length: 24 },
      (_, h) =>
        hourly.find((x) => x.name === String(h).padStart(2, '0') + ':00') ?? {
          name: String(h).padStart(2, '0') + ':00',
          sales: 0,
          orders: 0,
        },
    ),
    monthly: aggregate((o) => o.businessDay.slice(0, 7)),
    weekly: aggregate((o) => {
      const d = new Date(o.businessDay + 'T12:00:00Z');
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      return d.toISOString().slice(0, 10);
    }),
    paymentMethods: aggregate((o) => o.paymentMethod),
    dining: aggregate((o) => o.dining),
    categories: [...categories].map(([name, sales]) => ({ name, sales })),
    products: [...products.values()].sort((a, b) => b.quantity - a.quantity),
    lowStock: ingredients.filter((i) => i.stock - i.reserved <= i.minimum),
    consumption: [...consumptionMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
    inventoryMovements: inventoryMovements.map((m) => ({
      ingredient: m.ingredient.name,
      unit: m.ingredient.unit,
      type: m.type,
      quantity: m.quantity,
      balance: m.balance,
      note: m.note,
      date: m.createdAt,
    })),
    transactions: orders.map((o) => ({
      id: o.id,
      reference: o.reference,
      date: o.createdAt,
      dining: o.dining,
      status: o.status,
      payment: o.paymentStatus,
      method: o.paymentMethod,
      total: o.total,
      discount: o.discount,
      refunded: o.refunded,
      net: o.status !== 'CANCELLED' && o.paidAt ? o.total - o.refunded : 0,
    })),
  };
}
export const reports = Router();
reports.get('/', requirePermission('reports:read'), async (req, res) =>
  res.json({ data: await getReport(req.query) }),
);
reports.get('/export.csv', requirePermission('reports:read'), async (req, res) => {
  const r = await getReport(req.query);
  const escape = (v: unknown) =>
    '"' +
    String(v ?? '')
      .replace(/^[=+@-]/, "'")
      .replaceAll('"', '""') +
    '"';
  res
    .type('text/csv')
    .attachment(`dineflow-${r.from}-${r.to}.csv`)
    .send(
      [
        'reference,date,dining,status,payment,method,total_centavos,discount_centavos,refund_centavos,net_centavos',
        ...r.transactions.map((t) =>
          [
            t.reference,
            t.date.toISOString(),
            t.dining,
            t.status,
            t.payment,
            t.method,
            t.total,
            t.discount,
            t.refunded,
            t.net,
          ]
            .map(escape)
            .join(','),
        ),
      ].join('\r\n'),
    );
});
reports.get('/inventory.csv', requirePermission('reports:read'), async (req, res) => {
  const report = await getReport(req.query);
  const escape = (value: unknown) =>
    '"' +
    String(value ?? '')
      .replace(/^[=+@-]/, "'")
      .replaceAll('"', '""') +
    '"';
  res
    .type('text/csv')
    .attachment(`inventory-${report.from}-${report.to}.csv`)
    .send(
      [
        'date,ingredient,unit,type,quantity,balance,note',
        ...report.inventoryMovements.map((m) =>
          [m.date.toISOString(), m.ingredient, m.unit, m.type, m.quantity, m.balance, m.note]
            .map(escape)
            .join(','),
        ),
      ].join('\r\n'),
    );
});
reports.get('/export.pdf', requirePermission('reports:read'), async (req, res) => {
  const r = await getReport(req.query);
  const settings = await db.restaurantSettings.findUniqueOrThrow({ where: { id: 'main' } });
  res.type('application/pdf').attachment(`dineflow-${r.from}-${r.to}.pdf`);
  const doc = new PDFDocument({ margin: 45 });
  doc.pipe(res);
  doc
    .fontSize(24)
    .text(settings.name)
    .fontSize(12)
    .text(`Sales report | ${r.from} to ${r.to}`)
    .text('Demonstration report. Not a fiscal document.')
    .moveDown();
  doc
    .fontSize(16)
    .text(`Net recognized sales: PHP ${(r.kpis.sales / 100).toFixed(2)}`)
    .fontSize(11)
    .text(
      `Orders: ${r.kpis.totalOrders}   Completed: ${r.kpis.completed}   Cancelled: ${r.kpis.cancelled}`,
    )
    .moveDown();
  for (const t of r.transactions) {
    if (doc.y > 710) doc.addPage();
    doc.text(`${t.reference} | ${t.status} | ${t.payment} | PHP ${(t.net / 100).toFixed(2)}`);
  }
  doc.end();
});
