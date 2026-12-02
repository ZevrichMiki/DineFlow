import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { databaseConnectionString } from '../src/database-config.js';
import { synchronizeCatalog } from './catalog.js';
const connection =
  process.env.DIRECT_URL || process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!connection) throw new Error('A database connection is required for the catalog release.');
const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: databaseConnectionString(connection),
    max: 1,
    connectionTimeoutMillis: 10000,
  }),
});
try {
  const { applied, created, updated } = await synchronizeCatalog(db);
  console.log(
    applied
      ? `Catalog release applied: ${created} added, ${updated} updated.`
      : 'Catalog release already applied; staff edits preserved.',
  );
} catch {
  console.error('Catalog release failed. Check database connectivity and catalog SKU conflicts.');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
