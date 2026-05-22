import type { Request, Response } from 'express';

import { asyncHandler, AppError } from '../utils/app-error.js';
import { db } from '../services/db.js';
import { env } from '../config/env.js';
import { cameraNameByIds } from '../services/camera-labels.js';
import { deleteStrangerReferencePoints } from '../services/ai-client.js';
import { buildStorageProxyPath } from '../utils/storage-proxy-url.js';

function mapReferenceRow(
  r: Awaited<ReturnType<typeof db.strangerReference.findMany>>[number],
) {
  return {
    id: r.id,
    strangerId: r.strangerId,
    bodySnapshotPath: r.bodySnapshotPath,
    faceSnapshotPath: r.faceSnapshotPath,
    bodySnapshotUrl: buildStorageProxyPath(env.minio.bucketSnapshots, r.bodySnapshotPath),
    faceSnapshotUrl: r.faceSnapshotPath
      ? buildStorageProxyPath(env.minio.bucketSnapshots, r.faceSnapshotPath)
      : null,
    qdrantFacePointId: r.qdrantFacePointId?.toString() ?? null,
    qdrantBodyPointId: r.qdrantBodyPointId?.toString() ?? null,
    faceScore: r.faceScore,
    bodyScore: r.bodyScore,
    avgScore: r.avgScore,
    isBaseline: r.isBaseline,
    createdAt: r.createdAt,
  };
}

/**
 * @openapi
 * /strangers:
 *   get:
 *     tags: [Strangers]
 *     summary: List unique stranger persons with face snapshots
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: resolved
 *         schema: { type: boolean }
 *         description: Filter by resolved status; omit for all
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 50 }
 *       - in: query
 *         name: offset
 *         schema: { type: integer, default: 0 }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
export const list = asyncHandler(async (req: Request, res: Response) => {
  const limit = Math.min(Number(req.query.limit ?? 50), 200);
  const offset = Number(req.query.offset ?? 0);

  const resolved =
    req.query.resolved === 'true' ? true
    : req.query.resolved === 'false' ? false
    : undefined;

  const where = resolved !== undefined ? { isResolved: resolved } : {};

  const [total, rows] = await Promise.all([
    db.stranger.count({ where }),
    db.stranger.findMany({
      where,
      orderBy: { firstSeenAt: 'desc' },
      take: limit,
      skip: offset,
    }),
  ]);

  const cameraNames = await cameraNameByIds(rows.map((s) => s.firstCamera));

  const data = rows.map((s) => {
    const snapshotUrl = s.snapshotPath
      ? buildStorageProxyPath(env.minio.bucketSnapshots, s.snapshotPath)
      : null;
    const bodySnapshotUrl = s.bodySnapshotPath
      ? buildStorageProxyPath(env.minio.bucketSnapshots, s.bodySnapshotPath)
      : null;
    const firstCameraName = s.firstCamera ? cameraNames.get(s.firstCamera) ?? null : null;
    return { ...s, snapshotUrl, bodySnapshotUrl, firstCameraName };
  });

  res.json({ success: true, data, pagination: { total, limit, offset } });
});

/**
 * @openapi
 * /strangers/{id}/resolve:
 *   patch:
 *     tags: [Strangers]
 *     summary: Mark a stranger as resolved (known / cleared)
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               note: { type: string }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
export const resolve = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const note: string | undefined = typeof req.body.note === 'string' ? req.body.note : undefined;

  const updated = await db.stranger.update({
    where: { id },
    data: { isResolved: true, ...(note !== undefined ? { note } : {}) },
  });

  res.json({ success: true, data: updated });
});

/**
 * @openapi
 * /strangers/{id}/references:
 *   get:
 *     tags: [Strangers]
 *     summary: Gallery body/face reference images for compare modal
 *     security: [{ bearerAuth: [] }]
 */
export const listReferences = asyncHandler(async (req: Request, res: Response) => {
  const strangerId = req.params.id as string;

  const stranger = await db.stranger.findUnique({ where: { id: strangerId }, select: { id: true } });
  if (!stranger) {
    throw new AppError('Stranger not found', 404, 'STRANGER_NOT_FOUND');
  }

  const rows = await db.strangerReference.findMany({
    where: { strangerId },
    orderBy: [{ isBaseline: 'desc' }, { createdAt: 'asc' }],
  });

  res.json({ success: true, data: rows.map(mapReferenceRow) });
});

/**
 * @openapi
 * /strangers/{id}/references/{refId}:
 *   delete:
 *     tags: [Strangers]
 *     summary: Delete a compare reference (Qdrant points + DB row)
 *     security: [{ bearerAuth: [] }]
 */
export const deleteReference = asyncHandler(async (req: Request, res: Response) => {
  const strangerId = req.params.id as string;
  const refId = req.params.refId as string;

  const ref = await db.strangerReference.findFirst({
    where: { id: refId, strangerId },
  });
  if (!ref) {
    throw new AppError('Reference not found', 404, 'REFERENCE_NOT_FOUND');
  }
  if (ref.isBaseline) {
    throw new AppError('Cannot delete baseline reference', 400, 'BASELINE_PROTECTED');
  }

  await deleteStrangerReferencePoints(refId);
  await db.strangerReference.delete({ where: { id: refId } });

  res.json({ success: true, data: { id: refId } });
});
