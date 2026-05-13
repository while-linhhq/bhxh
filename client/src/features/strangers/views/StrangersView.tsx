import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { AlertTriangle } from 'lucide-react';
import { DataTable, type Column } from '@/components/ui/data-table';
import type { SubjectVisit } from '@/features/trace/types/trace.types';
import { getStrangers, getLongStayAlerts } from '@/features/trace/services/trace-api';

function formatDuration(v: SubjectVisit) {
  if (!v.exitedAt) return 'Đang ở đây';
  const s = (new Date(v.exitedAt).getTime() - new Date(v.enteredAt).getTime()) / 1000;
  const m = Math.floor(s / 60);
  return `${m}p ${Math.floor(s % 60)}s`;
}

export function StrangersView() {
  const today = format(new Date(), 'yyyy-MM-dd');
  const [tab, setTab] = useState<'strangers' | 'alerts'>('strangers');

  const { data: strangers = [], isLoading: loadingS } = useQuery({
    queryKey: ['strangers', today],
    queryFn: () => getStrangers(today),
    enabled: tab === 'strangers',
  });

  const { data: alerts = [], isLoading: loadingA } = useQuery({
    queryKey: ['long-stay-alerts'],
    queryFn: () => getLongStayAlerts(10),
    refetchInterval: 30_000,
    enabled: tab === 'alerts',
  });

  const COLUMNS: Column<SubjectVisit>[] = [
    { key: 'identityId', header: 'ID Đối tượng' },
    { key: 'cameraId', header: 'Camera', render: (r) => r.cameraId ?? '—' },
    { key: 'enteredAt', header: 'Thời điểm', render: (r) => format(new Date(r.enteredAt), 'HH:mm:ss') },
    { key: 'duration', header: 'Thời gian', render: (r) => formatDuration(r) },
  ];

  return (
    <div>
      <div className="page-header flex items-center gap-4">
        <AlertTriangle size={20} className="text-accent-500" />
        <h1 className="page-title">Người lạ & Cảnh báo</h1>
      </div>

      <div className="px-6">
        {/* Tabs */}
        <div className="flex gap-1 mb-5 border-b border-neutral-200">
          <button
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === 'strangers' ? 'border-primary-700 text-primary-700' : 'border-transparent text-neutral-500 hover:text-neutral-700'}`}
            onClick={() => setTab('strangers')}
          >
            Người lạ hôm nay
          </button>
          <button
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === 'alerts' ? 'border-danger-500 text-danger-600' : 'border-transparent text-neutral-500 hover:text-neutral-700'}`}
            onClick={() => setTab('alerts')}
          >
            Cảnh báo ở lâu (&gt;10 phút)
          </button>
        </div>

        <div className="card">
          <DataTable
            columns={COLUMNS}
            data={tab === 'strangers' ? strangers : alerts}
            isLoading={tab === 'strangers' ? loadingS : loadingA}
            rowKey={(r) => r.id}
            emptyMessage="Không có dữ liệu"
          />
        </div>
      </div>
    </div>
  );
}
