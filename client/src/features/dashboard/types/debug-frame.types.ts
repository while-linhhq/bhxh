export interface DebugFrameBBox {
  bbox: [number, number, number, number];
}

export interface DebugFramePerson extends DebugFrameBBox {
  conf: number;
  /** IoU(det YOLO, bbox ByteTrack) — same metric as bytetrack_match_thresh. */
  iou?: number;
  iouMatched?: boolean;
  /** ByteTrack bbox (preview coords) for IoU overlay. */
  trackBbox?: [number, number, number, number];
  /** Intersection region det ∩ track (preview coords). */
  iouIntersection?: [number, number, number, number];
  /** ByteTrack local id — ephemeral; prefer globalId for debugging Re-ID. */
  trackId?: number;
  /** Stable pipeline id (Redis track) — same người khi Re-ID/handoff nối đúng. */
  globalId?: string;
  identityType?: 'unknown' | 'employee' | 'stranger';
  identityId?: string;
  trackState?: 'TENTATIVE' | 'CONFIRMED' | 'LOST';
}

export interface DebugFrameTrack extends DebugFrameBBox {
  trackId: number;
  conf?: number;
  /** Track không ghép det YOLO nào (best IoU). */
  orphan?: boolean;
  globalId?: string;
  identityType?: 'unknown' | 'employee' | 'stranger';
  trackState?: 'TENTATIVE' | 'CONFIRMED' | 'LOST';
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
  /** bytetrack_match_thresh from runtime settings. */
  iouMatchThreshold?: number;
  persons: DebugFramePerson[];
  tracks?: DebugFrameTrack[];
  faces: DebugFrameFace[];
}
