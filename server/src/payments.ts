import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from './config.js';
import { assert } from './errors.js';
export interface PaymentProvider {
  mode: string;
  createIntent(
    orderId: string,
    total: number,
    method: string,
  ): Promise<{ providerId: string; status: 'PENDING' }>;
  verifySignature(raw: Buffer, signature: string): boolean;
}
export class SandboxProvider implements PaymentProvider {
  mode = 'sandbox';
  async createIntent(orderId: string, _total: number, method: string) {
    assert(config.PAYMENT_MODE === 'sandbox', 'Electronic payments are unavailable.', 503);
    return { providerId: `sandbox_${method}_${orderId}`, status: 'PENDING' as const };
  }
  verifySignature(raw: Buffer, signature: string) {
    const expected = createHmac('sha256', config.PAYMENT_WEBHOOK_SECRET).update(raw).digest('hex');
    if (!/^[a-f0-9]{64}$/.test(signature)) return false;
    return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'));
  }
}
export const provider = new SandboxProvider();
