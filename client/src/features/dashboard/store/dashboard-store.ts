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

interface DashboardState {
  recentCheckins: CheckinEvent[];
  strangerAlerts: StrangerAlert[];
  addCheckin: (event: CheckinEvent) => void;
  addStrangerAlert: (alert: StrangerAlert) => void;
  clearAlerts: () => void;
}

export const useDashboardStore = create<DashboardState>((set) => ({
  recentCheckins: [],
  strangerAlerts: [],

  addCheckin: (event) =>
    set((s) => ({ recentCheckins: [event, ...s.recentCheckins].slice(0, 50) })),

  addStrangerAlert: (alert) =>
    set((s) => ({ strangerAlerts: [alert, ...s.strangerAlerts].slice(0, 20) })),

  clearAlerts: () => set({ strangerAlerts: [] }),
}));
