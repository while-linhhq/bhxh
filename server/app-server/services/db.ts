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
  return !('strangerReference' in client) || client.strangerReference === undefined;
}

let prisma = globalForPrisma.prisma;
if (prisma && isStalePrismaClient(prisma)) {
  void prisma.$disconnect();
  prisma = undefined;
  delete globalForPrisma.prisma;
}

export const db = prisma ?? createPrismaClient();

if (env.nodeEnv !== 'production') globalForPrisma.prisma = db;
