import { env } from '../../config/env.js';
import { getObjectStream } from '../minio.js';

const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;

export type ImageExtension = 'jpeg' | 'png' | 'gif';

export function imageExtensionFromPath(objectPath: string): ImageExtension {
  const lower = objectPath.toLowerCase();
  if (lower.endsWith('.png')) return 'png';
  if (lower.endsWith('.gif')) return 'gif';
  return 'jpeg';
}

export async function bufferFromObject(
  bucket: string,
  objectPath: string | null | undefined,
): Promise<Buffer | null> {
  if (!objectPath?.trim() || !IMAGE_EXT.test(objectPath)) {
    return null;
  }
  try {
    const stream = await getObjectStream(bucket, objectPath);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  } catch {
    return null;
  }
}

export async function bufferFromSnapshotPath(
  objectPath: string | null | undefined,
): Promise<Buffer | null> {
  return bufferFromObject(env.minio.bucketSnapshots, objectPath);
}

export type ImageCacheKey = string;

export function imageCacheKey(bucket: string, path: string): ImageCacheKey {
  return `${bucket}::${path}`;
}

export async function loadImageCache(
  rows: Array<{ _imageBucket?: string; _imagePath?: string }>,
): Promise<Map<ImageCacheKey, Buffer | null>> {
  const cache = new Map<ImageCacheKey, Buffer | null>();
  const unique = new Map<ImageCacheKey, { bucket: string; path: string }>();

  for (const row of rows) {
    if (!row._imagePath) continue;
    const bucket = row._imageBucket ?? env.minio.bucketSnapshots;
    const key = imageCacheKey(bucket, row._imagePath);
    if (!unique.has(key)) {
      unique.set(key, { bucket, path: row._imagePath });
    }
  }

  await Promise.all(
    [...unique.entries()].map(async ([key, { bucket, path }]) => {
      const buffer = await bufferFromObject(bucket, path);
      cache.set(key, buffer);
    }),
  );

  return cache;
}

export function getCachedBuffer(
  cache: Map<ImageCacheKey, Buffer | null>,
  bucket: string,
  path: string,
): Buffer | null {
  return cache.get(imageCacheKey(bucket, path)) ?? null;
}
