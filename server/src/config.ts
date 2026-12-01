import 'dotenv/config';
import { z } from 'zod';
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(48),
  PAYMENT_WEBHOOK_SECRET: z.string().min(48),
  APP_ORIGIN: z.string().url(),
  BUSINESS_TIMEZONE: z.string().default('Asia/Manila'),
  PAYMENT_MODE: z.enum(['sandbox', 'disabled']).default('sandbox'),
});
export const config = schema.parse(process.env);
if (
  config.NODE_ENV === 'production' &&
  (!config.APP_ORIGIN.startsWith('https://') ||
    config.JWT_SECRET.startsWith('replace-') ||
    config.PAYMENT_WEBHOOK_SECRET.startsWith('replace-') ||
    config.JWT_SECRET === config.PAYMENT_WEBHOOK_SECRET ||
    new URL(config.DATABASE_URL).password === 'local-development-only')
)
  throw new Error('Production requires HTTPS and generated secrets.');
export function businessDay(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: config.BUSINESS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}
