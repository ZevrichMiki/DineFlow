import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { AppError, assert } from './errors.js';

export const paymongoMethods = {
  GCASH: 'gcash',
  MAYA: 'paymaya',
  CARD: 'card',
  QRPH: 'qrph',
} as const;
export type PayMongoMode = 'paymongo_test' | 'paymongo_live';
const resourceId = z.string().regex(/^[a-z]+_[A-Za-z0-9]+$/);
const refundResource = z.object({
  id: resourceId,
  attributes: z.object({
    amount: z.number().int().positive(),
    currency: z.string(),
    livemode: z.boolean(),
    payment_id: resourceId,
    status: z.enum(['pending', 'processing', 'succeeded', 'failed']),
    metadata: z.record(z.string(), z.string()).nullish(),
  }),
});
const paymentResource = z.object({
  id: resourceId,
  attributes: z.object({
    amount: z.number().int().positive(),
    currency: z.string(),
    livemode: z.boolean(),
    status: z.string(),
    source: z.object({ type: z.string() }),
    refunds: z.array(refundResource).default([]),
  }),
});
const sessionResource = z.object({
  id: resourceId,
  attributes: z.object({
    checkout_url: z.string().nullish(),
    livemode: z.boolean(),
    status: z.enum(['active', 'expired']),
    reference_number: z.string(),
    line_items: z
      .array(
        z.object({
          amount: z.number().int().nonnegative(),
          currency: z.string(),
          quantity: z.number().int().positive(),
        }),
      )
      .min(1)
      .max(999),
    payment_method_types: z.array(z.string()).min(1),
    metadata: z.record(z.string(), z.string()).nullish(),
    payments: z.array(paymentResource).default([]),
  }),
});
export type GatewaySession = z.infer<typeof sessionResource>;
const createdSessionResource = z.object({
  id: z.string().regex(/^cs_[A-Za-z0-9]+$/),
  attributes: z.object({ checkout_url: z.string(), livemode: z.boolean() }),
});
export type GatewayCheckout = z.infer<typeof createdSessionResource>;
export type GatewayPayment = z.infer<typeof paymentResource>;
export type GatewayRefund = z.infer<typeof refundResource>;
export class PayMongoError extends AppError {
  constructor(
    public uncertain: boolean,
    public gatewayStatus?: number,
    public providerCodes: string[] = [],
  ) {
    super(
      502,
      uncertain
        ? 'The payment provider has not confirmed the result. Check this saved order before trying another payment.'
        : 'The payment provider could not accept this request. Please retry or choose another payment method.',
      uncertain ? 'PAYMENT_UNCERTAIN' : 'PAYMENT_REJECTED',
    );
  }
}
export function trustedCheckoutUrl(value: string) {
  const url = new URL(value);
  assert(
    url.protocol === 'https:' &&
      url.hostname === 'checkout.paymongo.com' &&
      !url.port &&
      !url.username &&
      !url.password,
    'The payment provider returned an invalid checkout URL.',
    502,
  );
  return url.href;
}
export function verifyPayMongoSignature(
  raw: Buffer,
  header: string,
  secret: string,
  live: boolean,
  now = Date.now(),
) {
  if (!secret || header.length > 1024 || !Buffer.isBuffer(raw)) return false;
  const values = new Map<string, string>();
  for (const field of header.split(',')) {
    const match = /^\s*(t|te|li)=([^,]*)\s*$/.exec(field);
    if (!match || values.has(match[1])) return false;
    values.set(match[1], match[2].trim());
  }
  const stamp = values.get('t') ?? '',
    signature = values.get(live ? 'li' : 'te') ?? '';
  if (!/^\d{10,13}$/.test(stamp) || !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  if (Math.abs(now / 1000 - Number(stamp)) > 300) return false;
  const expected = createHmac('sha256', secret)
    .update(stamp + '.')
    .update(raw)
    .digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
export function parsePayMongoEvent(raw: Buffer) {
  const root = z
    .object({ data: z.record(z.string(), z.unknown()) })
    .parse(JSON.parse(raw.toString('utf8')));
  const envelope = 'attributes' in root.data ? root.data.attributes : root.data;
  return z
    .object({
      type: z.string(),
      livemode: z.boolean(),
      data: z.object({ id: resourceId, attributes: z.record(z.string(), z.unknown()).optional() }),
    })
    .parse(envelope);
}
export function parseGatewayRefund(value: unknown) {
  return refundResource.parse(value);
}
export class PayMongoClient {
  constructor(
    private key: string,
    readonly mode: PayMongoMode,
    private transport: typeof fetch = fetch,
  ) {
    assert(
      key.startsWith(mode === 'paymongo_live' ? 'sk_live_' : 'sk_test_'),
      'Payment credentials do not match this order environment.',
      503,
    );
  }
  async request(path: string, method = 'GET', attributes?: unknown) {
    let response: Response;
    try {
      response = await this.transport('https://api.paymongo.com' + path, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: 'Basic ' + Buffer.from(this.key + ':').toString('base64'),
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        ...(attributes === undefined ? {} : { body: JSON.stringify({ data: { attributes } }) }),
      });
    } catch {
      throw new PayMongoError(true);
    }
    if (!response.ok) {
      // Keep only documented machine-readable codes. Provider details can
      // contain customer or request data and must not reach the customer UI.
      const payload = await response.json().catch(() => null);
      const errors = z
        .object({
          errors: z.array(z.object({ code: z.string().regex(/^[a-z0-9_]{1,80}$/) })).max(20),
        })
        .safeParse(payload);
      throw new PayMongoError(
        response.status >= 500 || [408, 409].includes(response.status),
        response.status,
        errors.success ? errors.data.errors.map((item) => item.code) : [],
      );
    }
    try {
      return await response.json();
    } catch {
      throw new PayMongoError(true);
    }
  }
  private session(value: unknown) {
    try {
      const session = z.object({ data: sessionResource }).parse(value).data;
      assert(
        session.attributes.livemode === (this.mode === 'paymongo_live'),
        'Payment environment mismatch.',
        502,
      );
      if (session.attributes.checkout_url) trustedCheckoutUrl(session.attributes.checkout_url);
      return session;
    } catch {
      throw new PayMongoError(true);
    }
  }
  async createCheckout(
    order: {
      id: string;
      reference: string;
      total: number;
      currency: string;
      paymentMethod: string;
    },
    returnOrigin: string,
  ) {
    assert(
      order.currency === 'PHP' && Number.isSafeInteger(order.total) && order.total >= 100,
      'Online checkout requires at least PHP 1.00.',
    );
    const method = paymongoMethods[order.paymentMethod as keyof typeof paymongoMethods];
    assert(method, 'Unsupported online payment method.');
    const response = await this.request('/v2/checkout_sessions', 'POST', {
      line_items: [
        {
          name: 'DineFlow order ' + order.reference,
          amount: order.total,
          currency: 'PHP',
          quantity: 1,
        },
      ],
      payment_method_types: [method],
      reference_number: order.reference,
      success_url: returnOrigin + '/kiosk/confirmation?payment=return',
      cancel_url: returnOrigin + '/kiosk/confirmation?payment=cancelled',
      show_line_items: true,
      show_description: true,
      send_email_receipt: false,
      pass_on_fees: false,
      description: 'Restaurant order including selected items, discounts and configured tax.',
      metadata: { dineflow_order_id: order.id },
    });
    // v2 creation returns only the URL, mode and timestamps. The caller must
    // persist this identity before fetching the full session for validation.
    try {
      const created = z.object({ data: createdSessionResource }).parse(response).data;
      assert(
        created.attributes.livemode === (this.mode === 'paymongo_live'),
        'Payment environment mismatch.',
        502,
      );
      trustedCheckoutUrl(created.attributes.checkout_url);
      return created;
    } catch {
      throw new PayMongoError(true);
    }
  }
  async retrieveSession(id: string) {
    resourceId.parse(id);
    return this.session(await this.request('/v1/checkout_sessions/' + encodeURIComponent(id)));
  }
  async expireSession(id: string) {
    resourceId.parse(id);
    return this.session(
      await this.request('/v1/checkout_sessions/' + encodeURIComponent(id) + '/expire', 'POST'),
    );
  }
  async retrievePayment(id: string) {
    resourceId.parse(id);
    try {
      return z
        .object({ data: paymentResource })
        .parse(await this.request('/v1/payments/' + encodeURIComponent(id))).data;
    } catch (e) {
      if (e instanceof PayMongoError) throw e;
      throw new PayMongoError(true);
    }
  }
  async createRefund(
    paymentId: string,
    amount: number,
    orderId: string,
    refundKey: string,
    reason: string,
  ) {
    assert(
      Number.isSafeInteger(amount) && amount >= 100,
      'Online refunds require at least PHP 1.00.',
    );
    return z.object({ data: refundResource }).parse(
      await this.request('/v1/refunds', 'POST', {
        amount,
        payment_id: paymentId,
        reason: 'requested_by_customer',
        notes: reason.slice(0, 255),
        metadata: { dineflow_order_id: orderId, dineflow_refund_key: refundKey },
      }),
    ).data;
  }
  async retrieveRefund(id: string) {
    resourceId.parse(id);
    return z
      .object({ data: refundResource })
      .parse(await this.request('/v1/refunds/' + encodeURIComponent(id))).data;
  }
}
