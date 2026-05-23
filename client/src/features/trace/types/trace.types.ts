export interface SubjectVisit {
  id: string;
  globalTrackId: string;
  identityType: 'employee' | 'stranger' | 'unknown';
  identityId: string | null;
  cameraId: string | null;
  cameraName?: string | null;
  enteredAt: string;
  exitedAt: string | null;
  snapshotPath: string | null;
  snapshotUrl?: string | null;
  cameFromCamera: string | null;
  nextCamera: string | null;
  employee?: { fullName: string; department: string | null } | null;
}

export interface JourneySummary {
  totalSteps: number;
  totalDurationSeconds: number;
  firstCameraName: string | null;
  lastCameraName: string | null;
  routePath: string | null;
  ongoingSteps: number;
}

export interface JourneyVisit extends SubjectVisit {
  stepIndex: number;
  cameFromCameraName: string | null;
  nextCameraName: string | null;
  movementLabel: string | null;
  durationSeconds: number | null;
  isOngoing: boolean;
}

export interface JourneyResponse {
  identityId: string;
  date: string | null;
  identityType: string | null;
  subjectLabel: string | null;
  summary: JourneySummary;
  journey: JourneyVisit[];
}

export type LivePresenceKind = 'member' | 'stranger' | 'pending_recognition';

export interface LivePresenceSummary {
  totalPresent: number;
  memberCount: number;
  strangerCount: number;
  pendingRecognitionCount: number;
  cameraCount: number;
  longestDwellSeconds: number;
  byCamera: Array<{ cameraId: string; cameraName: string; count: number }>;
}

export interface LivePresenceRow {
  id: string;
  globalTrackId: string;
  identityType: 'employee' | 'stranger' | 'unknown';
  identityId: string | null;
  presenceKind: LivePresenceKind;
  displayName: string;
  department: string | null;
  cameraId: string | null;
  cameraName: string | null;
  cameraZone: string | null;
  cameraLocation: string | null;
  cameFromCamera: string | null;
  cameFromCameraName: string | null;
  enteredAt: string;
  dwellSeconds: number;
  snapshotPath: string | null;
  snapshotUrl: string | null;
  strangerFirstSeenAt: string | null;
  employee?: { fullName: string; department: string | null } | null;
}
