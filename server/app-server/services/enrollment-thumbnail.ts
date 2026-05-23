import type { Response } from 'express';
import { S3Error } from 'minio';

import { env } from '../config/env.js';
import { AppError } from '../utils/app-error.js';
import { getSettingsSnapshot } from './settings-cache.js';
import { getObjectStream, listObjectKeys, statObject } from './minio.js';

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
const LIST_CAP = 200;

/**
 * First enrollment image for an employee (face-enrollment bucket).
 * Prefers `employees/{id}/original/` (upload gốc); falls back to `processed/` (crop mặt).
 * When multiple images exist in the chosen folder, returns the first path sorted ABC.
 */
export async function getEnrollmentThumbnailObject(
  employeeId: string,
): Promise<{ bucket: string; path: string } | null> {
  if (!employeeId?.trim()) return null;

  const bucket =
    getSettingsSnapshot().minioBucketEnrollment?.trim() || env.minio.bucketEnrollment;
  const prefix = `employees/${employeeId}/`;

  try {
    const keys = await listObjectKeys(bucket, prefix, LIST_CAP);
    const imageKeys = keys.filter((k) => IMAGE_EXT.test(k)).sort();
    const original = imageKeys.filter((k) => k.includes('/original/'));
    const first = original[0] ?? imageKeys.find((k) => k.includes('/processed/')) ?? imageKeys[0];
    if (!first) return null;
    return { bucket, path: first };
  } catch {
    return null;
  }
}

function guessContentType(objectPath: string, metaType?: string): string {
  if (metaType && metaType !== 'application/octet-stream') {
    return metaType;
  }
  const lower = objectPath.toLowerCase();
  for (const [ext, mime] of Object.entries(MIME_BY_EXT)) {
    if (lower.endsWith(ext)) return mime;
  }
  return 'application/octet-stream';
}

/** Stable API path for <img src> — avoids encoding issues with Vietnamese filenames in MinIO keys. */
export async function getEnrollmentThumbnailUrl(employeeId: string): Promise<string | null> {
  const obj = await getEnrollmentThumbnailObject(employeeId);
  if (!obj) return null;
  // variant=original busts browser cache after switching from processed crop
  return `/api/employees/${encodeURIComponent(employeeId)}/enrollment-photo?variant=original`;
}

export async function streamEnrollmentPhoto(employeeId: string, res: Response): Promise<void> {
  const obj = await getEnrollmentThumbnailObject(employeeId);
  if (!obj) {
    throw new AppError('No enrollment photo', 404, 'NOT_FOUND');
  }

  let meta;
  try {
    meta = await statObject(obj.bucket, obj.path);
  } catch (err: unknown) {
    if (err instanceof S3Error && (err.code === 'NotFound' || err.code === 'NoSuchKey')) {
      throw new AppError('No enrollment photo', 404, 'NOT_FOUND');
    }
    throw err;
  }

  const stream = await getObjectStream(obj.bucket, obj.path);
  res.setHeader('Content-Type', guessContentType(obj.path, meta.metaData?.['content-type']));
  res.setHeader('Cache-Control', 'private, no-cache, must-revalidate');
  if (meta.size > 0) {
    res.setHeader('Content-Length', String(meta.size));
  }
  stream.on('error', () => {
    if (!res.headersSent) {
      res.status(500).end();
    } else {
      res.destroy();
    }
  });
  stream.pipe(res);
}

export async function mapEnrollmentThumbnails<T extends { id: string }>(
  rows: T[],
): Promise<Array<T & { enrollmentThumbnailUrl: string | null }>> {
  const urls = await Promise.all(rows.map((r) => getEnrollmentThumbnailUrl(r.id)));
  return rows.map((row, i) => ({
    ...row,
    enrollmentThumbnailUrl: urls[i] ?? null,
  }));
}
