import { db } from './db.js';

/** Resolve camera UUID → display name for list enrichment. */
export async function cameraNameByIds(ids: Iterable<string | null | undefined>): Promise<Map<string, string>> {
  const unique = [...new Set([...ids].filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) {
    return new Map();
  }
  const cameras = await db.camera.findMany({
    where: { id: { in: unique } },
    select: { id: true, name: true },
  });
  return new Map(cameras.map((c) => [c.id, c.name]));
}
