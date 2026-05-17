/**
 * Idempotent: body_track_fps → pipeline_fps, remove legacy face_recog_fps / body_track_fps.
 * Chạy: pnpm db:migrate-settings (hoặc tự gọi từ db:seed).
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

import { AI_SETTINGS_DEFAULTS } from '../config/ai-settings-defaults.js';
import { env } from '../config/env.js';

const LEGACY_KEYS = ['body_track_fps', 'face_recog_fps'] as const;

export async function migratePipelineFpsSettings(prisma: PrismaClient): Promise<void> {
  const rows = await prisma.appSetting.findMany({
    where: { key: { in: ['pipeline_fps', ...LEGACY_KEYS] } },
  });
  const map = new Map(rows.map((r) => [r.key, r.value]));

  if (!map.has('pipeline_fps')) {
    const value = map.get('body_track_fps')?.trim() || String(AI_SETTINGS_DEFAULTS.pipelineFps);
    await prisma.appSetting.upsert({
      where: { key: 'pipeline_fps' },
      create: { key: 'pipeline_fps', value },
      update: { value },
    });
    console.log(`migrate-settings: created pipeline_fps=${value}`);
  }

  const deleted = await prisma.appSetting.deleteMany({
    where: { key: { in: [...LEGACY_KEYS] } },
  });
  if (deleted.count > 0) {
    console.log(`migrate-settings: removed ${deleted.count} legacy key(s)`);
  }
}

async function main() {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: env.databaseUrl }),
  });
  try {
    await migratePipelineFpsSettings(prisma);
    console.log('migrate-settings: OK');
  } finally {
    await prisma.$disconnect();
  }
}

import { fileURLToPath } from 'node:url';

const isDirectRun =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
