export interface DebugFrameBBox {
  bbox: [number, number, number, number];
}

export interface DebugFramePerson extends DebugFrameBBox {
  conf: number;
  /** ByteTrack local id — ephemeral; prefer globalId for debugging Re-ID. */
  trackId?: number;
  /** Stable pipeline id (Redis track) — same người khi Re-ID/handoff nối đúng. */
  globalId?: string;
  identityType?: 'unknown' | 'employee' | 'stranger';
  identityId?: string;
  keypoints?: number[][];
}

export interface DebugFrameFace extends DebugFrameBBox {
  quality?: number;
}

export interface DebugFrameEvent {
  cameraId: string;
  timestamp: number;
  width: number;
  height: number;
  imageBase64: string;
  persons: DebugFramePerson[];
  faces: DebugFrameFace[];
}
