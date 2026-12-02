import 'dotenv/config';
import { z } from 'zod';
import { isHostedVercel, resolveAppOrigin, resolveTrustedOrigins } from './platform.js';
import { isSupabaseDatabaseHost } from './database-config.js';
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  DATABASE_PROVIDER: z.enum(['postgresql', 'supabase']).default('postgresql'),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
  JWT_SECRET: z.string().min(48),
  PAYMENT_WEBHOOK_SECRET: z.string().min(48),
  APP_ORIGIN: z.string().url(),
  BUSINESS_TIMEZONE: z.string().default('Asia/Manila'),
  PAYMENT_MODE: z.enum(['sandbox', 'disabled']).default('sandbox'),
});
export const isVercel = isHostedVercel(process.env);
export const config = schema.parse({ ...process.env, APP_ORIGIN: resolveAppOrigin(process.env) });
export const trustedOrigins = resolveTrustedOrigins(process.env, config.APP_ORIGIN);
if (
  config.DATABASE_PROVIDER === 'supabase' &&
  !isSupabaseDatabaseHost(new URL(config.DATABASE_URL).hostname)
) {
  throw new Error('DATABASE_PROVIDER=supabase requires a Supabase PostgreSQL connection URL.');
}
if (
  isVercel &&
  ['localhost', '127.0.0.1', '::1', '[::1]'].includes(new URL(config.DATABASE_URL).hostname)
) {
  throw new Error(
    'Vercel requires a hosted PostgreSQL DATABASE_URL; a local database cannot be reached.',
  );
}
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
