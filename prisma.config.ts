import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';
import path from 'node:path';
const migrationUrl = new URL(
  process.env.DIRECT_URL || process.env.DATABASE_URL_UNPOOLED || env('DATABASE_URL'),
);
if (
  migrationUrl.hostname.endsWith('.pooler.supabase.com') ||
  /^db\.[a-z0-9-]+\.supabase\.co$/.test(migrationUrl.hostname)
) {
  // Prisma Migrate's native connector names its CA option sslcert; pg uses sslrootcert.
  migrationUrl.searchParams.delete('sslrootcert');
  migrationUrl.searchParams.set('sslmode', 'require');
  migrationUrl.searchParams.set('sslcert', path.resolve('server/certs/supabase-ca.crt'));
  migrationUrl.searchParams.set('sslaccept', 'strict');
}
export default defineConfig({
  schema: 'server/prisma/schema.prisma',
  migrations: { path: 'server/prisma/migrations', seed: 'tsx server/prisma/seed.ts' },
  datasource: {
    url: migrationUrl.toString(),
  },
});
