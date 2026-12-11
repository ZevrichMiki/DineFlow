import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { randomUUID, createHmac } from 'node:crypto';
import { db, transaction, audit } from './db.js';
import { requirePermission } from './auth.js';
import { assert } from './errors.js';
import { publish } from './realtime.js';
import { config, isVercel } from './config.js';
import { centavos, roleNames } from '../../shared/domain.js';
import { webhook } from './orders.js';
const text = z.string().trim().min(1).max(200);
const safeImage = z
  .string()
  .max(2000)
  .refine(
    (s) => /^\/(assets|uploads)\/[a-zA-Z0-9._/-]+$/.test(s) || /^https:\/\//.test(s),
    'Use a local asset or HTTPS image.',
  );
const definitions: Record<
  string,
  { model: string; permission: string; schema: z.ZodObject<any>; search: string; include?: any }
> = {
  categories: {
    model: 'category',
    permission: 'menu:write',
    search: 'name',
    schema: z.object({
      name: text,
      icon: text.default('Utensils'),
      sortOrder: z.number().int().min(0).default(0),
      active: z.boolean().default(true),
    }),
  },
  products: {
    model: 'product',
    permission: 'menu:write',
    search: 'name',
    include: {
      category: true,
      station: true,
      modifierGroups: { include: { group: true } },
      recipes: { include: { ingredient: true } },
    },
    schema: z.object({
      name: text,
      description: z.string().max(1000),
      price: centavos,
      categoryId: text,
      stationId: text.nullable().optional(),
      imageUrl: safeImage.default('/assets/fallback.svg'),
      available: z.boolean().default(true),
      archived: z.boolean().default(false),
      featured: z.boolean().default(false),
      bestseller: z.boolean().default(false),
      isCombo: z.boolean().default(false),
      prepMinutes: z.number().int().min(1).max(120).default(10),
      allergens: z.string().max(300).default(''),
      dietary: z.string().max(300).default(''),
      recommendationIds: z.array(z.string()).max(10).default([]),
    }),
  },
  modifiers: {
    model: 'modifierGroup',
    permission: 'menu:write',
    search: 'name',
    include: { options: { include: { recipes: { include: { ingredient: true } } } } },
    schema: z.object({
      name: text,
      minSelections: z.number().int().min(0).max(10).default(0),
      maxSelections: z.number().int().min(1).max(10).default(1),
      active: z.boolean().default(true),
    }),
  },
  'modifier-options': {
    model: 'modifierOption',
    permission: 'menu:write',
    search: 'name',
    include: { group: true },
    schema: z.object({
      name: text,
      groupId: text,
      price: centavos.default(0),
      active: z.boolean().default(true),
    }),
  },
  inventory: {
    model: 'ingredient',
    permission: 'inventory:write',
    search: 'name',
    include: { supplier: true },
    schema: z.object({
      name: text,
      sku: text,
      category: text,
      unit: z.enum(['pcs', 'g', 'kg', 'ml', 'L']).default('pcs'),
      minimum: z.number().int().min(0).max(1000000).default(10),
      cost: centavos.default(0),
      supplierId: text.nullable().optional(),
      active: z.boolean().default(true),
    }),
  },
  suppliers: {
    model: 'supplier',
    permission: 'inventory:write',
    search: 'name',
    schema: z.object({
      name: text,
      contact: z.string().max(200),
      email: z.union([z.string().email(), z.literal('')]).default(''),
      active: z.boolean().default(true),
    }),
  },
  stations: {
    model: 'kitchenStation',
    permission: 'menu:write',
    search: 'name',
    schema: z.object({ name: text, active: z.boolean().default(true) }),
  },
  kiosks: {
    model: 'kiosk',
    permission: 'users:write',
    search: 'name',
    schema: z.object({ name: text, location: text, active: z.boolean().default(true) }),
  },
  promotions: {
    model: 'promotion',
    permission: 'promotions:write',
    search: 'name',
    include: { _count: { select: { redemptions: true } } },
    schema: z.object({
      name: text,
      code: z
        .string()
        .trim()
        .min(2)
        .max(40)
        .transform((x) => x.toUpperCase()),
      type: z.enum(['PERCENT', 'FIXED']),
      value: centavos,
      minimum: centavos.default(0),
      perOrderMax: centavos.default(1000000),
      maxRedemptions: z.number().int().min(1).max(1000000).default(1000),
      productIds: z.array(z.string()).max(100).default([]),
      categoryIds: z.array(z.string()).max(30).default([]),
      startsAt: z
        .string()
        .datetime()
        .transform((x) => new Date(x)),
      endsAt: z
        .string()
        .datetime()
        .transform((x) => new Date(x)),
      active: z.boolean().default(true),
    }),
  },
};
export const management = Router();
for (const [resource, def] of Object.entries(definitions)) {
  management.get(
    ['products', 'categories'].includes(resource)
      ? `/manage/${resource}`
      : [`/manage/${resource}`, `/${resource}`],
    requirePermission(def.permission),
    async (req, res) => {
      const page = z.coerce
        .number()
        .int()
        .min(1)
        .parse(req.query.page ?? 1);
      const limit = z.coerce
        .number()
        .int()
        .min(1)
        .max(200)
        .parse(req.query.limit ?? 50);
      const search = z
        .string()
        .max(100)
        .parse(req.query.search ?? '');
      const where = {
        ...(search ? { [def.search]: { contains: search, mode: 'insensitive' } } : {}),
        ...(resource === 'products' && req.query.category
          ? { categoryId: String(req.query.category) }
          : {}),
      };
      const model = (db as any)[def.model];
      const sort = z.string().parse(req.query.sort || def.search);
      const direction = z.enum(['asc', 'desc']).parse(req.query.direction ?? 'asc');
      const scalarSorts = new Set([
        ...Object.keys(def.schema.shape),
        ...(resource === 'inventory' ? ['stock', 'reserved'] : []),
      ]);
      let orderBy: any;
      if (sort === 'options.length' && resource === 'modifiers')
        orderBy = { options: { _count: direction } };
      else if (
        ['category.name', 'supplier.name', 'group.name'].includes(sort) &&
        def.include?.[sort.split('.')[0]]
      )
        orderBy = { [sort.split('.')[0]]: { name: direction } };
      else {
        assert(scalarSorts.has(sort), 'Unsupported sort field.');
        orderBy = { [sort]: direction };
      }
      const [data, total] = await Promise.all([
        model.findMany({
          where,
          include: def.include,
          orderBy,
          skip: (page - 1) * limit,
          take: limit,
        }),
        model.count({ where }),
      ]);
      res.json({ data, meta: { page, limit, total } });
    },
  );
  management.post(`/${resource}`, requirePermission(def.permission), async (req, res) => {
    const data = def.schema.strict().parse(req.body);
    const record = await transaction(async (tx) => {
      validateMerged(resource, data);
      const r = await (tx as any)[def.model].create({ data });
      await audit(tx, req.actor!.id, 'CREATE', resource, r.id, data);
      return r;
    });
    publish('menu:updated');
    res.status(201).json({ data: record });
  });
  management.patch(`/${resource}/:id`, requirePermission(def.permission), async (req, res) => {
    const data = def.schema.partial().strict().parse(req.body);
    const record = await transaction(async (tx) => {
      const model = (tx as any)[def.model];
      const old = await model.findUniqueOrThrow({ where: { id: req.params.id } });
      validateMerged(resource, { ...old, ...data });
      const r = await model.update({ where: { id: req.params.id }, data });
      await audit(tx, req.actor!.id, 'UPDATE', resource, r.id, data);
      return r;
    });
    publish('menu:updated');
    res.json({ data: record });
  });
}
function validateMerged(resource: string, data: any) {
  if (resource === 'modifiers')
    assert(data.minSelections <= data.maxSelections, 'Minimum selections cannot exceed maximum.');
  if (resource === 'promotions') {
    assert(data.endsAt > data.startsAt, 'Promotion end must follow start.');
    assert(data.type !== 'PERCENT' || data.value <= 10000, 'Percentage cannot exceed 100%.');
  }
}
management.put('/products/:id/modifiers', requirePermission('menu:write'), async (req, res) => {
  const ids = z.array(text).max(10).parse(req.body.groupIds);
  assert(new Set(ids).size === ids.length, 'Duplicate modifier groups.');
  await transaction(async (tx) => {
    await tx.productModifierGroup.deleteMany({ where: { productId: String(req.params.id) } });
    await tx.productModifierGroup.createMany({
      data: ids.map((groupId) => ({ productId: String(req.params.id), groupId })),
    });
    await audit(tx, req.actor!.id, 'MODIFIERS_ASSIGNED', 'product', String(req.params.id), {
      groupIds: ids,
    });
  });
  publish('menu:updated');
  res.json({ data: { saved: true } });
});
const recipeSchema = z.object({
  entries: z
    .array(z.object({ ingredientId: text, quantity: z.number().int().min(1).max(1000000) }))
    .max(50),
});
management.get('/recipes', requirePermission('inventory:write'), async (_req, res) =>
  res.json({
    data: await db.product.findMany({
      where: { archived: false },
      select: {
        id: true,
        name: true,
        recipes: { include: { ingredient: true } },
        modifierGroups: { include: { group: true } },
      },
      orderBy: { name: 'asc' },
    }),
  }),
);
management.put('/recipes/:id', requirePermission('inventory:write'), async (req, res) => {
  const body = recipeSchema.parse(req.body);
  assert(
    new Set(body.entries.map((x) => x.ingredientId)).size === body.entries.length,
    'An ingredient can appear only once.',
  );
  await transaction(async (tx) => {
    await tx.productRecipe.deleteMany({ where: { productId: String(req.params.id) } });
    await tx.productRecipe.createMany({
      data: body.entries.map((x) => ({ ...x, productId: String(req.params.id) })),
    });
    await audit(tx, req.actor!.id, 'RECIPE_UPDATED', 'product', String(req.params.id), body);
  });
  publish('menu:updated');
  res.json({ data: { saved: true } });
});
management.put('/modifier-recipes/:id', requirePermission('inventory:write'), async (req, res) => {
  const body = recipeSchema.parse(req.body);
  await transaction(async (tx) => {
    await tx.modifierRecipe.deleteMany({ where: { optionId: String(req.params.id) } });
    await tx.modifierRecipe.createMany({
      data: body.entries.map((x) => ({ ...x, optionId: String(req.params.id) })),
    });
    await audit(
      tx,
      req.actor!.id,
      'MODIFIER_RECIPE_UPDATED',
      'modifier',
      String(req.params.id),
      body,
    );
  });
  publish('menu:updated');
  res.json({ data: { saved: true } });
});
management.post(
  '/inventory/:id/movements',
  requirePermission('inventory:write'),
  async (req, res) => {
    const body = z
      .object({
        type: z.enum(['STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT', 'WASTAGE']),
        quantity: z.number().int().min(0).max(10000000),
        note: z.string().trim().min(3).max(500),
      })
      .parse(req.body);
    const data = await transaction(async (tx) => {
      const i = await tx.ingredient.findUniqueOrThrow({ where: { id: String(req.params.id) } });
      const delta =
        body.type === 'ADJUSTMENT'
          ? body.quantity - i.stock
          : body.type === 'STOCK_IN'
            ? body.quantity
            : -body.quantity;
      assert(
        i.stock + delta >= i.reserved,
        'This change would consume stock reserved for active orders.',
        409,
      );
      await tx.ingredient.update({ where: { id: i.id }, data: { stock: { increment: delta } } });
      const r = await tx.inventoryTransaction.create({
        data: {
          ingredientId: i.id,
          type: body.type,
          quantity: delta,
          balance: i.stock + delta,
          note: body.note,
          actorId: req.actor!.id,
        },
      });
      await audit(tx, req.actor!.id, 'INVENTORY_MOVEMENT', 'ingredient', i.id, { ...body, delta });
      return r;
    });
    publish('inventory:updated');
    res.status(201).json({ data });
  },
);
management.get('/inventory/movements', requirePermission('inventory:write'), async (req, res) =>
  res.json({
    data: await db.inventoryTransaction.findMany({
      where: req.query.ingredientId ? { ingredientId: String(req.query.ingredientId) } : {},
      include: { ingredient: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    }),
  }),
);
management.get('/users', requirePermission('users:write'), async (req, res) => {
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .parse(req.query.page ?? 1);
  const limit = z.coerce
    .number()
    .int()
    .min(1)
    .max(200)
    .parse(req.query.limit ?? 20);
  const search = z
    .string()
    .max(100)
    .parse(req.query.search ?? '');
  const sort = z.enum(['name', 'email', 'roleId', 'active']).parse(req.query.sort || 'name');
  const direction = z.enum(['asc', 'desc']).parse(req.query.direction ?? 'asc');
  const where = search
    ? {
        OR: [
          { name: { contains: search, mode: 'insensitive' as const } },
          { email: { contains: search, mode: 'insensitive' as const } },
        ],
      }
    : {};
  const [data, total] = await Promise.all([
    db.user.findMany({
      where,
      select: { id: true, name: true, email: true, roleId: true, active: true, createdAt: true },
      orderBy: { [sort]: direction },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.user.count({ where }),
  ]);
  res.json({ data, meta: { page, limit, total } });
});
const userSchema = z.object({
  name: text,
  email: z
    .string()
    .email()
    .max(200)
    .transform((x) => x.toLowerCase()),
  roleId: z.enum(roleNames),
  active: z.boolean().default(true),
  password: z.string().min(12).max(128),
});
management.post('/users', requirePermission('users:write'), async (req, res) => {
  const { password, ...data } = userSchema.strict().parse(req.body);
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await transaction(async (tx) => {
    const r = await tx.user.create({ data: { ...data, passwordHash } });
    await audit(tx, req.actor!.id, 'USER_CREATED', 'user', r.id, data);
    return r;
  });
  res.status(201).json({ data: { id: user.id } });
});
management.patch('/users/:id', requirePermission('users:write'), async (req, res) => {
  const { password, ...data } = userSchema.partial().strict().parse(req.body);
  const userId = String(req.params.id);
  const passwordHash = password ? await bcrypt.hash(password, 12) : undefined;
  await transaction(async (tx) => {
    const old = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (
      old.roleId === 'ADMIN' &&
      old.active &&
      (data.active === false || (data.roleId && data.roleId !== 'ADMIN'))
    )
      assert(
        (await tx.user.count({ where: { roleId: 'ADMIN', active: true } })) > 1,
        'Keep at least one active administrator.',
      );
    await tx.user.update({ where: { id: userId }, data: { ...data, passwordHash } });
    await tx.session.deleteMany({ where: { userId } });
    await audit(tx, req.actor!.id, 'USER_UPDATED', 'user', userId, {
      ...data,
      passwordChanged: !!password,
    });
  });
  res.json({ data: { saved: true } });
});
management.post('/auth/password', requirePermission('session:use'), async (req, res) => {
  const body = z
    .object({ currentPassword: z.string().max(128), password: z.string().min(12).max(128) })
    .parse(req.body);
  const u = await db.user.findUniqueOrThrow({ where: { id: req.actor!.id } });
  assert(
    await bcrypt.compare(body.currentPassword, u.passwordHash),
    'Current password is incorrect.',
  );
  await transaction(async (tx) => {
    await tx.user.update({
      where: { id: u.id },
      data: { passwordHash: await bcrypt.hash(body.password, 12) },
    });
    await tx.session.deleteMany({ where: { userId: u.id } });
    await audit(tx, u.id, 'PASSWORD_CHANGED', 'user', u.id);
  });
  res.json({ data: { saved: true } });
});
const settingsSchema = z.object({
  name: text,
  tagline: z.string().max(200),
  address: z.string().max(300),
  phone: z.string().max(100),
  logoUrl: z.union([safeImage, z.literal('')]),
  primaryColor: z.string().regex(/^#[a-fA-F0-9]{6}$/),
  currency: z.enum(['PHP', 'USD', 'EUR', 'SGD']),
  taxBps: z.number().int().min(0).max(10000),
  receiptWidth: z.union([z.literal(58), z.literal(80)]),
  prepWarningMinutes: z.number().int().min(1).max(90),
  prepDelayedMinutes: z.number().int().min(2).max(120),
  inactivitySeconds: z.number().int().min(60).max(1800),
  reservationMinutes: z.number().int().min(5).max(60),
  estimatedMinutes: z.number().int().min(1).max(120),
});
management.patch('/settings', requirePermission('users:write'), async (req, res) => {
  const data = settingsSchema.partial().strict().parse(req.body);
  const record = await transaction(async (tx) => {
    const old = await tx.restaurantSettings.findUniqueOrThrow({ where: { id: 'main' } });
    if (data.currency && data.currency !== old.currency)
      assert(
        (await tx.order.count()) === 0,
        'Currency can only change before the first order, to preserve consistent financial reporting.',
      );
    assert(
      (data.prepWarningMinutes ?? old.prepWarningMinutes) <
        (data.prepDelayedMinutes ?? old.prepDelayedMinutes),
      'Delayed threshold must exceed warning threshold.',
    );
    assert(
      !(data.taxBps && data.taxBps !== old.taxBps) ||
        req.body.taxBps === 0 ||
        req.headers['x-confirm-tax-config'] === 'verified',
      'Confirm your verified business tax configuration before enabling tax.',
    );
    const r = await tx.restaurantSettings.update({ where: { id: 'main' }, data });
    await audit(tx, req.actor!.id, 'SETTINGS_UPDATED', 'settings', 'main', data);
    return r;
  });
  publish('menu:updated');
  res.json({ data: record });
});
management.get('/audit-logs', requirePermission('audit:read'), async (req, res) => {
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .parse(req.query.page ?? 1);
  const search = String(req.query.search ?? '').slice(0, 100);
  const where = { action: { contains: search, mode: 'insensitive' as const } };
  const [data, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * 50,
      take: 50,
    }),
    db.auditLog.count({ where }),
  ]);
  res.json({ data, meta: { page, total, limit: 50 } });
});
management.get('/payments', requirePermission('payments:write'), async (_req, res) =>
  res.json({
    data: await db.payment.findMany({
      include: {
        order: { select: { reference: true, status: true, total: true, refunded: true } },
        cashier: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    }),
  }),
);
management.post('/payments/:id/sandbox', requirePermission('payments:write'), async (req, res) => {
  assert(config.PAYMENT_MODE === 'sandbox', 'Sandbox verification is disabled.', 403);
  const payment = await db.payment.findUniqueOrThrow({ where: { id: String(req.params.id) } });
  assert(
    payment.gateway === 'sandbox' && payment.method !== 'CASH',
    'Sandbox controls cannot verify real-provider or cash payments.',
  );
  const status = z.enum(['PAID', 'FAILED']).parse(req.body.status);
  const paymentOrder = await db.order.findUniqueOrThrow({ where: { id: payment.orderId } });
  const raw = Buffer.from(
    JSON.stringify({
      providerId: payment.providerId,
      amount: payment.amount,
      currency: paymentOrder.currency,
      timestamp: Date.now(),
      status,
    }),
  );
  const signature = createHmac('sha256', config.PAYMENT_WEBHOOK_SECRET).update(raw).digest('hex');
  const order = await webhook(raw, signature);
  await transaction((tx) =>
    audit(tx, req.actor!.id, 'SANDBOX_PROVIDER_EVENT', 'payment', payment.id, { status }),
  );
  res.json({ data: { id: order.id, status: order.paymentStatus, mode: 'sandbox' } });
});
management.get('/shifts', requirePermission('shifts:write'), async (req, res) =>
  res.json({
    data: await db.cashierShift.findMany({
      where: req.actor!.roleId === 'CASHIER' ? { userId: req.actor!.id } : {},
      include: { user: { select: { name: true } }, payments: true },
      orderBy: { openedAt: 'desc' },
      take: 100,
    }),
  }),
);
management.post('/shifts', requirePermission('shifts:write'), async (req, res) => {
  const body = z.object({ openingCash: centavos }).parse(req.body);
  const data = await transaction(async (tx) => {
    assert(
      !(await tx.cashierShift.findFirst({ where: { userId: req.actor!.id, closedAt: null } })),
      'You already have an open shift.',
      409,
    );
    const r = await tx.cashierShift.create({ data: { userId: req.actor!.id, ...body } });
    await audit(tx, req.actor!.id, 'SHIFT_OPENED', 'shift', r.id, body);
    return r;
  });
  res.status(201).json({ data });
});
management.post('/shifts/:id/close', requirePermission('shifts:write'), async (req, res) => {
  const body = z
    .object({ closingCash: centavos, note: z.string().max(500).default('') })
    .parse(req.body);
  const data = await transaction(async (tx) => {
    const shift = await tx.cashierShift.findUniqueOrThrow({
      where: { id: String(req.params.id) },
      include: { payments: true },
    });
    assert(
      shift.userId === req.actor!.id ||
        req.actor!.roleId === 'ADMIN' ||
        req.actor!.roleId === 'MANAGER',
      'Only your own shift can be closed.',
      403,
    );
    assert(!shift.closedAt, 'Shift is already closed.', 409);
    const refunds = await tx.refund.aggregate({
      where: { shiftId: shift.id, status: 'COMPLETED' },
      _sum: { amount: true },
    });
    const expectedCash =
      shift.openingCash +
      shift.payments
        .filter((p) => p.status === 'PAID' && p.method === 'CASH')
        .reduce((n, p) => n + p.amount, 0) -
      (refunds._sum.amount ?? 0);
    const r = await tx.cashierShift.update({
      where: { id: shift.id },
      data: {
        ...body,
        expectedCash,
        difference: body.closingCash - expectedCash,
        closedAt: new Date(),
      },
    });
    await audit(tx, req.actor!.id, 'SHIFT_CLOSED', 'shift', r.id, { expectedCash, ...body });
    return r;
  });
  res.json({ data });
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});
management.post(
  '/uploads',
  requirePermission('menu:write'),
  upload.single('image'),
  async (req, res) => {
    assert(req.file, 'Select an image.');
    assert(
      !isVercel,
      'Persistent image uploads need external object storage on Vercel. Use an HTTPS product image URL until storage is connected.',
      503,
    );
    assert(
      ['image/jpeg', 'image/png', 'image/webp'].includes(req.file.mimetype),
      'Use JPEG, PNG, or WebP.',
    );
    await mkdir('uploads', { recursive: true });
    const name = `${randomUUID()}.webp`;
    try {
      const decoded = sharp(req.file.buffer, { limitInputPixels: 20000000 });
      const metadata = await decoded.metadata();
      assert(
        ['jpeg', 'png', 'webp'].includes(metadata.format ?? ''),
        'The decoded file must be JPEG, PNG or WebP.',
      );
      await decoded
        .rotate()
        .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 85 })
        .toFile(`uploads/${name}`);
    } catch {
      assert(false, 'This file could not be decoded as a supported image.');
    }
    res.status(201).json({ data: { url: `/uploads/${name}` } });
  },
);
