import type { Request, Response } from 'express';

import { asyncHandler, AppError } from '../utils/app-error.js';
import { db } from '../services/db.js';
import { env } from '../config/env.js';
import { cameraNameByIds } from '../services/camera-labels.js';
import { deleteStrangerReferencePoints } from '../services/ai-client.js';
import { confirmStrangerAsEmployee } from '../services/strangers/confirm-stranger.js';
import { param } from '../utils/params.js';
import { buildStorageProxyPath } from '../utils/storage-proxy-url.js';
import { confirmStrangerSchema } from '../validators/stranger.validator.js';

function parseWorkDateParam(date: string): { gte: Date; lt: Date } {
  const start = new Date(date);
  if (Number.isNaN(start.getTime())) {
    throw new AppError('Invalid date', 422, 'VALIDATION_ERROR');
  }
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { gte: start, lt: end };
}

function mapReferenceRow(
  r: Awaited<ReturnType<typeof db.strangerReference.findMany>>[number],
) {
  return {
    id: r.id,
    strangerId: r.strangerId,
    workDate: r.workDate.toISOString().slice(0, 10),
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

  const cameraId = (req.query.cameraId as string | undefined)?.trim();
  const date = req.query.date as string | undefined;

  const where: {
    isResolved?: boolean;
    firstCamera?: string;
    firstSeenAt?: { gte: Date; lt: Date };
  } = resolved !== undefined ? { isResolved: resolved } : {};

  if (cameraId) {
    where.firstCamera = cameraId;
  }
  if (date) {
    const start = new Date(date);
    const end = new Date(date);
    end.setDate(end.getDate() + 1);
    where.firstSeenAt = { gte: start, lt: end };
  }

  const [total, rows] = await Promise.all([
    db.stranger.count({ where }),
    db.stranger.findMany({
      where,
      include: {
        references: {
          select: { createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      take: limit,
      skip: offset,
    }),
  ]);

  const sorted = [...rows].sort((a, b) => {
    const aRef = a.references[0]?.createdAt?.getTime() ?? 0;
    const bRef = b.references[0]?.createdAt?.getTime() ?? 0;
    if (bRef !== aRef) return bRef - aRef;
    return b.firstSeenAt.getTime() - a.firstSeenAt.getTime();
  });

  const cameraNames = await cameraNameByIds(sorted.map((s) => s.firstCamera));

  const data = sorted.map((s) => {
    const snapshotUrl = s.snapshotPath
      ? buildStorageProxyPath(env.minio.bucketSnapshots, s.snapshotPath)
      : null;
    const bodySnapshotUrl = s.bodySnapshotPath
      ? buildStorageProxyPath(env.minio.bucketSnapshots, s.bodySnapshotPath)
      : null;
    const firstCameraName = s.firstCamera ? cameraNames.get(s.firstCamera) ?? null : null;
    const lastReferenceAt = s.references[0]?.createdAt?.toISOString() ?? null;
    const { references: _refs, ...rest } = s;
    return { ...rest, snapshotUrl, bodySnapshotUrl, firstCameraName, lastReferenceAt };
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
/**
 * @openapi
 * /strangers/{id}/confirm:
 *   post:
 *     tags: [Strangers]
 *     summary: Link stranger to an employee — augment face template and migrate visits
 *     security: [{ bearerAuth: [] }]
 */
export const confirm = asyncHandler(async (req: Request, res: Response) => {
  const strangerId = param(req.params.id);
  const parsed = confirmStrangerSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError('Validation failed', 422, 'VALIDATION_ERROR');
  }

  const result = await confirmStrangerAsEmployee(strangerId, parsed.data.employeeId);
  res.json({ success: true, data: result });
});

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
  const date = (req.query.date as string | undefined)?.trim();

  const stranger = await db.stranger.findUnique({ where: { id: strangerId }, select: { id: true } });
  if (!stranger) {
    throw new AppError('Stranger not found', 404, 'STRANGER_NOT_FOUND');
  }

  const where: { strangerId: string; workDate?: { gte: Date; lt: Date } } = { strangerId };
  if (date) {
    where.workDate = parseWorkDateParam(date);
  }

  const rows = await db.strangerReference.findMany({
    where,
    orderBy: [{ isBaseline: 'desc' }, { createdAt: 'desc' }],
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
export const remove = asyncHandler(async (req: Request, res: Response) => {
  const strangerId = param(req.params.id);

  const stranger = await db.stranger.findUnique({
    where: { id: strangerId },
    include: { references: true },
  });
  if (!stranger) {
    throw new AppError('Stranger not found', 404, 'STRANGER_NOT_FOUND');
  }

  for (const ref of stranger.references) {
    if (!ref.isBaseline) {
      try {
        await deleteStrangerReferencePoints(ref.id);
      } catch {
        /* best-effort Qdrant cleanup */
      }
    }
  }

  const baselineRefs = stranger.references.filter((r) => r.isBaseline);
  for (const ref of baselineRefs) {
    try {
      await deleteStrangerReferencePoints(ref.id);
    } catch {
      /* best-effort */
    }
  }

  await db.$transaction([
    db.strangerReference.deleteMany({ where: { strangerId } }),
    db.subjectVisit.deleteMany({
      where: { identityType: 'stranger', identityId: strangerId },
    }),
    db.stranger.delete({ where: { id: strangerId } }),
  ]);

  res.json({ success: true, data: { id: strangerId } });
});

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
