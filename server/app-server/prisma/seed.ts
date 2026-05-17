/**
 * Dev seed: app_settings từ .env (chỉ khi bảng trống) + user admin nếu chưa có.
 * Chạy từ thư mục app-server: pnpm db:seed
 * Mật khẩu mặc định: Admin123! — override: SEED_ADMIN_PASSWORD=...
 */
import bcrypt from 'bcrypt';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

import { env } from '../config/env.js';
import { SETTING_KEYS } from '../config/settings-keys.js';
import { migratePipelineFpsSettings } from './migrate-pipeline-fps-settings.js';
import { buildAppSettingsFromEnv } from './settings-seed.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.databaseUrl }),
});

async function seedAppSettingsIfEmpty() {
  const n = await prisma.appSetting.count();
  if (n > 0) {
    console.log(`Seed skip: app_settings already has ${n} row(s).`);
    return;
  }
  const payload = buildAppSettingsFromEnv();
  for (const key of SETTING_KEYS) {
    const value = payload[key];
    await prisma.appSetting.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    });
  }
  console.log(`Seed OK: wrote ${SETTING_KEYS.length} app_settings from .env / defaults.`);
}

async function main() {
  await migratePipelineFpsSettings(prisma);
  await seedAppSettingsIfEmpty();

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
