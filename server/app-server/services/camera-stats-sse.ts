import type { Response } from 'express';

import { logger } from '../utils/logger.js';

export interface CameraStatsSsePayload {
  cameras: Array<{
    camera_id: string;
    capture_fps: number;
    inference_fps: number;
    alive: boolean;
  }>;
  timestamp: number;
}

type SseClient = {
  res: Response;
  heartbeat: ReturnType<typeof setInterval>;
};

const clients = new Set<SseClient>();

function writeEvent(res: Response, payload: CameraStatsSsePayload): void {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

export function broadcastCameraStats(payload: CameraStatsSsePayload): void {
  for (const client of clients) {
    try {
      writeEvent(client.res, payload);
    } catch (err) {
      logger.warn({ err }, 'SSE write failed — removing client');
      removeClient(client);
    }
  }
}

function removeClient(client: SseClient): void {
  clearInterval(client.heartbeat);
  clients.delete(client);
  if (!client.res.writableEnded) {
    client.res.end();
  }
}

/** Register an authenticated SSE client; optional initial payload sent immediately. */
export function addCameraStatsSseClient(
  res: Response,
  initial?: CameraStatsSsePayload | null,
): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      /* closed */
    }
  }, 20_000);

  const client: SseClient = { res, heartbeat };
  clients.add(client);

  res.on('close', () => removeClient(client));

  if (initial && Array.isArray(initial.cameras)) {
    writeEvent(res, initial);
  }

  logger.info({ clients: clients.size }, 'Camera stats SSE client connected');
}

export function getSseClientCount(): number {
  return clients.size;
}
