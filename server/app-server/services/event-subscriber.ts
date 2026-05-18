/**
 * Subscribes to Redis Pub/Sub channels published by the AI service.
 * Translates AI events into WebSocket pushes to connected clients.
 */
import type { Server as SocketServer } from 'socket.io';

import { broadcastCameraStats, type CameraStatsSsePayload } from './camera-stats-sse.js';
import { debugPreviewRoom } from './socket.js';
import { redisSub } from './redis.js';
import { logger } from '../utils/logger.js';

const CHANNELS = ['checkin_event', 'stranger_alert', 'camera_stats', 'debug_frame'] as const;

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
        io.to('security_room').emit('stranger_detected', {
          strangerId: data.stranger_id,
          cameraId: data.camera_id,
          globalTrackId: data.global_track_id,
          timestamp: data.timestamp,
        });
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
