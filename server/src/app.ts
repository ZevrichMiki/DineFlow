import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { ZodError, z } from 'zod';
import { Prisma } from '@prisma/client';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { availablePaymentMethods, config, isVercel, trustedOrigins } from './config.js';
import { db, transaction, audit } from './db.js';
import { authenticate, requirePermission, login, logout, refresh, digest } from './auth.js';
import { AppError, assert } from './errors.js';
import {
  createOrder,
  editUnpaid,
  orderInclude,
  safeOrder,
  priceCart,
  acceptCash,
  transitionOrder,
  refundOrder,
  webhook,
  expireOrders,
} from './orders.js';
import { management } from './management.js';
import { reports } from './reports.js';
import {
  initializeHostedCheckout,
  syncHostedPayment,
  hostedWebhook,
  recoverHostedCheckout,
} from './payment-service.js';
import { publish } from './realtime.js';
import { checkoutSchema, centavos, hasPermission } from '../../shared/domain.js';
export function createApp() {
  const app = express();
  if (isVercel) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy:
        config.NODE_ENV === 'production'
          ? {
              directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'", "'unsafe-inline'"],
                imgSrc: ["'self'", 'data:', 'https:'],
                connectSrc: ["'self'"],
                fontSrc: ["'self'"],
                frameAncestors: ["'none'"],
              },
            }
          : false,
    }),
  );
  app.use(cors({ origin: [...trustedOrigins], credentials: true }));
  app.post(
    '/api/payments/webhook',
    express.raw({ type: 'application/json', limit: '20kb' }),
    async (req, res) => {
      const order = await webhook(req.body, String(req.headers['x-payment-signature'] ?? ''));
      res.json({ data: { accepted: true, orderId: order.id } });
    },
  );
  app.post(
    '/api/payments/paymongo/webhook',
    express.raw({ type: 'application/json', limit: '200kb' }),
    async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        data: await hostedWebhook(req.body, String(req.headers['paymongo-signature'] ?? '')),
      });
    },
  );
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use(
    '/api',
    rateLimit({
      windowMs: 60000,
      limit: config.NODE_ENV === 'test' ? 10000 : 500,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
  );
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      !trustedOrigins.has(req.headers.origin ?? '')
    )
      return next(
        new AppError(
          403,
          'This request did not originate from the restaurant application.',
          'ORIGIN',
        ),
      );
    next();
  });
  app.use('/api', authenticate);
  if (isVercel) {
    let lastExpiryCheck = 0;
    let cleanup: Promise<unknown> | undefined;
    app.use('/api', async (req, _res, next) => {
      if (
        Date.now() - lastExpiryCheck >= 15000 ||
        (req.method === 'POST' && ['/orders', '/orders/quote'].includes(req.path))
      ) {
        cleanup ??= expireOrders()
          .then(() => {
            lastExpiryCheck = Date.now();
          })
          .finally(() => {
            cleanup = undefined;
          });
        await cleanup;
      }
      next();
    });
  }
  app.get('/api/health', async (_req, res) => {
    await db.$queryRaw`SELECT 1`;
    res.json({
      data: {
        status: 'ok',
        database: 'postgresql',
        databaseProvider: config.DATABASE_PROVIDER,
        paymentMode: config.PAYMENT_MODE,
      },
    });
  });
  app.post(
    '/api/auth/login',
    rateLimit({
      windowMs: 900000,
      limit: config.NODE_ENV === 'test' ? 1000 : 15,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
    login,
  );
  app.post('/api/auth/refresh', refresh);
  app.post('/api/auth/logout', requirePermission('session:use'), logout);
  app.get('/api/auth/me', (req, res) => {
    assert(req.actor, 'Please sign in.', 401);
    res.json({ data: req.actor });
  });
  app.get('/api/settings', async (_req, res) => {
    const s = await db.restaurantSettings.findUniqueOrThrow({ where: { id: 'main' } });
    res.json({
      data: {
        ...s,
        paymentMode: config.PAYMENT_MODE,
        paymentMethods: availablePaymentMethods().filter(
          (method) => method === 'CASH' || s.currency === 'PHP',
        ),
        businessTimezone: config.BUSINESS_TIMEZONE,
        imageUploadsAvailable: !isVercel,
      },
    });
  });
  app.get('/api/categories', async (_req, res) =>
    res.json({
      data: await db.category.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }),
    }),
  );
  app.get('/api/products', async (req, res) => {
    const search = z
      .string()
      .max(100)
      .parse(req.query.search ?? '');
    const products = await db.product.findMany({
      where: {
        archived: false,
        category: { active: true },
        ...(req.query.category ? { categoryId: String(req.query.category) } : {}),
        name: { contains: search, mode: 'insensitive' },
      },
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
      orderBy: [{ featured: 'desc' }, { name: 'asc' }],
    });
    res.json({
      data: products.map((p) => {
        const { recipes, modifierGroups, ...safe } = p;
        const validRequiredChoices = modifierGroups
          .filter((link) => link.group.active)
          .every(
            ({ group }) =>
              group.options.filter(
                (o) =>
                  o.active &&
                  o.recipes.every(
                    (r) =>
                      r.ingredient.active &&
                      r.ingredient.stock - r.ingredient.reserved >= r.quantity,
                  ),
              ).length >= group.minSelections,
          );
        return {
          ...safe,
          available:
            p.available &&
            validRequiredChoices &&
            recipes.every(
              (r) =>
                r.ingredient.active && r.ingredient.stock - r.ingredient.reserved >= r.quantity,
            ),
          modifierGroups: modifierGroups
            .filter((g) => g.group.active)
            .map((g) => ({
              ...g.group,
              options: g.group.options.map((o) => ({
                id: o.id,
                name: o.name,
                price: o.price,
                active:
                  o.active &&
                  o.recipes.every(
                    (r) =>
                      r.ingredient.active &&
                      r.ingredient.stock - r.ingredient.reserved >= r.quantity,
                  ),
              })),
            })),
        };
      }),
    });
  });
  app.post('/api/orders/quote', async (req, res) => {
    const input = checkoutSchema.pick({ items: true, coupon: true }).parse(req.body);
    const priced = await transaction((tx) => priceCart(tx, input));
    res.json({
      data: {
        subtotal: priced.subtotal,
        discount: priced.discount,
        tax: priced.tax,
        total: priced.total,
        items: priced.items.map(({ name, unitPrice, lineTotal }) => ({
          name,
          unitPrice,
          lineTotal,
        })),
      },
    });
  });
  app.post(
    '/api/orders',
    rateLimit({
      windowMs: 60000,
      limit: config.NODE_ENV === 'test' ? 1000 : 30,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
    async (req, res) => {
      if (req.actor)
        assert(
          hasPermission(req.actor.permissions, 'orders:write'),
          'You cannot create counter orders.',
          403,
        );
      res.status(201).json({ data: await createOrder(req.body, req.actor) });
    },
  );
  app.get('/api/orders', requirePermission('orders:read'), async (req, res) => {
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
    const where: Prisma.OrderWhereInput = {
      ...(req.query.status ? { status: String(req.query.status) } : {}),
      ...(search ? { reference: { contains: search, mode: 'insensitive' } } : {}),
    };
    const [data, total] = await Promise.all([
      db.order.findMany({
        where,
        include: orderInclude,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.order.count({ where }),
    ]);
    res.json({ data: data.map(safeOrder), meta: { page, limit, total } });
  });
  app.get('/api/orders/:id', async (req, res) => {
    const order = await db.order.findUnique({
      where: { id: String(req.params.id) },
      include: orderInclude,
    });
    assert(order, 'Order not found.', 404);
    const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    assert(
      (req.actor && hasPermission(req.actor.permissions, 'orders:read')) ||
        (token.length >= 32 && digest(token) === order.accessHash),
      'This order is private.',
      403,
    );
    res.json({ data: safeOrder(order) });
  });
  async function authorizeOrderPayment(req: express.Request) {
    const order = await db.order.findUnique({ where: { id: String(req.params.id) } });
    assert(order, 'Order not found.', 404);
    const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    const customer = token.length >= 32 && digest(token) === order.accessHash;
    const staff =
      req.actor &&
      hasPermission(req.actor.permissions, 'payments:write') &&
      req.headers['x-csrf-token'] === req.actor.csrfToken;
    assert(customer || staff, 'This payment is private. Reopen the saved order or sign in.', 403);
    return order;
  }
  const gatewayLimit = rateLimit({
    windowMs: 60000,
    limit: config.NODE_ENV === 'test' ? 1000 : 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
  app.post('/api/orders/:id/payment-session', gatewayLimit, async (req, res) => {
    const order = await authorizeOrderPayment(req);
    res.json({ data: await initializeHostedCheckout(order.id, req.headers.origin!) });
  });
  app.post('/api/orders/:id/payment-status', gatewayLimit, async (req, res) => {
    const order = await authorizeOrderPayment(req);
    await syncHostedPayment(order.id);
    res.json({
      data: safeOrder(
        await db.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude }),
      ),
    });
  });
  app.post(
    '/api/orders/:id/payment-recovery',
    requirePermission('orders:approve'),
    async (req, res) => {
      const body = z
        .object({ sessionId: z.string().regex(/^cs_[A-Za-z0-9]+$/) })
        .strict()
        .parse(req.body);
      await recoverHostedCheckout(String(req.params.id), body.sessionId, req.actor!.id);
      res.json({
        data: safeOrder(
          await db.order.findUniqueOrThrow({
            where: { id: String(req.params.id) },
            include: orderInclude,
          }),
        ),
      });
    },
  );
  app.put('/api/orders/:id', requirePermission('orders:write'), async (req, res) =>
    res.json({ data: await editUnpaid(String(req.params.id), req.body, req.actor!) }),
  );
  app.post('/api/orders/:id/cash', requirePermission('payments:write'), async (req, res) =>
    res.json({
      data: await acceptCash(
        String(req.params.id),
        z.object({ received: centavos }).parse(req.body).received,
        req.actor!,
      ),
    }),
  );
  app.post('/api/orders/:id/status', requirePermission('orders:write'), async (req, res) => {
    const b = z
      .object({
        status: z.enum(['CANCELLED', 'COMPLETED']),
        reason: z.string().max(500).default(''),
      })
      .parse(req.body);
    res.json({
      data: await transitionOrder(String(req.params.id), b.status, req.actor!, b.reason),
    });
  });
  app.post('/api/orders/:id/discount', requirePermission('orders:approve'), async (req, res) => {
    const b = z
      .object({ amount: centavos, reason: z.string().trim().min(3).max(500) })
      .parse(req.body);
    const order = await transaction(async (tx) => {
      const o = await tx.order.findUniqueOrThrow({ where: { id: String(req.params.id) } });
      assert(
        o.status === 'PENDING_PAYMENT' && o.paymentStatus === 'PENDING' && o.expiresAt > new Date(),
        'Only active unpaid orders can be discounted.',
        409,
      );
      assert(
        !(await tx.payment.findFirst({
          where: { orderId: o.id, gateway: { in: ['paymongo_test', 'paymongo_live'] } },
        })),
        'Cancel this online checkout and create a new order to change its total.',
        409,
      );
      assert(!o.promotionCode, 'Remove the coupon before applying a manual discount.');
      assert(b.amount < o.subtotal, 'Discount must be below the subtotal.');
      const { computeTotals } = await import('../../shared/domain.js');
      const totals = computeTotals(o.subtotal, b.amount, o.taxBps);
      await tx.payment.updateMany({
        where: { orderId: o.id, status: 'PENDING' },
        data: { amount: totals.total },
      });
      const result = await tx.order.update({ where: { id: o.id }, data: totals });
      await audit(tx, req.actor!.id, 'MANUAL_DISCOUNT', 'order', o.id, b);
      return result;
    });
    publish();
    res.json({ data: order });
  });
  app.post('/api/refunds', requirePermission('orders:approve'), async (req, res) => {
    const b = z
      .object({
        orderId: z.string(),
        amount: centavos,
        reason: z.string().trim().min(3).max(500),
        idempotencyKey: z.string().uuid(),
        cashReturned: z.boolean().default(false),
      })
      .parse(req.body);
    res.status(201).json({
      data: await refundOrder(
        b.orderId,
        b.amount,
        b.reason,
        b.idempotencyKey,
        req.actor!,
        b.cashReturned,
      ),
    });
  });
  app.get('/api/kitchen', requirePermission('kitchen:write'), async (req, res) => {
    const history = req.query.history === 'true';
    const data = await db.order.findMany({
      where: {
        status: { in: history ? ['COMPLETED', 'CANCELLED'] : ['QUEUED', 'PREPARING', 'READY'] },
        paymentStatus: { in: ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
      },
      include: { items: { include: { modifiers: true } } },
      orderBy: { createdAt: history ? 'desc' : 'asc' },
      take: 100,
    });
    res.json({
      data: data.map(({ accessHash: _a, requestHash: _b, idempotencyKey: _c, ...o }) => ({
        id: o.id,
        reference: o.reference,
        queueNumber: o.queueNumber,
        dining: o.dining,
        status: o.status,
        createdAt: o.createdAt,
        preparingAt: o.preparingAt,
        items: o.items,
      })),
    });
  });
  app.post('/api/kitchen/:id/status', requirePermission('kitchen:write'), async (req, res) => {
    const b = z.object({ status: z.enum(['PREPARING', 'READY', 'COMPLETED']) }).parse(req.body);
    res.json({ data: await transitionOrder(String(req.params.id), b.status, req.actor!) });
  });
  app.post(
    '/api/kitchen/:id/items/:itemId/ready',
    requirePermission('kitchen:write'),
    async (req, res) => {
      await transaction(async (tx) => {
        const o = await tx.order.findUniqueOrThrow({ where: { id: String(req.params.id) } });
        assert(o.status === 'PREPARING', 'Start preparing this order first.', 409);
        const item = await tx.orderItem.findFirst({
          where: { id: String(req.params.itemId), orderId: o.id },
        });
        assert(item, 'Item not found.', 404);
        await tx.orderItem.update({ where: { id: item.id }, data: { ready: true } });
        await audit(tx, req.actor!.id, 'ITEM_READY', 'order', o.id, { itemId: item.id });
      });
      publish();
      res.json({ data: { ready: true } });
    },
  );
  app.get('/api/queue', async (_req, res) =>
    res.json({
      data: await db.order.findMany({
        where: { status: { in: ['QUEUED', 'PREPARING', 'READY'] } },
        select: { queueNumber: true, status: true },
        orderBy: { createdAt: 'asc' },
        take: 200,
      }),
    }),
  );
  app.use('/api/reports', reports);
  app.use('/api', management);
  app.use(
    '/uploads',
    express.static(path.resolve('uploads'), {
      dotfiles: 'deny',
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    }),
  );
  if (!isVercel && config.NODE_ENV === 'production' && existsSync('dist/client/index.html')) {
    app.use(express.static('dist/client'));
    app.get('/{*path}', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.resolve('dist/client/index.html'));
    });
  }
  app.use('/api', (_req, _res, next) =>
    next(new AppError(404, 'API endpoint not found.', 'NOT_FOUND')),
  );
  app.use(
    (error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      if (error instanceof ZodError)
        return res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
          },
        });
      if (error instanceof AppError)
        return res
          .status(error.status)
          .json({ error: { code: error.code, message: error.message } });
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025')
          return res
            .status(404)
            .json({ error: { code: 'NOT_FOUND', message: 'Record not found.' } });
        if (['P2002', 'P2003', 'P2004'].includes(error.code))
          return res.status(409).json({
            error: {
              code: 'CONFLICT',
              message: 'This change conflicts with an existing record or an inventory constraint.',
            },
          });
      }
      if ((error as any)?.code === 'LIMIT_FILE_SIZE')
        return res
          .status(413)
          .json({ error: { code: 'UPLOAD_SIZE', message: 'Image must be under 5 MB.' } });
      console.error(error);
      res.status(500).json({
        error: {
          code: 'INTERNAL_ERROR',
          message: 'The request could not be completed. Please try again.',
        },
      });
    },
  );
  return app;
}
