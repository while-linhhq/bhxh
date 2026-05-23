import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Upload, Pencil, Trash2, FlaskConical, UserX } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Trans, useTranslation } from 'react-i18next';
import { DataTable, type Column } from '@/components/ui/data-table';
import { FilterField, TableFilterBar } from '@/components/ui/table-filter-bar';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { resolveStorageUrl } from '@/services/storage-url';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PATHS } from '@/router/paths';
import { useAuthStore } from '@/features/auth/store/auth-store';
import { canDeleteEmployee, canManageEmployees } from '@/utils/roles';
import { fetchPublicSettings } from '@/features/settings';
import { listRoles } from '@/features/roles';
import type { Employee } from '../types/employee.types';
import * as api from '../services/employees-api';

const createSchema = z.object({
  fullName: z.string().min(2).max(128),
  department: z.string().optional(),
  position: z.string().optional(),
  roleId: z.string().optional(),
});
type CreateForm = z.infer<typeof createSchema>;

const updateSchema = z.object({
  fullName: z.string().min(2).max(128),
  department: z.string().optional(),
  position: z.string().optional(),
  isActive: z.boolean(),
  roleId: z.string().optional(),
});
type UpdateForm = z.infer<typeof updateSchema>;

const ENROLLMENT_STATUS_KEYS = {
  enrolled: 'common:status.enrolled',
  pending: 'common:status.pending',
  failed: 'common:status.failed',
} as const;

export interface EmployeeListViewProps {
  /** Hide page title — used inside MembersView tabs */
  embedded?: boolean;
}

export function EmployeeListView({ embedded = false }: EmployeeListViewProps) {
  const { t } = useTranslation(['employees', 'common']);
  const dash = t('common:dash');
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.user?.role);
  const manage = canManageEmployees(role);
  const canDelete = canDeleteEmployee(role);

  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<Employee | null>(null);
  const [enrollId, setEnrollId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [removeEnrollTarget, setRemoveEnrollTarget] = useState<Employee | null>(null);

  const [searchParams, setSearchParams] = useSearchParams();
  const searchDraft = searchParams.get('q') ?? '';
  const debouncedSearch = useDebouncedValue(searchDraft);
  const enrollmentFilter = searchParams.get('enrollment') ?? '';
  const activeFilter = searchParams.get('active') ?? '';

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  };

  const { data: employees = [], isLoading } = useQuery({
    queryKey: ['employees'],
    queryFn: api.listEmployees,
  });

  const { data: roles = [] } = useQuery({
    queryKey: ['roles'],
    queryFn: listRoles,
    staleTime: 60_000,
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
      toast.success(t('employees:toast.deleted'));
      qc.invalidateQueries({ queryKey: ['employees'] });
      setDeleteTarget(null);
    },
    onError: (err: Error) => toast.error(t('common:error.generic', { message: err.message })),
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
      roleId: emp.roleId ?? '',
    });
  };

  const filteredEmployees = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return employees.filter((emp) => {
      if (enrollmentFilter && emp.enrollmentStatus !== enrollmentFilter) return false;
      if (activeFilter === 'active' && !emp.isActive) return false;
      if (activeFilter === 'inactive' && emp.isActive) return false;
      if (!q) return true;
      const hay = `${emp.fullName} ${emp.department ?? ''} ${emp.position ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [employees, debouncedSearch, enrollmentFilter, activeFilter]);

  const columns: Column<Employee & { rowIndex?: number }>[] = useMemo(
    () => [
      {
        key: 'rowNum',
        header: t('employees:columns.rowNum'),
        width: '52px',
        render: (r) => (
          <span className="text-neutral-500 tabular-nums">{r.rowIndex ?? '—'}</span>
        ),
      },
      {
        key: 'enrollmentPhoto',
        header: t('employees:columns.enrollmentPhoto'),
        width: '64px',
        render: (r) => {
          const src = resolveStorageUrl(r.enrollmentThumbnailUrl);
          return src ? (
            <img
              src={src}
              alt=""
              className="w-10 h-10 rounded object-cover border border-neutral-200"
            />
          ) : (
            <span className="text-neutral-400 text-xs">{dash}</span>
          );
        },
      },
      { key: 'fullName', header: t('employees:columns.fullName'), render: (r) => <span className="font-medium">{r.fullName}</span> },
      { key: 'department', header: t('employees:columns.department'), render: (r) => r.department ?? dash },
      { key: 'position', header: t('employees:columns.position'), render: (r) => r.position ?? dash },
      {
        key: 'role',
        header: t('employees:columns.role'),
        render: (r) => r.role?.name ?? dash,
      },
      {
        key: 'enrollmentStatus',
        header: t('employees:columns.enrollmentStatus'),
        render: (r) => (
          <Badge variant={r.enrollmentStatus as 'enrolled' | 'pending' | 'failed'}>
            {t(ENROLLMENT_STATUS_KEYS[r.enrollmentStatus as keyof typeof ENROLLMENT_STATUS_KEYS])}
          </Badge>
        ),
      },
      {
        key: 'isActive',
        header: t('employees:columns.active'),
        render: (r) => (
          <Badge variant={r.isActive ? 'active' : 'inactive'}>
            {r.isActive ? t('common:status.active') : t('common:status.inactive')}
          </Badge>
        ),
      },
      {
        key: 'actions',
        header: t('common:table.actions'),
        render: (r) => (
          <div className="flex items-center gap-1 flex-wrap">
            {manage && (
              <>
                <button className="btn-icon" title={t('common:actions.edit')} onClick={() => openEdit(r)}>
                  <Pencil size={15} />
                </button>
                <button className="btn-icon" title={t('employees:actions.enrollFace')} onClick={() => setEnrollId(r.id)}>
                  <Upload size={15} />
                </button>
                {r.enrollmentStatus === 'enrolled' && (
                  <>
                    <Link
                      to={`${PATHS.enrollmentVerify}?employeeId=${encodeURIComponent(r.id)}`}
                      className="btn-icon"
                      title={t('employees:actions.verifyEnroll')}
                    >
                      <FlaskConical size={15} />
                    </Link>
                    {canDelete && (
                      <button
                        className="btn-icon text-amber-600"
                        title={t('employees:actions.removeFaceData')}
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
              <button
                className="btn-icon text-danger-600"
                title={t('employees:actions.deactivate')}
                onClick={() => setDeleteTarget(r)}
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        ),
      },
    ],
    [t, dash, manage, canDelete],
  );

  return (
    <div>
      {embedded ? (
        manage && (
          <div className="px-6 pb-3 flex justify-end">
            <button
              className="btn-primary btn-sm"
              onClick={() => {
                createForm.reset();
                setShowCreate(true);
              }}
            >
              <Plus size={15} /> {t('employees:add')}
            </button>
          </div>
        )
      ) : (
        <div className="page-header flex items-center justify-between">
          <h1 className="page-title">{t('employees:title')}</h1>
          {manage && (
            <button
              className="btn-primary btn-sm"
              onClick={() => {
                createForm.reset();
                setShowCreate(true);
              }}
            >
              <Plus size={15} /> {t('employees:add')}
            </button>
          )}
        </div>
      )}

      <div className="px-6">
        <div className="card">
          <div className="px-4 py-3 border-b border-neutral-100 text-sm text-neutral-500">
            <Trans
              i18nKey="employees:totalCount"
              values={{ count: filteredEmployees.length }}
              components={{ strong: <strong className="text-neutral-800" /> }}
            />
          </div>
          <TableFilterBar>
            <FilterField label={t('employees:filters.search')} className="max-w-[16rem]">
              <input
                type="search"
                className="form-input"
                value={searchDraft}
                onChange={(e) => setFilter('q', e.target.value)}
                placeholder={t('employees:filters.searchPlaceholder')}
              />
            </FilterField>
            <FilterField label={t('employees:columns.enrollmentStatus')}>
              <select
                className="form-select"
                value={enrollmentFilter}
                onChange={(e) => setFilter('enrollment', e.target.value)}
              >
                <option value="">{t('employees:filters.all')}</option>
                <option value="enrolled">{t('common:status.enrolled')}</option>
                <option value="pending">{t('common:status.pending')}</option>
                <option value="failed">{t('common:status.failed')}</option>
              </select>
            </FilterField>
            <FilterField label={t('employees:columns.active')}>
              <select
                className="form-select"
                value={activeFilter}
                onChange={(e) => setFilter('active', e.target.value)}
              >
                <option value="">{t('employees:filters.all')}</option>
                <option value="active">{t('common:status.active')}</option>
                <option value="inactive">{t('common:status.inactive')}</option>
              </select>
            </FilterField>
          </TableFilterBar>
          <DataTable
            columns={columns}
            data={filteredEmployees.map((row, index) => ({ ...row, rowIndex: index + 1 }))}
            isLoading={isLoading}
            rowKey={(r) => r.id}
            emptyMessage={t('employees:empty')}
          />
        </div>
      </div>

      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title={t('employees:create.title')}>
        <form onSubmit={createForm.handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
          <div>
            <label className="form-label">{t('employees:create.fullName')}</label>
            <input {...createForm.register('fullName')} className="form-input" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">{t('employees:columns.department')}</label>
              <input {...createForm.register('department')} className="form-input" />
            </div>
            <div>
              <label className="form-label">{t('employees:columns.position')}</label>
              <input {...createForm.register('position')} className="form-input" />
            </div>
          </div>
          <div>
            <label className="form-label">{t('employees:columns.role')}</label>
            <select {...createForm.register('roleId')} className="form-select">
              <option value="">{t('common:selectPlaceholder')}</option>
              {roles.filter((r) => r.isActive).map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" className="btn-secondary flex-1" onClick={() => setShowCreate(false)}>
              {t('common:actions.cancel')}
            </button>
            <button type="submit" disabled={createForm.formState.isSubmitting} className="btn-primary flex-1 justify-center">
              {t('common:actions.save')}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={!!editTarget}
        onClose={() => setEditTarget(null)}
        title={t('employees:edit.title', { id: editTarget?.id ?? '' })}
      >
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
                roleId: d.roleId || null,
              },
            });
          })}
          className="space-y-4"
        >
          <div>
            <label className="form-label">{t('employees:create.fullName')}</label>
            <input {...updateForm.register('fullName')} className="form-input" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">{t('employees:columns.department')}</label>
              <input {...updateForm.register('department')} className="form-input" />
            </div>
            <div>
              <label className="form-label">{t('employees:columns.position')}</label>
              <input {...updateForm.register('position')} className="form-input" />
            </div>
          </div>
          <div>
            <label className="form-label">{t('employees:columns.role')}</label>
            <select {...updateForm.register('roleId')} className="form-select">
              <option value="">{t('common:selectPlaceholder')}</option>
              {roles.filter((r) => r.isActive).map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" {...updateForm.register('isActive')} className="rounded" />
            {t('employees:edit.isActive')}
          </label>
          <div className="flex gap-3 pt-2">
            <button type="button" className="btn-secondary flex-1" onClick={() => setEditTarget(null)}>
              {t('common:actions.cancel')}
            </button>
            <button type="submit" className="btn-primary flex-1 justify-center" disabled={updateMutation.isPending}>
              {t('common:actions.update')}
            </button>
          </div>
        </form>
      </Modal>

      <EnrollModal employeeId={enrollId} onClose={() => setEnrollId(null)} />

      <ConfirmDialog
        isOpen={!!deleteTarget}
        title={t('employees:confirm.deactivateTitle')}
        message={
          deleteTarget ? (
            <Trans
              i18nKey="employees:confirm.deactivateMessage"
              values={{ name: deleteTarget.fullName, id: deleteTarget.id }}
              components={{ strong: <strong /> }}
            />
          ) : null
        }
        confirmLabel={t('employees:confirm.deactivateLabel')}
        danger
        isLoading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />

      <ConfirmDialog
        isOpen={!!removeEnrollTarget}
        title={t('employees:confirm.removeEnrollTitle')}
        message={
          removeEnrollTarget ? (
            <Trans
              i18nKey="employees:confirm.removeEnrollMessage"
              values={{ name: removeEnrollTarget.fullName }}
              components={{ strong: <strong /> }}
            />
          ) : null
        }
        confirmLabel={t('employees:confirm.removeEnrollLabel')}
        danger
        isLoading={removeEnrollMutation.isPending}
        onCancel={() => setRemoveEnrollTarget(null)}
        onConfirm={() => removeEnrollTarget && removeEnrollMutation.mutate(removeEnrollTarget.id)}
      />
    </div>
  );
}

function EnrollModal({ employeeId, onClose }: { employeeId: string | null; onClose: () => void }) {
  const { t } = useTranslation(['employees', 'common']);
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
      setMessage(t('employees:enroll.success', { count: result.embeddings_used }));
      qc.invalidateQueries({ queryKey: ['employees'] });
    },
    onError: () => setMessage(t('employees:enroll.failed')),
  });

  if (!employeeId) return null;

  return (
    <Modal isOpen={true} onClose={onClose} title={t('employees:enroll.title')}>
      <div className="space-y-4">
        <p className="text-sm text-neutral-600">
          <Trans
            i18nKey="employees:enroll.hint"
            values={{ minImages, minEmb }}
            components={{ strong: <strong /> }}
          />
        </p>
        <div>
          <label className="form-label">{t('employees:enroll.pickImages')}</label>
          <input type="file" multiple accept="image/*" className="form-input" onChange={(e) => setFiles(e.target.files)} />
        </div>
        {message && <div className="text-sm p-3 rounded bg-neutral-50 border border-neutral-200">{message}</div>}
        <div className="flex gap-3">
          <button className="btn-secondary flex-1" onClick={onClose}>
            {t('common:actions.close')}
          </button>
          <button
            className="btn-primary flex-1 justify-center"
            disabled={!files || files.length < minImages || mutation.isPending}
            onClick={() => files && mutation.mutate({ id: employeeId, files })}
          >
            {mutation.isPending ? t('common:actions.processing') : t('employees:enroll.submit')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
