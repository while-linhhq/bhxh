import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Upload, Pencil, Trash2, FlaskConical, UserX } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PATHS } from '@/router/paths';
import { useAuthStore } from '@/features/auth/store/auth-store';
import { canDeleteEmployee, canManageEmployees } from '@/utils/roles';
import { fetchPublicSettings } from '@/features/settings';
import type { Employee } from '../types/employee.types';
import * as api from '../services/employees-api';

const createSchema = z.object({
  id: z.string().regex(/^[A-Z0-9]{3,16}$/),
  fullName: z.string().min(2).max(128),
  department: z.string().optional(),
  position: z.string().optional(),
});
type CreateForm = z.infer<typeof createSchema>;

const updateSchema = z.object({
  fullName: z.string().min(2).max(128),
  department: z.string().optional(),
  position: z.string().optional(),
  isActive: z.boolean(),
});
type UpdateForm = z.infer<typeof updateSchema>;

export function EmployeeListView() {
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.user?.role);
  const manage = canManageEmployees(role);
  const canDelete = canDeleteEmployee(role);

  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<Employee | null>(null);
  const [enrollId, setEnrollId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [removeEnrollTarget, setRemoveEnrollTarget] = useState<Employee | null>(null);

  const { data: employees = [], isLoading } = useQuery({
    queryKey: ['employees'],
    queryFn: api.listEmployees,
  });

  const createMutation = useMutation({
    mutationFn: api.createEmployee,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['employees'] });
      setShowCreate(false);
    },
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: api.UpdateEmployeePayload }) =>
      api.updateEmployee(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['employees'] });
      setEditTarget(null);
    },
  });
  const deleteMutation = useMutation({
    mutationFn: api.deleteEmployee,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['employees'] });
      setDeleteTarget(null);
    },
  });
  const removeEnrollMutation = useMutation({
    mutationFn: api.removeEnrollment,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['employees'] });
      setRemoveEnrollTarget(null);
    },
  });

  const createForm = useForm<CreateForm>({ resolver: zodResolver(createSchema) });
  const updateForm = useForm<UpdateForm>({ resolver: zodResolver(updateSchema) });

  const openEdit = (emp: Employee) => {
    setEditTarget(emp);
    updateForm.reset({
      fullName: emp.fullName,
      department: emp.department ?? '',
      position: emp.position ?? '',
      isActive: emp.isActive,
    });
  };

  const COLUMNS: Column<Employee>[] = [
    { key: 'id', header: 'Mã NV', width: '100px' },
    { key: 'fullName', header: 'Họ và tên', render: (r) => <span className="font-medium">{r.fullName}</span> },
    { key: 'department', header: 'Phòng ban', render: (r) => r.department ?? '—' },
    { key: 'position', header: 'Chức vụ', render: (r) => r.position ?? '—' },
    {
      key: 'enrollmentStatus',
      header: 'Trạng thái đăng ký',
      render: (r) => (
        <Badge variant={r.enrollmentStatus as 'enrolled' | 'pending' | 'failed'}>
          {{ enrolled: 'Đã đăng ký', pending: 'Chưa đăng ký', failed: 'Lỗi' }[r.enrollmentStatus]}
        </Badge>
      ),
    },
    {
      key: 'isActive',
      header: 'Hoạt động',
      render: (r) => <Badge variant={r.isActive ? 'active' : 'inactive'}>{r.isActive ? 'Đang làm' : 'Nghỉ việc'}</Badge>,
    },
    {
      key: 'actions',
      header: 'Thao tác',
      render: (r) => (
        <div className="flex items-center gap-1 flex-wrap">
          {manage && (
            <>
              <button className="btn-icon" title="Sửa" onClick={() => openEdit(r)}>
                <Pencil size={15} />
              </button>
              <button className="btn-icon" title="Đăng ký khuôn mặt" onClick={() => setEnrollId(r.id)}>
                <Upload size={15} />
              </button>
              {r.enrollmentStatus === 'enrolled' && (
                <>
                  <Link
                    to={`${PATHS.enrollmentVerify}?employeeId=${encodeURIComponent(r.id)}`}
                    className="btn-icon"
                    title="Kiểm tra đăng ký"
                  >
                    <FlaskConical size={15} />
                  </Link>
                  {canDelete && (
                    <button
                      className="btn-icon text-amber-600"
                      title="Xóa dữ liệu khuôn mặt"
                      onClick={() => setRemoveEnrollTarget(r)}
                    >
                      <UserX size={15} />
                    </button>
                  )}
                </>
              )}
            </>
          )}
          {canDelete && (
            <button className="btn-icon text-danger-600" title="Vô hiệu hóa nhân viên" onClick={() => setDeleteTarget(r)}>
              <Trash2 size={15} />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="page-header flex items-center justify-between">
        <h1 className="page-title">Quản lý nhân viên</h1>
        {manage && (
          <button className="btn-primary btn-sm" onClick={() => { createForm.reset(); setShowCreate(true); }}>
            <Plus size={15} /> Thêm nhân viên
          </button>
        )}
      </div>

      <div className="px-6">
        <div className="card">
          <div className="px-4 py-3 border-b border-neutral-100 text-sm text-neutral-500">
            Tổng số: <strong className="text-neutral-800">{employees.length}</strong> nhân viên
          </div>
          <DataTable columns={COLUMNS} data={employees} isLoading={isLoading} rowKey={(r) => r.id} emptyMessage="Chưa có nhân viên nào" />
        </div>
      </div>

      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="Thêm nhân viên mới">
        <form onSubmit={createForm.handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
          <div>
            <label className="form-label">Mã nhân viên *</label>
            <input {...createForm.register('id')} className="form-input" placeholder="VD: NV001" />
            {createForm.formState.errors.id && <p className="text-xs text-danger-600 mt-1">Mã phải là chữ hoa và số (3-16 ký tự)</p>}
          </div>
          <div>
            <label className="form-label">Họ và tên *</label>
            <input {...createForm.register('fullName')} className="form-input" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">Phòng ban</label>
              <input {...createForm.register('department')} className="form-input" />
            </div>
            <div>
              <label className="form-label">Chức vụ</label>
              <input {...createForm.register('position')} className="form-input" />
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" className="btn-secondary flex-1" onClick={() => setShowCreate(false)}>Hủy</button>
            <button type="submit" disabled={createForm.formState.isSubmitting} className="btn-primary flex-1 justify-center">Lưu</button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={!!editTarget} onClose={() => setEditTarget(null)} title={`Sửa nhân viên: ${editTarget?.id ?? ''}`}>
        <form
          onSubmit={updateForm.handleSubmit((d) => {
            if (!editTarget) return;
            updateMutation.mutate({
              id: editTarget.id,
              payload: {
                fullName: d.fullName,
                department: d.department || undefined,
                position: d.position || undefined,
                isActive: d.isActive,
              },
            });
          })}
          className="space-y-4"
        >
          <div>
            <label className="form-label">Họ và tên *</label>
            <input {...updateForm.register('fullName')} className="form-input" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">Phòng ban</label>
              <input {...updateForm.register('department')} className="form-input" />
            </div>
            <div>
              <label className="form-label">Chức vụ</label>
              <input {...updateForm.register('position')} className="form-input" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" {...updateForm.register('isActive')} className="rounded" />
            Đang làm việc
          </label>
          <div className="flex gap-3 pt-2">
            <button type="button" className="btn-secondary flex-1" onClick={() => setEditTarget(null)}>Hủy</button>
            <button type="submit" className="btn-primary flex-1 justify-center" disabled={updateMutation.isPending}>Cập nhật</button>
          </div>
        </form>
      </Modal>

      <EnrollModal employeeId={enrollId} onClose={() => setEnrollId(null)} />

      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="Vô hiệu hóa nhân viên"
        message={<>Vô hiệu hóa <strong>{deleteTarget?.fullName}</strong> ({deleteTarget?.id})? Dữ liệu khuôn mặt trên AI cũng sẽ bị gỡ.</>}
        confirmLabel="Vô hiệu hóa"
        danger
        isLoading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />

      <ConfirmDialog
        isOpen={!!removeEnrollTarget}
        title="Xóa đăng ký khuôn mặt"
        message={<>Gỡ embedding Qdrant của <strong>{removeEnrollTarget?.fullName}</strong>? Trạng thái sẽ về &quot;Chưa đăng ký&quot;.</>}
        confirmLabel="Xóa đăng ký"
        danger
        isLoading={removeEnrollMutation.isPending}
        onCancel={() => setRemoveEnrollTarget(null)}
        onConfirm={() => removeEnrollTarget && removeEnrollMutation.mutate(removeEnrollTarget.id)}
      />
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
    mutationFn: ({ id, files: f }: { id: string; files: FileList }) => api.enrollEmployee(id, f),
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
          Tải lên tối thiểu <strong>{minImages} ảnh</strong>. Sau xử lý cần ít nhất <strong>{minEmb}</strong> ảnh đạt chất lượng embedding.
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
            disabled={!files || files.length < minImages || mutation.isPending}
            onClick={() => files && mutation.mutate({ id: employeeId, files })}
          >
            {mutation.isPending ? 'Đang xử lý…' : 'Đăng ký'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
