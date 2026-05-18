import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Trans, useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAuthStore } from '@/features/auth/store/auth-store';
import { canManageRoles } from '@/utils/roles';
import type { Role } from '../types/role.types';
import * as api from '../services/roles-api';

const createSchema = z.object({
  name: z.string().min(2).max(128),
  description: z.string().max(256).optional(),
});
type CreateForm = z.infer<typeof createSchema>;

const updateSchema = z.object({
  name: z.string().min(2).max(128),
  description: z.string().max(256).optional(),
  isActive: z.boolean(),
});
type UpdateForm = z.infer<typeof updateSchema>;

export interface RoleListViewProps {
  embedded?: boolean;
}

export function RoleListView({ embedded = false }: RoleListViewProps) {
  const { t } = useTranslation(['roles', 'common']);
  const dash = t('common:dash');
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.user?.role);
  const manage = canManageRoles(role);

  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<Role | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Role | null>(null);

  const { data: roles = [], isLoading } = useQuery({
    queryKey: ['roles'],
    queryFn: api.listRoles,
  });

  const createMutation = useMutation({
    mutationFn: api.createRole,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['roles'] });
      setShowCreate(false);
      toast.success(t('roles:toast.created'));
    },
    onError: () => toast.error(t('roles:toast.createFailed')),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: api.UpdateRolePayload }) =>
      api.updateRole(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['roles'] });
      setEditTarget(null);
      toast.success(t('roles:toast.updated'));
    },
    onError: () => toast.error(t('roles:toast.updateFailed')),
  });

  const deleteMutation = useMutation({
    mutationFn: api.deleteRole,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['roles'] });
      setDeleteTarget(null);
      toast.success(t('roles:toast.deleted'));
    },
    onError: () => toast.error(t('roles:toast.deleteFailed')),
  });

  const createForm = useForm<CreateForm>({ resolver: zodResolver(createSchema) });
  const updateForm = useForm<UpdateForm>({ resolver: zodResolver(updateSchema) });

  const openEdit = (r: Role) => {
    setEditTarget(r);
    updateForm.reset({
      name: r.name,
      description: r.description ?? '',
      isActive: r.isActive,
    });
  };

  const columns: Column<Role>[] = useMemo(
    () => [
      { key: 'id', header: t('roles:columns.roleId'), width: '120px' },
      {
        key: 'name',
        header: t('roles:columns.name'),
        render: (r) => <span className="font-medium">{r.name}</span>,
      },
      {
        key: 'description',
        header: t('roles:columns.description'),
        render: (r) => r.description ?? dash,
      },
      {
        key: 'isActive',
        header: t('roles:columns.active'),
        render: (r) => (
          <Badge variant={r.isActive ? 'active' : 'inactive'}>
            {r.isActive ? t('common:status.active') : t('common:status.inactive')}
          </Badge>
        ),
      },
      {
        key: 'actions',
        header: t('common:table.actions'),
        render: (r) =>
          manage ? (
            <div className="flex items-center gap-1">
              <button
                className="btn-icon"
                title={t('common:actions.edit')}
                aria-label={t('common:actions.edit')}
                onClick={() => openEdit(r)}
              >
                <Pencil size={15} />
              </button>
              <button
                className="btn-icon text-danger-600"
                title={t('common:actions.delete')}
                aria-label={t('common:actions.delete')}
                onClick={() => setDeleteTarget(r)}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ) : null,
      },
    ],
    [t, dash, manage],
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
              <Plus size={15} /> {t('roles:add')}
            </button>
          </div>
        )
      ) : (
        <div className="page-header flex items-center justify-between">
          <h1 className="page-title">{t('roles:title')}</h1>
          {manage && (
            <button
              className="btn-primary btn-sm"
              onClick={() => {
                createForm.reset();
                setShowCreate(true);
              }}
            >
              <Plus size={15} /> {t('roles:add')}
            </button>
          )}
        </div>
      )}

      <div className="px-6">
        <div className="card">
          <div className="px-4 py-3 border-b border-neutral-100 text-sm text-neutral-500">
            <Trans
              i18nKey="roles:totalCount"
              values={{ count: roles.length }}
              components={{ strong: <strong className="text-neutral-800" /> }}
            />
          </div>
          <DataTable
            columns={columns}
            data={roles}
            isLoading={isLoading}
            rowKey={(r) => r.id}
            emptyMessage={t('roles:empty')}
          />
        </div>
      </div>

      {/* Create Modal */}
      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title={t('roles:create.title')}>
        <form
          onSubmit={createForm.handleSubmit((d) => createMutation.mutate(d))}
          className="space-y-4"
        >
          <div>
            <label className="form-label">{t('roles:create.name')}</label>
            <input {...createForm.register('name')} className="form-input" />
          </div>
          <div>
            <label className="form-label">{t('roles:create.description')}</label>
            <input {...createForm.register('description')} className="form-input" />
          </div>
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              className="btn-secondary flex-1"
              onClick={() => setShowCreate(false)}
            >
              {t('common:actions.cancel')}
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="btn-primary flex-1 justify-center"
            >
              {t('common:actions.save')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Modal */}
      <Modal
        isOpen={!!editTarget}
        onClose={() => setEditTarget(null)}
        title={t('roles:edit.title', { id: editTarget?.id ?? '' })}
      >
        <form
          onSubmit={updateForm.handleSubmit((d) => {
            if (!editTarget) return;
            updateMutation.mutate({
              id: editTarget.id,
              payload: {
                name: d.name,
                description: d.description || null,
                isActive: d.isActive,
              },
            });
          })}
          className="space-y-4"
        >
          <div>
            <label className="form-label">{t('roles:create.name')}</label>
            <input {...updateForm.register('name')} className="form-input" />
          </div>
          <div>
            <label className="form-label">{t('roles:create.description')}</label>
            <input {...updateForm.register('description')} className="form-input" />
          </div>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" {...updateForm.register('isActive')} className="rounded" />
            {t('roles:edit.isActive')}
          </label>
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              className="btn-secondary flex-1"
              onClick={() => setEditTarget(null)}
            >
              {t('common:actions.cancel')}
            </button>
            <button
              type="submit"
              className="btn-primary flex-1 justify-center"
              disabled={updateMutation.isPending}
            >
              {t('common:actions.update')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm */}
      <ConfirmDialog
        isOpen={!!deleteTarget}
        title={t('roles:confirm.deleteTitle')}
        message={
          deleteTarget ? (
            <Trans
              i18nKey="roles:confirm.deleteMessage"
              values={{ name: deleteTarget.name }}
              components={{ strong: <strong /> }}
            />
          ) : null
        }
        confirmLabel={t('roles:confirm.deleteLabel')}
        danger
        isLoading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
      />
    </div>
  );
}
