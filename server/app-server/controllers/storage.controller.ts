import type { Request, Response } from 'express';
import { S3Error } from 'minio';

import { AppError, asyncHandler } from '../utils/app-error.js';
import {
  assertAllowedBucket,
  getObjectStream,
  normalizeObjectPath,
  statObject,
} from '../services/minio.js';

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.json': 'application/json',
  '.pt': 'application/octet-stream',
  '.onnx': 'application/octet-stream',
};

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

function objectPathFromParams(pathParam: string | string[] | undefined): string {
  if (pathParam == null) {
    throw new AppError('Object path required', 400, 'VALIDATION_ERROR');
  }
  if (Array.isArray(pathParam)) {
    return normalizeObjectPath(pathParam.join('/'));
  }
  return normalizeObjectPath(pathParam);
}

/**
 * @openapi
 * /storage/{bucket}/{path}:
 *   get:
 *     tags: [Storage]
 *     summary: Stream object from MinIO (authenticated proxy)
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: bucket
 *         required: true
 *         schema: { type: string }
 *       - in: path
 *         name: path
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: access_token
 *         schema: { type: string }
 *         description: JWT for img/src (optional if Authorization header present)
 *     responses:
 *       200:
 *         description: Object bytes
 *       404:
 *         description: Not found
 */
export const getObject = asyncHandler(async (req: Request, res: Response) => {
  const bucket = assertAllowedBucket(req.params.bucket as string);
  const objectPath = objectPathFromParams(req.params.path as string | string[] | undefined);

  let meta;
  try {
    meta = await statObject(bucket, objectPath);
  } catch (err: unknown) {
    if (err instanceof S3Error && (err.code === 'NotFound' || err.code === 'NoSuchKey')) {
      throw new AppError('Object not found', 404, 'NOT_FOUND');
    }
    throw err;
  }

  const stream = await getObjectStream(bucket, objectPath);
  const contentType = guessContentType(objectPath, meta.metaData?.['content-type']);
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'private, max-age=3600');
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
});
