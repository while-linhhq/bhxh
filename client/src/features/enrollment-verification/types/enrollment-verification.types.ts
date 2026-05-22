import type { Employee } from '@/features/employees/types/employee.types';

export interface VerifyImageRow {
  filename: string;
  ok: boolean;
  error?: string;
  facesDetected?: number;
  bestFaceQuality?: number;
  bbox?: number[];
  enrolledTemplatePresent?: boolean;
  similarityScore?: number | null;
  similaritySource?: 'enrolled_template' | 'qdrant_rank' | null;
  isEmployeeMatch?: boolean;
  matchThreshold?: number;
  pipelineIdentifiedId?: string | null;
  pipelineBestMatch?: { identityId: string; score: number } | null;
  qdrantTop5?: Array<{ identityId: string; score: number }>;
}

export interface VerificationPayload {
  success: boolean;
  employeeId: string;
  matchThreshold: number;
  images: VerifyImageRow[];
}

export interface EnrollmentVerificationResponse {
  employee: Employee;
  verification: VerificationPayload;
}
