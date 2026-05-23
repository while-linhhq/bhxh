import type { Server as HttpServer } from 'http';

import { jwtVerify } from 'jose';
import { Server as SocketServer } from 'socket.io';

import { env } from '../config/env.js';
import { getSettingsSnapshot } from './settings-cache.js';

const JWT_SECRET = new TextEncoder().encode(env.jwt.secret);

const DASHBOARD_ROOMS = ['attendance_room', 'security_room', 'presence_room', 'camera_room'] as const;
const DEBUG_PREVIEW_PREFIX = 'debug_preview:';
const PREVIEW_ROLES = new Set(['admin', 'manager']);

let io: SocketServer;

interface SocketAuthUser {
  id: string;
  username: string;
  role: string;
}

function isAllowedRoom(room: string, role: string | undefined): boolean {
  if ((DASHBOARD_ROOMS as readonly string[]).includes(room)) {
    return true;
  }
  if (room.startsWith(DEBUG_PREVIEW_PREFIX) && role && PREVIEW_ROLES.has(role)) {
    return room.length > DEBUG_PREVIEW_PREFIX.length;
  }
  return false;
}

export function initSocket(server: HttpServer): SocketServer {
  io = new SocketServer(server, {
    cors: {
      origin: (requestOrigin, callback) => {
        if (!requestOrigin) {
          callback(null, true);
          return;
        }
        if (getSettingsSnapshot().corsOrigins.includes(requestOrigin)) {
          callback(null, requestOrigin);
          return;
        }
        callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST'],
    },
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      next(new Error('Unauthorized'));
      return;
    }
    try {
      const { payload } = await jwtVerify(token, JWT_SECRET);
      (socket.data as { user?: SocketAuthUser }).user = {
        id: payload.sub as string,
        username: payload.username as string,
        role: payload.role as string,
      };
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const role = (socket.data as { user?: SocketAuthUser }).user?.role;

    socket.on('join', (room: string) => {
      if (typeof room !== 'string' || !isAllowedRoom(room, role)) {
        return;
      }
      void socket.join(room);
    });

    socket.on('leave', (room: string) => {
      if (typeof room !== 'string' || !isAllowedRoom(room, role)) {
        return;
      }
      void socket.leave(room);
    });
  });

  return io;
}

export function getIo(): SocketServer {
  if (!io) throw new Error('Socket.io not initialized');
  return io;
}

export function debugPreviewRoom(cameraId: string): string {
  return `${DEBUG_PREVIEW_PREFIX}${cameraId}`;
}
