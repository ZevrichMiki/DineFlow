import { config } from './config.js';
import { assert } from './errors.js';
import { PayMongoClient, type PayMongoMode } from './paymongo.js';
export const isHostedPayment = (gateway: string) =>
  gateway === 'paymongo_test' || gateway === 'paymongo_live';
export function gatewayClient(gateway: string) {
  assert(
    isHostedPayment(gateway) && config.PAYMENT_MODE === gateway,
    'The payment environment for this order is not currently connected.',
    503,
  );
  return new PayMongoClient(config.PAYMONGO_SECRET_KEY, gateway as PayMongoMode);
}
