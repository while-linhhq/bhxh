import { io, type Socket } from 'socket.io-client';

const WS_URL = import.meta.env.VITE_WS_URL ?? 'http://localhost:4000';

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(WS_URL, {
      auth: () => ({ token: localStorage.getItem('access_token') }),
      autoConnect: false,
    });
  }
  return socket;
}

const DASHBOARD_ROOMS = ['attendance_room', 'security_room'] as const;

export function connectSocket(): void {
  const s = getSocket();
  if (s.connected) {
    joinDashboardRooms();
    return;
  }
  s.once('connect', joinDashboardRooms);
  s.connect();
}

export function disconnectSocket(): void {
  socket?.disconnect();
}

export function joinRoom(room: string): void {
  getSocket().emit('join', room);
}

/** Join all dashboard rooms — call on socket `connect` / `reconnect`, not before. */
export function joinDashboardRooms(): void {
  for (const room of DASHBOARD_ROOMS) {
    joinRoom(room);
  }
}
