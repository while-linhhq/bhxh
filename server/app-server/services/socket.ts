import type { Server as HttpServer } from 'http';

import { Server as SocketServer } from 'socket.io';

import { getSettingsSnapshot } from './settings-cache.js';

let io: SocketServer;

export function initSocket(server: HttpServer): SocketServer {
  io = new SocketServer(server, {
    cors: {
      origin: (requestOrigin, callback) => {
        if (!requestOrigin) {
          callback(null, true);
          return;
        }
        callback(null, getSettingsSnapshot().corsOrigins.includes(requestOrigin));
      },
      methods: ['GET', 'POST'],
    },
  });

  io.on('connection', (socket) => {
    socket.on('join', (room: string) => {
      if (['attendance_room', 'security_room', 'camera_room'].includes(room)) {
        void socket.join(room);
      }
    });
  });

  return io;
}

export function getIo(): SocketServer {
  if (!io) throw new Error('Socket.io not initialized');
  return io;
}
