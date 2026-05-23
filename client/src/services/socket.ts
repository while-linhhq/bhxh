import { io, type Socket } from 'socket.io-client';

const WS_URL = import.meta.env.VITE_WS_URL ?? 'http://localhost:4000';

let socket: Socket | null = null;

function getAuthToken(): string | null {
  const direct = localStorage.getItem('access_token');
  if (direct) return direct;
  try {
    const raw = localStorage.getItem('bhxh-auth');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: { accessToken?: string | null } };
    return parsed.state?.accessToken ?? null;
  } catch {
    return null;
  }
}

function createSocket(): Socket {
  const token = getAuthToken();
  return io(WS_URL, {
    auth: { token },
    autoConnect: false,
    transports: ['polling', 'websocket'],
    reconnection: true,
    reconnectionAttempts: 10,
    timeout: 20_000,
  });
}

export function getSocket(): Socket {
  const token = getAuthToken();
  const current = (socket?.auth as { token?: string | null } | undefined)?.token;
  if (socket && current !== token) {
    resetSocket();
  }
  if (!socket) {
    socket = createSocket();
  }
  return socket;
}

const DASHBOARD_ROOMS = ['attendance_room', 'security_room', 'presence_room'] as const;

let joinOnConnectScheduled = false;

export function connectSocket(): void {
  const s = getSocket();
  if (s.connected) {
    joinDashboardRooms();
    return;
  }
  if (!joinOnConnectScheduled) {
    joinOnConnectScheduled = true;
    s.once('connect', () => {
      joinOnConnectScheduled = false;
      joinDashboardRooms();
    });
  }
  s.connect();
}

/** Tear down singleton — call on logout so the next session gets a fresh connection. */
export function resetSocket(): void {
  if (!socket) return;
  socket.disconnect();
  socket = null;
  joinOnConnectScheduled = false;
}

/** @deprecated Use resetSocket */
export function disconnectSocket(): void {
  resetSocket();
}

export function waitForSocketConnect(timeoutMs = 20_000): Promise<void> {
  const s = getSocket();
  if (s.connected) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      s.off('connect', onConnect);
      s.off('connect_error', onError);
    };

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Socket connection timeout'));
    }, timeoutMs);

    const onConnect = () => {
      cleanup();
      resolve();
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };

    s.on('connect', onConnect);
    s.on('connect_error', onError);
    connectSocket();
  });
}

export function joinRoom(room: string): void {
  getSocket().emit('join', room);
}

export function leaveRoom(room: string): void {
  getSocket().emit('leave', room);
}

export function debugPreviewRoom(cameraId: string): string {
  return `debug_preview:${cameraId}`;
}

export function joinDebugPreviewRoom(cameraId: string): void {
  joinRoom(debugPreviewRoom(cameraId));
}

export function leaveDebugPreviewRoom(cameraId: string): void {
  leaveRoom(debugPreviewRoom(cameraId));
}

/** Join all dashboard rooms — call on socket `connect` / `reconnect`, not before. */
export function joinDashboardRooms(): void {
  for (const room of DASHBOARD_ROOMS) {
    joinRoom(room);
  }
}

if (import.meta.env.DEV) {
  (window as unknown as { __bhxhSocket?: Record<string, unknown> }).__bhxhSocket = {
    getSocket,
    connectSocket,
    waitForSocketConnect,
    resetSocket,
  };
}
