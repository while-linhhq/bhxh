import { useQuery } from '@tanstack/react-query';
import { format, formatDistanceToNow } from 'date-fns';
import { vi } from 'date-fns/locale';
import { Camera, MapPin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';
import { getLiveView } from '../services/trace-api';

export function LiveView() {
  const { data, isLoading, dataUpdatedAt } = useQuery({
    queryKey: ['trace-live'],
    queryFn: getLiveView,
    refetchInterval: 10_000,
  });

  const active = Array.isArray(data) ? data : [];

  if (isLoading) return <div className="flex justify-center py-20"><Spinner size="lg" /></div>;

  const grouped = active.reduce<Record<string, typeof active>>((acc, v) => {
    const key = v.cameraId ?? 'unknown';
    if (!acc[key]) acc[key] = [];
    acc[key].push(v);
    return acc;
  }, {});

  return (
    <div>
      <div className="page-header flex items-center justify-between">
        <h1 className="page-title">Truy vết — Đang hiện diện</h1>
        <span className="text-xs text-neutral-400">
          Cập nhật: {dataUpdatedAt ? format(dataUpdatedAt, 'HH:mm:ss') : '—'} · Tự động làm mới 10s
        </span>
      </div>

      <div className="px-6 space-y-5">
        {Object.entries(grouped).map(([cameraId, visits]) => (
          <div key={cameraId} className="card overflow-hidden">
            <div className="px-4 py-3 bg-primary-700 flex items-center gap-2">
              <Camera size={16} className="text-accent-500" />
              <span className="text-sm font-semibold text-white">{cameraId}</span>
              <span className="ml-auto text-primary-300 text-xs">{visits.length} người</span>
            </div>
            <div className="divide-y divide-neutral-100">
              {visits.map((v) => (
                <div key={v.id} className="flex items-center gap-4 px-4 py-3">
                  <div className="w-10 h-10 rounded-full bg-neutral-200 flex items-center justify-center text-xl flex-shrink-0">
                    {v.identityType === 'employee' ? '👤' : '❓'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-sm text-neutral-800 truncate">
                      {v.employee?.fullName ?? v.identityId ?? v.globalTrackId}
                    </p>
                    <p className="text-xs text-neutral-400">
                      Vào lúc {format(new Date(v.enteredAt), 'HH:mm:ss')} ·{' '}
                      {formatDistanceToNow(new Date(v.enteredAt), { addSuffix: true, locale: vi })}
                    </p>
                    {v.cameFromCamera && (
                      <p className="text-xs text-neutral-400 flex items-center gap-1">
                        <MapPin size={10} /> từ {v.cameFromCamera}
                      </p>
                    )}
                  </div>
                  <Badge variant={v.identityType === 'employee' ? 'enrolled' : v.identityType === 'stranger' ? 'stranger' : 'pending'}>
                    {v.identityType === 'employee' ? 'Nhân viên' : v.identityType === 'stranger' ? 'Người lạ' : 'Chưa xác định'}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        ))}

        {Object.keys(grouped).length === 0 && (
          <div className="card p-20 text-center text-neutral-400">
            Không có ai đang hiện diện trong hệ thống
          </div>
        )}
      </div>
    </div>
  );
}
