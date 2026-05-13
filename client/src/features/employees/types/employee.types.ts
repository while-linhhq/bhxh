export interface Employee {
  id: string;
  fullName: string;
  department: string | null;
  position: string | null;
  isActive: boolean;
  enrollmentStatus: 'pending' | 'enrolled' | 'failed';
  enrolledAt: string | null;
  createdAt: string;
}
