import { PrismaClient, Prisma } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from './config.js';
export const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: config.DATABASE_URL }),
});
export type Tx = Prisma.TransactionClient;
export async function transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7142026)`;
      return fn(tx);
    },
    { maxWait: 15000, timeout: 20000 },
  );
}
export async function audit(
  tx: Tx,
  actorId: string | undefined,
  action: string,
  entity: string,
  entityId: string | undefined,
  details: unknown = {},
) {
  const snapshot = JSON.parse(JSON.stringify(details)) as Prisma.InputJsonValue;
  await tx.auditLog.create({ data: { actorId, action, entity, entityId, details: snapshot } });
}
