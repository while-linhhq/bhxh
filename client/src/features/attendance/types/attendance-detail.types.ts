import type { AttendanceRecord } from './attendance.types';

export interface AttendanceDetailPayload {
  record: AttendanceRecord & {
    employee: {
      id: string;
      fullName: string;
      department: string | null;
      position: string | null;
      enrollmentStatus: string;
    };
  };
  enrollmentThumbnailUrl: string | null;
  detectedSnapshotUrl: string | null;
  matchConfidence: number | null;
  detectedAt: string | null;
  detectedCameraId: string | null;
  detectedCameraName: string | null;
  visitCount: number;
}
