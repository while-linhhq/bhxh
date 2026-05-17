import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Play, Square, MapPin, Pencil, Trash2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Trans, useTranslation } from 'react-i18next';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAuthStore } from '@/features/auth/store/auth-store';
import { canControlCameraStream, canManageCameras } from '@/utils/roles';
import type { Camera } from '../types/camera.types';
import * as api from '../services/cameras-api';

const createSchema = z.object({
  id: z.string().regex(/^[a-z0-9_-]{3,32}$/),
  name: z.string().min(2).max(64),
  rtspUrl: z.string().min(1),
  location: z.string().optional(),
  zone: z.string().optional(),
});
type CreateForm = z.infer<typeof createSchema>;

const updateSchema = z.object({
  name: z.string().min(2).max(64),
  rtspUrl: z.string().min(1),
  location: z.string().optional(),
  zone: z.string().optional(),
});
type UpdateForm = z.infer<typeof updateSchema>;

export function CameraListView() {
  const { t } = useTranslation(['cameras', 'common']);
  const dash = t('common:dash');
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.user?.role);
  const manage = canManageCameras(role);
  const controlStream = canControlCameraStream(role);

  const [showCreate, setShowCreate] = useState(false);
  const [editTarget, setEditTarget] = useState<Camera | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Camera | null>(null);

  const { data: cameras = [], isLoading } = useQuery({ queryKey: ['cameras'], queryFn: api.listCameras });

  const startMutation = useMutation({
    mutationFn: api.startCamera,
    onSuccess: () => {
      toast.success(t('cameras:toast.started'));
      qc.invalidateQueries({ queryKey: ['cameras'] });
    },
    onError: (err: Error) => toast.error(t('cameras:toast.startFailed', { message: err.message })),
  });
  const stopMutation = useMutation({
    mutationFn: api.stopCamera,
    onSuccess: () => {
      toast.success(t('cameras:toast.stopped'));
      qc.invalidateQueries({ queryKey: ['cameras'] });
    },
    onError: (err: Error) => toast.error(t('cameras:toast.stopFailed', { message: err.message })),
  });
  const createMutation = useMutation({
    mutationFn: api.createCamera,
    onSuccess: () => {
      toast.success(t('cameras:toast.created'));
      qc.invalidateQueries({ queryKey: ['cameras'] });
      setShowCreate(false);
    },
    onError: (err: Error) => toast.error(t('common:error.generic', { message: err.message })),
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: api.UpdateCameraPayload }) =>
      api.updateCamera(id, payload),
    onSuccess: () => {
      toast.success(t('cameras:toast.updated'));
      qc.invalidateQueries({ queryKey: ['cameras'] });
      setEditTarget(null);
    },
    onError: (err: Error) => toast.error(t('common:error.generic', { message: err.message })),
  });
  const deleteMutation = useMutation({
    mutationFn: async (cam: Camera) => {
      if (cam.isActive) {
        try {
          await api.stopCamera(cam.id);
        } catch {
          /* stream may already be stopped */
        }
      }
      await api.deleteCamera(cam.id);
    },
    onSuccess: () => {
      toast.success(t('cameras:toast.deleted'));
      qc.invalidateQueries({ queryKey: ['cameras'] });
      setDeleteTarget(null);
    },
    onError: (err: Error) => toast.error(t('common:error.generic', { message: err.message })),
  });

  const createForm = useForm<CreateForm>({ resolver: zodResolver(createSchema) });
  const updateForm = useForm<UpdateForm>({ resolver: zodResolver(updateSchema) });

  const openEdit = (cam: Camera) => {
    setEditTarget(cam);
    updateForm.reset({
      name: cam.name,
      rtspUrl: cam.rtspUrl,
      location: cam.location ?? '',
      zone: cam.zone ?? '',
    });
  };

  const columns: Column<Camera>[] = useMemo(
    () => [
      {
        key: 'id',
        header: t('cameras:columns.cameraId'),
        width: '140px',
        render: (r) => <code className="text-xs bg-neutral-100 px-1 py-0.5 rounded">{r.id}</code>,
      },
      { key: 'name', header: t('cameras:columns.name'), render: (r) => <span className="font-medium">{r.name}</span> },
      {
        key: 'location',
        header: t('common:table.location'),
        render: (r) =>
          r.location ? (
            <span className="flex items-center gap-1">
              <MapPin size={12} /> {r.location}
            </span>
          ) : (
            dash
          ),
      },
      { key: 'zone', header: t('cameras:columns.zone'), render: (r) => r.zone ?? dash },
      {
        key: 'isActive',
        header: t('common:table.status'),
        render: (r) => (
          <Badge variant={r.isActive ? 'active' : 'inactive'}>
            {r.isActive ? t('common:status.running') : t('common:status.off')}
          </Badge>
        ),
      },
      {
        key: 'actions',
        header: t('common:table.actions'),
        render: (r) => (
          <div className="flex gap-1">
            {controlStream && (
              <>
                <button
                  className="btn-icon text-success-600"
                  title={t('cameras:actions.start')}
                  disabled={startMutation.isPending || r.isActive}
                  onClick={() => startMutation.mutate(r.id)}
                >
                  <Play size={15} />
                </button>
                <button
                  className="btn-icon text-danger-600"
                  title={t('cameras:actions.stop')}
                  disabled={stopMutation.isPending || !r.isActive}
                  onClick={() => stopMutation.mutate(r.id)}
                >
                  <Square size={15} />
                </button>
              </>
            )}
            {manage && (
              <>
                <button className="btn-icon" title={t('common:actions.edit')} onClick={() => openEdit(r)}>
                  <Pencil size={15} />
                </button>
                <button
                  className="btn-icon text-danger-600"
                  title={t('cameras:actions.deactivate')}
                  onClick={() => setDeleteTarget(r)}
                >
                  <Trash2 size={15} />
                </button>
              </>
            )}
          </div>
        ),
      },
    ],
    [t, dash, controlStream, manage, startMutation, stopMutation],
  );

  return (
    <div>
      <div className="page-header flex items-center justify-between">
        <h1 className="page-title">{t('cameras:title')}</h1>
        {manage && (
          <button className="btn-primary btn-sm" onClick={() => { createForm.reset(); setShowCreate(true); }}>
            <Plus size={15} /> {t('cameras:add')}
          </button>
        )}
      </div>

      <div className="px-6">
        <div className="card">
          <DataTable columns={columns} data={cameras} isLoading={isLoading} rowKey={(r) => r.id} emptyMessage={t('cameras:empty')} />
        </div>
      </div>

      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title={t('cameras:create.title')}>
        <form onSubmit={createForm.handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
          <div>
            <label className="form-label">{t('cameras:create.cameraId')}</label>
            <input {...createForm.register('id')} className="form-input" placeholder={t('cameras:create.cameraIdPlaceholder')} />
            {createForm.formState.errors.id && (
              <p className="text-xs text-danger-600 mt-1">{t('cameras:create.cameraIdError')}</p>
            )}
          </div>
          <div>
            <label className="form-label">{t('cameras:create.displayName')}</label>
            <input {...createForm.register('name')} className="form-input" placeholder={t('cameras:create.displayNamePlaceholder')} />
          </div>
          <div>
            <label className="form-label">{t('cameras:create.rtspUrl')}</label>
            <input {...createForm.register('rtspUrl')} className="form-input" placeholder={t('cameras:create.rtspPlaceholder')} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">{t('common:table.location')}</label>
              <input {...createForm.register('location')} className="form-input" placeholder={t('cameras:create.locationPlaceholder')} />
            </div>
            <div>
              <label className="form-label">{t('cameras:columns.zone')}</label>
              <input {...createForm.register('zone')} className="form-input" placeholder={t('cameras:create.zonePlaceholder')} />
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" className="btn-secondary flex-1" onClick={() => setShowCreate(false)}>
              {t('common:actions.cancel')}
            </button>
            <button type="submit" className="btn-primary flex-1 justify-center" disabled={createMutation.isPending}>
              {t('common:actions.save')}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={!!editTarget}
        onClose={() => setEditTarget(null)}
        title={t('cameras:edit.title', { id: editTarget?.id ?? '' })}
      >
        <form
          onSubmit={updateForm.handleSubmit((d) => {
            if (!editTarget) return;
            updateMutation.mutate({
              id: editTarget.id,
              payload: {
                name: d.name,
                rtspUrl: d.rtspUrl,
                location: d.location || undefined,
                zone: d.zone || undefined,
              },
            });
          })}
          className="space-y-4"
        >
          <div>
            <label className="form-label">{t('cameras:edit.displayName')}</label>
            <input {...updateForm.register('name')} className="form-input" />
          </div>
          <div>
            <label className="form-label">{t('cameras:create.rtspUrl')}</label>
            <input {...updateForm.register('rtspUrl')} className="form-input" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">{t('common:table.location')}</label>
              <input {...updateForm.register('location')} className="form-input" />
            </div>
            <div>
              <label className="form-label">{t('cameras:columns.zone')}</label>
              <input {...updateForm.register('zone')} className="form-input" />
            </div>
          </div>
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

      <ConfirmDialog
        isOpen={!!deleteTarget}
        title={t('cameras:confirm.title')}
        message={
          deleteTarget ? (
            <Trans
              i18nKey="cameras:confirm.message"
              values={{ name: deleteTarget.name, id: deleteTarget.id }}
              components={{ strong: <strong /> }}
            />
          ) : null
        }
        confirmLabel={t('cameras:confirm.label')}
        danger
        isLoading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
      />
    </div>
  );
}
