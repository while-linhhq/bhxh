import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { Users, ClockArrowUp, Camera as CameraIcon, UserX, CheckCircle, AlertTriangle, Play } from 'lucide-react';
import { StatCard } from '@/components/ui/stat-card';
import { Badge } from '@/components/ui/badge';
import { DataTable, type Column } from '@/components/ui/data-table';
import { useDateFnsLocale } from '@/hooks/use-date-fns-locale';
import { todayAttendance } from '@/features/attendance/services/attendance-api';
import type { AttendanceRecord } from '@/features/attendance/types/attendance.types';
import { listCameras } from '@/features/cameras/services/cameras-api';
import type { Camera } from '@/features/cameras/types/camera.types';
import { listEmployees } from '@/features/employees/services/employees-api';
import type { Employee } from '@/features/employees/types/employee.types';
import { asArray } from '@/utils/as-array';
import { useAuthStore } from '@/features/auth/store/auth-store';
import { canControlCameraStream } from '@/utils/roles';
import { useDashboardStore } from '../store/dashboard-store';
import { DashboardCharts } from '../components/DashboardCharts';
import { CameraDebugPreviewModal } from '../components/camera-debug-preview-modal';

function formatFps(value: number | undefined, show: boolean, dash: string): string {
  if (!show) return dash;
  if (value === undefined || Number.isNaN(value)) return dash;
  return value.toFixed(1);
}

type CameraRow = Camera & {
  captureFps?: number;
  inferenceFps?: number;
  pipelineAlive: boolean;
};

export function DashboardView() {
  const { t } = useTranslation(['dashboard', 'common']);
  const dateFnsLocale = useDateFnsLocale();
  const dash = t('common:dash');
  const role = useAuthStore((s) => s.user?.role);
  const controlStream = canControlCameraStream(role);
  const [previewCamera, setPreviewCamera] = useState<Camera | null>(null);
  const { recentCheckins, strangerAlerts, cameraStats } = useDashboardStore();
  const today = format(new Date(), 'yyyy-MM-dd');

  const { data: todayRec } = useQuery({
    queryKey: ['attendance', 'today', today],
    queryFn: () => todayAttendance(),
  });
  const { data: cameras = [], isLoading: camerasLoading } = useQuery({
    queryKey: ['cameras'],
    queryFn: listCameras,
  });
  const cameraList = asArray<Camera>(cameras);
  const { data: employees = [] } = useQuery({ queryKey: ['employees'], queryFn: listEmployees });
  const employeeList = asArray<Employee>(employees);

  const todayRows = useMemo(
    () => asArray<AttendanceRecord>(todayRec?.data),
    [todayRec],
  );
  const presentCount = todayRows.filter((r) => r.status !== 'absent').length;
  const activeCameras = cameraList.filter((c) => c.isActive).length;
  const enrolledEmployees = employeeList.filter((e) => e.enrollmentStatus === 'enrolled').length;

  const cameraRows: CameraRow[] = useMemo(
    () =>
      cameraList.map((cam) => {
        const stat = cameraStats[cam.id];
        return {
          ...cam,
          captureFps: stat?.captureFps,
          inferenceFps: stat?.inferenceFps,
          pipelineAlive: stat?.alive ?? false,
        };
      }),
    [cameraList, cameraStats],
  );

  const cameraColumns: Column<CameraRow>[] = useMemo(
    () => [
      { key: 'id', header: t('common:table.code'), width: '90px' },
      { key: 'name', header: t('dashboard:cameraFps.name') },
      {
        key: 'location',
        header: t('common:table.location'),
        render: (r) => r.location ?? r.zone ?? dash,
      },
      {
        key: 'isActive',
        header: t('common:table.status'),
        render: (r) => (
          <Badge variant={r.isActive ? 'enrolled' : 'absent'}>
            {r.isActive ? t('common:status.running') : t('common:status.stopped')}
          </Badge>
        ),
      },
      {
        key: 'captureFps',
        header: t('dashboard:cameraFps.captureFps'),
        render: (r) => (
          <span className="font-mono text-sm tabular-nums">
            {formatFps(r.captureFps, r.isActive, dash)}
          </span>
        ),
      },
      {
        key: 'inferenceFps',
        header: t('dashboard:cameraFps.inferenceFps'),
        render: (r) => (
          <span className="font-mono text-sm tabular-nums">
            {formatFps(r.inferenceFps, r.isActive, dash)}
          </span>
        ),
      },
      ...(controlStream
        ? [
            {
              key: 'preview',
              header: t('common:table.actions'),
              width: '72px',
              render: (r: CameraRow) => (
                <button
                  type="button"
                  className="btn-icon text-primary-700"
                  title={t('dashboard:debugPreview.play')}
                  aria-label={t('dashboard:debugPreview.play')}
                  onClick={() => setPreviewCamera(r)}
                >
                  <Play size={16} aria-hidden />
                </button>
              ),
            } satisfies Column<CameraRow>,
          ]
        : []),
    ],
    [t, dash, controlStream],
  );

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">{t('dashboard:title')}</h1>
        <p className="text-sm text-neutral-500 mt-1">
          {format(new Date(), 'EEEE, dd/MM/yyyy', { locale: dateFnsLocale })}
        </p>
      </div>

      <div className="px-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <StatCard
            title={t('dashboard:stats.presentToday')}
            value={presentCount}
            icon={<ClockArrowUp size={22} className="text-primary-700" />}
            iconBgClass="bg-primary-100"
            subtitle={t('dashboard:stats.recorded', { count: todayRows.length })}
          />
          <StatCard
            title={t('dashboard:stats.totalEmployees')}
            value={employeeList.length}
            icon={<Users size={22} className="text-success-600" />}
            iconBgClass="bg-success-500/10"
            subtitle={t('dashboard:stats.faceEnrolled', { count: enrolledEmployees })}
          />
          <StatCard
            title={t('dashboard:stats.activeCameras')}
            value={activeCameras}
            icon={<CameraIcon size={22} className="text-accent-600" />}
            iconBgClass="bg-accent-500/10"
            subtitle={t('dashboard:stats.cameraCount', { count: cameraList.length })}
          />
          <StatCard
            title={t('dashboard:stats.strangerAlerts')}
            value={strangerAlerts.length}
            icon={<UserX size={22} className="text-danger-600" />}
            iconBgClass="bg-danger-500/10"
          />
        </div>

        <DashboardCharts />

        <div className="card overflow-hidden mb-6">
          <div className="px-4 py-3 border-b border-neutral-100 flex items-center gap-2">
            <CameraIcon size={16} className="text-accent-600" />
            <span className="font-semibold text-sm text-neutral-800">{t('dashboard:cameraFps.title')}</span>
            <span className="ml-auto text-xs text-neutral-400">{t('common:table.realtime')}</span>
          </div>
          <DataTable
            columns={cameraColumns}
            data={cameraRows}
            isLoading={camerasLoading}
            rowKey={(r) => r.id}
            emptyMessage={t('dashboard:cameraFps.empty')}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-100 flex items-center gap-2">
              <CheckCircle size={16} className="text-success-600" />
              <span className="font-semibold text-sm text-neutral-800">{t('dashboard:recentCheckins.title')}</span>
              <span className="ml-auto text-xs text-neutral-400">{t('common:table.realtime')}</span>
            </div>
            <div className="divide-y divide-neutral-50 max-h-80 overflow-y-auto">
              {recentCheckins.length === 0 ? (
                <p className="text-center py-10 text-neutral-400 text-sm">{t('dashboard:recentCheckins.waiting')}</p>
              ) : (
                recentCheckins.map((ev, i) => (
                  <div key={i} className="flex items-center gap-3 px-4 py-3">
                    <div className="w-8 h-8 rounded-full bg-primary-100 flex items-center justify-center text-primary-700 font-bold text-sm flex-shrink-0">
                      {ev.employeeId?.charAt(0)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-sm text-neutral-800">{ev.employeeId}</p>
                      <p className="text-xs text-neutral-400">{ev.cameraId} · {format(ev.timestamp * 1000, 'HH:mm:ss')}</p>
                    </div>
                    <Badge variant="enrolled">{Math.round(ev.confidence * 100)}%</Badge>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-100 flex items-center gap-2">
              <AlertTriangle size={16} className="text-accent-500" />
              <span className="font-semibold text-sm text-neutral-800">{t('dashboard:strangerPanel.title')}</span>
              <span className="ml-auto text-xs text-neutral-400">{t('common:table.realtime')}</span>
            </div>
            <div className="divide-y divide-neutral-50 max-h-80 overflow-y-auto">
              {strangerAlerts.length === 0 ? (
                <p className="text-center py-10 text-neutral-400 text-sm">{t('dashboard:strangerPanel.empty')}</p>
              ) : (
                strangerAlerts.map((alert, i) => (
                  <div key={i} className="flex items-center gap-3 px-4 py-3">
                    <div className="w-8 h-8 rounded-full bg-accent-500/20 flex items-center justify-center text-accent-700 font-bold text-sm flex-shrink-0">
                      ?
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-sm text-neutral-800">{alert.strangerId}</p>
                      <p className="text-xs text-neutral-400">{alert.cameraId} · {format(alert.timestamp * 1000, 'HH:mm:ss')}</p>
                    </div>
                    <Badge variant="stranger">{t('common:status.stranger')}</Badge>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <CameraDebugPreviewModal
          camera={previewCamera}
          open={previewCamera !== null}
          onClose={() => setPreviewCamera(null)}
        />
      </div>
    </div>
  );
}
