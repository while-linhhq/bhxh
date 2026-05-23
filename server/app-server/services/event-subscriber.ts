/**
 * Subscribes to Redis Pub/Sub channels published by the AI service.
 * Translates AI events into WebSocket pushes to connected clients.
 */
import type { Server as SocketServer } from 'socket.io';

import { broadcastCameraStats, type CameraStatsSsePayload } from './camera-stats-sse.js';
import { debugPreviewRoom } from './socket.js';
import { redisSub } from './redis.js';
import { logger } from '../utils/logger.js';
import { db } from './db.js';

const CHANNELS = [
  'checkin_event',
  'stranger_alert',
  'stranger_snapshot',
  'presence_event',
  'camera_stats',
  'debug_frame',
] as const;

export async function startEventSubscriber(io: SocketServer): Promise<void> {
  if (redisSub.status !== 'ready') {
    await redisSub.connect();
  }

  await redisSub.subscribe(...CHANNELS);

  redisSub.on('message', (channel: string, message: string) => {
    try {
      const data = JSON.parse(message) as Record<string, unknown>;

      if (channel === 'checkin_event') {
        io.to('attendance_room').emit('checkin', {
          employeeId: data.identity_id,
          confidence: data.confidence,
          cameraId: data.camera_id,
          timestamp: data.timestamp,
          globalTrackId: data.global_track_id,
        });
        return;
      }

      if (channel === 'stranger_alert') {
        const strangerId = data.stranger_id as string;
        const cameraId = data.camera_id as string;
        const ts = new Date((data.timestamp as number) * 1000);

        db.stranger.upsert({
          where: { id: strangerId },
          create: { id: strangerId, firstCamera: cameraId, firstSeenAt: ts, isResolved: false },
          update: {},
        }).catch((err: unknown) => logger.error({ err }, 'Failed to persist stranger'));

        io.to('security_room').emit('stranger_detected', {
          strangerId,
          cameraId,
          globalTrackId: data.global_track_id,
          timestamp: data.timestamp,
        });
        return;
      }

      if (channel === 'presence_event') {
        io.to('presence_room').emit('presence_changed', {
          action: data.action,
          visitId: data.visit_id,
          globalTrackId: data.global_track_id,
          cameraId: data.camera_id,
          identityType: data.identity_type,
          identityId: data.identity_id,
          timestamp: data.timestamp,
        });
        return;
      }

      if (channel === 'stranger_snapshot') {
        const strangerId = data.stranger_id as string;
        const referenceId = data.reference_id as string | undefined;
        const snapshotPath = data.snapshot_path as string | undefined;
        const bodySnapshotPath = data.body_snapshot_path as string | undefined;
        const faceSnapshotPath = data.face_snapshot_path as string | undefined;
        if (!strangerId) {
          return;
        }

        const prunedIds = Array.isArray(data.pruned_reference_ids)
          ? (data.pruned_reference_ids as string[]).filter((id) => typeof id === 'string')
          : [];

        void (async () => {
          try {
            if (prunedIds.length > 0) {
              await db.strangerReference.deleteMany({
                where: { id: { in: prunedIds }, strangerId },
              });
            }

            if (referenceId && bodySnapshotPath) {
              const faceScore = typeof data.face_score === 'number' ? data.face_score : null;
              const bodyScore = typeof data.body_score === 'number' ? data.body_score : null;
              const avgScore = typeof data.avg_score === 'number' ? data.avg_score : null;
              const isBaseline = data.is_baseline === true;
              const workDateRaw = typeof data.work_date === 'string' ? data.work_date : null;
              const workDate = workDateRaw
                ? new Date(workDateRaw)
                : new Date();

              await db.strangerReference.create({
                data: {
                  id: referenceId,
                  strangerId,
                  workDate,
                  bodySnapshotPath,
                  faceSnapshotPath: faceSnapshotPath ?? snapshotPath ?? null,
                  qdrantFacePointId:
                    typeof data.qdrant_face_point_id === 'number'
                      ? BigInt(data.qdrant_face_point_id)
                      : null,
                  qdrantBodyPointId:
                    typeof data.qdrant_body_point_id === 'number'
                      ? BigInt(data.qdrant_body_point_id)
                      : null,
                  faceScore,
                  bodyScore,
                  avgScore,
                  isBaseline,
                },
              });
            }

            const patch: { snapshotPath?: string; bodySnapshotPath?: string } = {};
            if (snapshotPath) {
              patch.snapshotPath = snapshotPath;
            }
            if (bodySnapshotPath) {
              patch.bodySnapshotPath = bodySnapshotPath;
            }
            if (Object.keys(patch).length > 0) {
              await db.stranger.update({
                where: { id: strangerId },
                data: patch,
              });
            }
          } catch (err: unknown) {
            logger.error({ err, strangerId, referenceId }, 'Failed to persist stranger reference');
          }
        })();
        return;
      }

      if (channel === 'camera_stats') {
        if (!Array.isArray(data.cameras)) {
          logger.warn({ channel }, 'camera_stats payload missing cameras array');
          return;
        }
        const payload = {
          cameras: data.cameras as CameraStatsSsePayload['cameras'],
          timestamp: typeof data.timestamp === 'number' ? data.timestamp : Date.now() / 1000,
        };
        broadcastCameraStats(payload);
        return;
      }

      if (channel === 'debug_frame') {
        const cameraId = typeof data.cameraId === 'string' ? data.cameraId : '';
        if (!cameraId) {
          logger.warn({ channel }, 'debug_frame missing cameraId');
          return;
        }
        io.to(debugPreviewRoom(cameraId)).emit('debug_frame', data);
      }
    } catch (err) {
      logger.warn({ err, channel }, 'Redis message parse/handle failed');
    }
  });

  logger.info({ channels: CHANNELS }, 'Redis event subscriber ready');
}
