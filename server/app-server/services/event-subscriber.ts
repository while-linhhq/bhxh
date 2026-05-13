/**
 * Subscribes to Redis Pub/Sub channels published by the AI service.
 * Translates AI events into WebSocket pushes to connected clients.
 */
import type { Server as SocketServer } from 'socket.io';

import { redisSub } from './redis.js';

export async function startEventSubscriber(io: SocketServer): Promise<void> {
  await redisSub.connect().catch(() => {});

  redisSub.subscribe('checkin_event', 'stranger_alert');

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
      }

      if (channel === 'stranger_alert') {
        io.to('security_room').emit('stranger_detected', {
          strangerId: data.stranger_id,
          cameraId: data.camera_id,
          globalTrackId: data.global_track_id,
          timestamp: data.timestamp,
        });
      }
    } catch {
      // Malformed message — ignore
    }
  });
}
