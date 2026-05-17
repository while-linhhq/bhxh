import { create } from 'zustand';

export interface CheckinEvent {
  employeeId: string;
  confidence: number;
  cameraId: string;
  timestamp: number;
  globalTrackId: string;
}

export interface StrangerAlert {
  strangerId: string;
  cameraId: string;
  globalTrackId: string;
  timestamp: number;
}

export interface CameraStat {
  captureFps: number;
  inferenceFps: number;
  alive: boolean;
  timestamp: number;
}

export interface CameraStatsPayload {
  cameras: Array<{
    camera_id: string;
    capture_fps: number;
    inference_fps: number;
    alive: boolean;
  }>;
  timestamp: number;
}

interface DashboardState {
  recentCheckins: CheckinEvent[];
  strangerAlerts: StrangerAlert[];
  cameraStats: Record<string, CameraStat>;
  addCheckin: (event: CheckinEvent) => void;
  addStrangerAlert: (alert: StrangerAlert) => void;
  setCameraStats: (payload: CameraStatsPayload) => void;
  clearAlerts: () => void;
}

export const useDashboardStore = create<DashboardState>((set) => ({
  recentCheckins: [],
  strangerAlerts: [],
  cameraStats: {},

  addCheckin: (event) =>
    set((s) => ({ recentCheckins: [event, ...s.recentCheckins].slice(0, 50) })),

  addStrangerAlert: (alert) =>
    set((s) => ({ strangerAlerts: [alert, ...s.strangerAlerts].slice(0, 20) })),

  setCameraStats: (payload) =>
    set(() => {
      const ts = typeof payload.timestamp === 'number' ? payload.timestamp : Date.now() / 1000;
      const next: Record<string, CameraStat> = {};
      for (const row of payload.cameras) {
        if (!row?.camera_id) continue;
        next[row.camera_id] = {
          captureFps: typeof row.capture_fps === 'number' ? row.capture_fps : 0,
          inferenceFps: typeof row.inference_fps === 'number' ? row.inference_fps : 0,
          alive: Boolean(row.alive),
          timestamp: ts,
        };
      }
      return { cameraStats: next };
    }),

  clearAlerts: () => set({ strangerAlerts: [] }),
}));
