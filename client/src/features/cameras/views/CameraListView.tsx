import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Play, Square, MapPin } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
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

export function CameraListView() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);

  const { data: cameras = [], isLoading } = useQuery({ queryKey: ['cameras'], queryFn: api.listCameras });

  const startMutation = useMutation({ mutationFn: api.startCamera, onSuccess: () => qc.invalidateQueries({ queryKey: ['cameras'] }) });
  const stopMutation = useMutation({ mutationFn: api.stopCamera, onSuccess: () => qc.invalidateQueries({ queryKey: ['cameras'] }) });
  const createMutation = useMutation({ mutationFn: api.createCamera, onSuccess: () => { qc.invalidateQueries({ queryKey: ['cameras'] }); setShowCreate(false); } });

  const { register, handleSubmit, reset, formState: { errors } } = useForm<CreateForm>({ resolver: zodResolver(createSchema) });

  const COLUMNS: Column<Camera>[] = [
    { key: 'id', header: 'ID Camera', width: '140px', render: (r) => <code className="text-xs bg-neutral-100 px-1 py-0.5 rounded">{r.id}</code> },
    { key: 'name', header: 'Tên camera', render: (r) => <span className="font-medium">{r.name}</span> },
    {
      key: 'location', header: 'Vị trí',
      render: (r) => r.location ? <span className="flex items-center gap-1"><MapPin size={12} /> {r.location}</span> : '—',
    },
    { key: 'zone', header: 'Khu vực', render: (r) => r.zone ?? '—' },
    { key: 'isActive', header: 'Trạng thái', render: (r) => <Badge variant={r.isActive ? 'active' : 'inactive'}>{r.isActive ? 'Đang chạy' : 'Tắt'}</Badge> },
    {
      key: 'actions', header: 'Thao tác',
      render: (r) => (
        <div className="flex gap-1">
          <button
            className="btn-icon text-success-600"
            title="Bật camera"
            disabled={startMutation.isPending}
            onClick={() => startMutation.mutate(r.id)}
          >
            <Play size={15} />
          </button>
          <button
            className="btn-icon text-danger-600"
            title="Tắt camera"
            disabled={stopMutation.isPending}
            onClick={() => stopMutation.mutate(r.id)}
          >
            <Square size={15} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="page-header flex items-center justify-between">
        <h1 className="page-title">Quản lý camera</h1>
        <button className="btn-primary btn-sm" onClick={() => { reset(); setShowCreate(true); }}>
          <Plus size={15} /> Thêm camera
        </button>
      </div>

      <div className="px-6">
        <div className="card">
          <DataTable columns={COLUMNS} data={cameras} isLoading={isLoading} rowKey={(r) => r.id} emptyMessage="Chưa có camera nào" />
        </div>
      </div>

      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="Thêm camera mới">
        <form onSubmit={handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
          <div>
            <label className="form-label">ID Camera *</label>
            <input {...register('id')} className="form-input" placeholder="vd: cam_entrance" />
            {errors.id && <p className="text-xs text-danger-600 mt-1">ID phải là chữ thường, số, _ hoặc - (3-32 ký tự)</p>}
          </div>
          <div>
            <label className="form-label">Tên hiển thị *</label>
            <input {...register('name')} className="form-input" placeholder="Camera cổng chính" />
          </div>
          <div>
            <label className="form-label">RTSP URL *</label>
            <input {...register('rtspUrl')} className="form-input" placeholder="rtsp://..." />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="form-label">Vị trí</label>
              <input {...register('location')} className="form-input" placeholder="Tầng 1, cổng A" />
            </div>
            <div>
              <label className="form-label">Khu vực</label>
              <input {...register('zone')} className="form-input" placeholder="entrance, office…" />
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" className="btn-secondary flex-1" onClick={() => setShowCreate(false)}>Hủy</button>
            <button type="submit" className="btn-primary flex-1 justify-center">Lưu</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
