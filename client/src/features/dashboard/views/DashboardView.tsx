import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Users, ClockArrowUp, Camera, UserX, CheckCircle, AlertTriangle } from 'lucide-react';
import { StatCard } from '@/components/ui/stat-card';
import { Badge } from '@/components/ui/badge';
import { todayAttendance } from '@/features/attendance/services/attendance-api';
import { listCameras } from '@/features/cameras/services/cameras-api';
import { listEmployees } from '@/features/employees/services/employees-api';
import { useRealtime } from '../hooks/use-realtime';
import { useDashboardStore } from '../store/dashboard-store';

export function DashboardView() {
  useRealtime();

  const { recentCheckins, strangerAlerts } = useDashboardStore();
  const today = format(new Date(), 'yyyy-MM-dd');

  const { data: todayRec } = useQuery({ queryKey: ['attendance', today], queryFn: () => todayAttendance() });
  const { data: cameras = [] } = useQuery({ queryKey: ['cameras'], queryFn: listCameras });
  const { data: employees = [] } = useQuery({ queryKey: ['employees'], queryFn: listEmployees });

  const presentCount = todayRec?.data.filter((r) => r.status === 'present').length ?? 0;
  const activeCameras = cameras.filter((c) => c.isActive).length;
  const enrolledEmployees = employees.filter((e) => e.enrollmentStatus === 'enrolled').length;

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Tổng quan hệ thống</h1>
        <p className="text-sm text-neutral-500 mt-1">{format(new Date(), 'EEEE, dd/MM/yyyy')}</p>
      </div>

      <div className="px-6">
        {/* Stats row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <StatCard
            title="Có mặt hôm nay"
            value={presentCount}
            icon={<ClockArrowUp size={22} className="text-primary-700" />}
            iconBgClass="bg-primary-100"
            subtitle={`/ ${todayRec?.data.length ?? 0} đã ghi nhận`}
          />
          <StatCard
            title="Tổng nhân viên"
            value={employees.length}
            icon={<Users size={22} className="text-success-600" />}
            iconBgClass="bg-success-500/10"
            subtitle={`${enrolledEmployees} đã đăng ký khuôn mặt`}
          />
          <StatCard
            title="Camera hoạt động"
            value={activeCameras}
            icon={<Camera size={22} className="text-accent-600" />}
            iconBgClass="bg-accent-500/10"
            subtitle={`/ ${cameras.length} camera`}
          />
          <StatCard
            title="Cảnh báo người lạ"
            value={strangerAlerts.length}
            icon={<UserX size={22} className="text-danger-600" />}
            iconBgClass="bg-danger-500/10"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Recent check-ins */}
          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-100 flex items-center gap-2">
              <CheckCircle size={16} className="text-success-600" />
              <span className="font-semibold text-sm text-neutral-800">Check-in gần đây</span>
              <span className="ml-auto text-xs text-neutral-400">Realtime</span>
            </div>
            <div className="divide-y divide-neutral-50 max-h-80 overflow-y-auto">
              {recentCheckins.length === 0 ? (
                <p className="text-center py-10 text-neutral-400 text-sm">Đang chờ sự kiện check-in…</p>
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

          {/* Stranger alerts */}
          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-100 flex items-center gap-2">
              <AlertTriangle size={16} className="text-accent-500" />
              <span className="font-semibold text-sm text-neutral-800">Cảnh báo người lạ</span>
              <span className="ml-auto text-xs text-neutral-400">Realtime</span>
            </div>
            <div className="divide-y divide-neutral-50 max-h-80 overflow-y-auto">
              {strangerAlerts.length === 0 ? (
                <p className="text-center py-10 text-neutral-400 text-sm">Không có cảnh báo nào</p>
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
                    <Badge variant="stranger">Người lạ</Badge>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
