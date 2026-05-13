import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

import { env } from '../config/env.js';

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg({ connectionString: env.databaseUrl }),
    log: env.nodeEnv === 'development' ? ['error'] : ['error'],
  });

if (env.nodeEnv !== 'production') globalForPrisma.prisma = db;
