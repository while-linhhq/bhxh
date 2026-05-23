import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

import { env } from '../config/env.js';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: env.databaseUrl }),
    log: env.nodeEnv === 'development' ? ['error'] : ['error'],
  });
}

function isStalePrismaClient(client: PrismaClient): boolean {
  if (!('strangerReference' in client) || client.strangerReference === undefined) {
    return true;
  }
  // After schema changes (e.g. stranger_references.work_date), regenerate + restart.
  const model = (client as unknown as { _runtimeDataModel?: { models?: Record<string, { fields?: { name: string }[] }> } })
    ._runtimeDataModel?.models?.StrangerReference;
  return Boolean(model?.fields && !model.fields.some((f) => f.name === 'workDate'));
}

let prisma = globalForPrisma.prisma;
if (prisma && isStalePrismaClient(prisma)) {
  void prisma.$disconnect();
  prisma = undefined;
  delete globalForPrisma.prisma;
}

export const db = prisma ?? createPrismaClient();

if (env.nodeEnv !== 'production') globalForPrisma.prisma = db;
