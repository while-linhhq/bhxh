/**
 * Dev seed: tạo user admin nếu chưa có (để login FE).
 * Chạy từ thư mục app-server: pnpm db:seed
 * Mật khẩu mặc định: Admin123! — override: SEED_ADMIN_PASSWORD=...
 */
import bcrypt from 'bcrypt';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

import { env } from '../config/env.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.databaseUrl }),
});

async function main() {
  const existing = await prisma.user.findUnique({ where: { username: 'admin' } });
  if (existing) {
    console.log('Seed skip: user admin already exists.');
    return;
  }

  const plain = process.env.SEED_ADMIN_PASSWORD ?? 'Admin123!';
  const passwordHash = await bcrypt.hash(plain, 12);

  await prisma.user.create({
    data: {
      username: 'admin',
      passwordHash,
      role: 'admin',
    },
  });

  console.log('Seed OK: created admin /', plain);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
