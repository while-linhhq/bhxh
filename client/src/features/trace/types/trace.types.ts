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
  cameFromCamera: string | null;
  nextCamera: string | null;
  employee?: { fullName: string; department: string | null } | null;
}
