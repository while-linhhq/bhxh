import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Upload } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import type { Employee } from '../types/employee.types';
import * as api from '../services/employees-api';
import { fetchPublicSettings } from '@/features/settings';

const createSchema = z.object({
  id: z.string().regex(/^[A-Z0-9]{3,16}$/),
  fullName: z.string().min(2).max(128),
  department: z.string().optional(),
  position: z.string().optional(),
});
type CreateForm = z.infer<typeof createSchema>;

export function EmployeeListView() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [enrollId, setEnrollId] = useState<string | null>(null);

  const { data: employees = [], isLoading } = useQuery({
    queryKey: ['employees'],
    queryFn: api.listEmployees,
  });

  const createMutation = useMutation({
    mutationFn: api.createEmployee,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['employees'] }); setShowCreate(false); },
  });

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<CreateForm>({ resolver: zodResolver(createSchema) });

  const COLUMNS: Column<Employee>[] = [
    { key: 'id', header: 'Mã NV', width: '100px' },
    { key: 'fullName', header: 'Họ và tên', render: (r) => <span className="font-medium">{r.fullName}</span> },
    { key: 'department', header: 'Phòng ban', render: (r) => r.department ?? '—' },
    { key: 'position', header: 'Chức vụ', render: (r) => r.position ?? '—' },
    {
      key: 'enrollmentStatus', header: 'Trạng thái đăng ký',
      render: (r) => (
        <Badge variant={r.enrollmentStatus as 'enrolled' | 'pending' | 'failed'}>
          {{ enrolled: 'Đã đăng ký', pending: 'Chưa đăng ký', failed: 'Lỗi' }[r.enrollmentStatus]}
        </Badge>
      ),
    },
    {
      key: 'isActive', header: 'Hoạt động',
      render: (r) => <Badge variant={r.isActive ? 'active' : 'inactive'}>{r.isActive ? 'Đang làm' : 'Nghỉ việc'}</Badge>,
    },
    {
      key: 'actions', header: 'Thao tác',
      render: (r) => (
        <div className="flex items-center gap-1">
          <button className="btn-icon" title="Đăng ký khuôn mặt" onClick={() => setEnrollId(r.id)}>
            <Upload size={15} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="page-header flex items-center justify-between">
        <h1 className="page-title">Quản lý nhân viên</h1>
        <button className="btn-primary btn-sm" onClick={() => { reset(); setShowCreate(true); }}>
          <Plus size={15} /> Thêm nhân viên
        </button>
      </div>

      <div className="px-6">
        <div className="card">
          <div className="px-4 py-3 border-b border-neutral-100 text-sm text-neutral-500">
            Tổng số: <strong className="text-neutral-800">{employees.length}</strong> nhân viên
          </div>
          <DataTable columns={COLUMNS} data={employees} isLoading={isLoading} rowKey={(r) => r.id} emptyMessage="Chưa có nhân viên nào" />
        </div>
      </div>

      {/* Create modal */}
      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="Thêm nhân viên mới">
        <form onSubmit={handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
          <div>
            <label className="form-label">Mã nhân viên *</label>
            <input {...register('id')} className="form-input" placeholder="VD: NV001" />
            {errors.id && <p className="text-xs text-danger-600 mt-1">Mã phải là chữ hoa và số (3-16 ký tự)</p>}
          </div>
          <div>
            <label className="form-label">Họ và tên *</label>
            <input {...register('fullName')} className="form-input" />
            {errors.fullName && <p className="text-xs text-danger-600 mt-1">{errors.fullName.message}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">Phòng ban</label>
              <input {...register('department')} className="form-input" />
            </div>
            <div>
              <label className="form-label">Chức vụ</label>
              <input {...register('position')} className="form-input" />
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" className="btn-secondary flex-1" onClick={() => setShowCreate(false)}>Hủy</button>
            <button type="submit" disabled={isSubmitting} className="btn-primary flex-1 justify-center">Lưu</button>
          </div>
        </form>
      </Modal>

      {/* Enrollment modal */}
      <EnrollModal employeeId={enrollId} onClose={() => setEnrollId(null)} />
    </div>
  );
}

function EnrollModal({ employeeId, onClose }: { employeeId: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [files, setFiles] = useState<FileList | null>(null);
  const [message, setMessage] = useState('');

  const { data: pub } = useQuery({
    queryKey: ['settings', 'public'],
    queryFn: fetchPublicSettings,
    staleTime: 60_000,
  });

  const minImages = pub?.enrollmentMinImages ?? 5;
  const minEmb = pub?.enrollmentMinEmbeddings ?? 3;

  const mutation = useMutation({
    mutationFn: ({ id, files }: { id: string; files: FileList }) => api.enrollEmployee(id, files),
    onSuccess: (result) => {
      setMessage(`✅ Đăng ký thành công — ${result.embeddings_used} ảnh được sử dụng`);
      qc.invalidateQueries({ queryKey: ['employees'] });
    },
    onError: () => setMessage('❌ Đăng ký thất bại. Kiểm tra chất lượng ảnh và thử lại.'),
  });

  if (!employeeId) return null;

  return (
    <Modal isOpen={true} onClose={onClose} title="Đăng ký khuôn mặt">
      <div className="space-y-4">
        <p className="text-sm text-neutral-600">
          Tải lên tối thiểu <strong>{minImages} ảnh</strong> (theo cấu hình hệ thống). Sau xử lý cần ít nhất{' '}
          <strong>{minEmb}</strong> ảnh đạt chất lượng embedding — nên dùng ảnh rõ, đa góc, đa ánh sáng.
        </p>
        <div>
          <label className="form-label">Chọn ảnh khuôn mặt</label>
          <input type="file" multiple accept="image/*" className="form-input" onChange={(e) => setFiles(e.target.files)} />
        </div>
        {message && <div className="text-sm p-3 rounded bg-neutral-50 border border-neutral-200">{message}</div>}
        <div className="flex gap-3">
          <button className="btn-secondary flex-1" onClick={onClose}>Đóng</button>
          <button
            className="btn-primary flex-1 justify-center"
            disabled={
              !files || files.length < minImages || mutation.isPending
            }
            onClick={() => files && mutation.mutate({ id: employeeId, files })}
          >
            {mutation.isPending ? 'Đang xử lý…' : 'Đăng ký'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
