import type { Employee } from '@/features/employees/types/employee.types';

export interface VerifyImageRow {
  filename: string;
  ok: boolean;
  error?: string;
  facesDetected?: number;
  bestFaceQuality?: number;
  bbox?: number[];
  qdrantTopMatch?: { identityId: string; score: number };
  qdrantTop5?: Array<{ identityId: string; score: number }>;
  expectedEmployeeRank?: number | null;
  expectedIsQdrantTop1?: boolean;
  cosineToEnrolledTemplate?: number | null;
  enrolledTemplatePresent?: boolean;
}

export interface VerificationPayload {
  success: boolean;
  employeeId: string;
  images: VerifyImageRow[];
}

export interface EnrollmentVerificationResponse {
  employee: Employee;
  verification: VerificationPayload;
}
