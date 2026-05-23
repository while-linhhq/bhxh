export interface Employee {
  id: string;
  fullName: string;
  department: string | null;
  position: string | null;
  roleId: string | null;
  role: { id: string; name: string } | null;
  isActive: boolean;
  enrollmentStatus: 'pending' | 'enrolled' | 'failed';
  enrolledAt: string | null;
  createdAt: string;
  enrollmentThumbnailUrl?: string | null;
}
