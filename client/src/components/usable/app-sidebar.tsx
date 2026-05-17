import type { FC } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  ClockArrowUp,
  Camera,
  MapPinned,
  Radio,
  UserX,
  FileBarChart2,
  LogOut,
  Settings,
  ShieldCheck,
  FlaskConical,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PATHS } from '@/router/paths';
import { useAuthStore } from '@/features/auth/store/auth-store';
import { usePublicAppTitle } from '@/features/settings';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  roles?: string[];
  /** Exact path match — required for /trace so it does not stay active on /trace/live */
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: PATHS.dashboard, label: 'Tổng quan', icon: <LayoutDashboard size={18} /> },
  { to: PATHS.employees, label: 'Nhân viên', icon: <Users size={18} /> },
  { to: PATHS.enrollmentVerify, label: 'Kiểm tra đăng ký', icon: <FlaskConical size={18} />, roles: ['admin', 'manager'] },
  { to: PATHS.attendance, label: 'Chấm công', icon: <ClockArrowUp size={18} /> },
  { to: PATHS.cameras, label: 'Camera', icon: <Camera size={18} />, roles: ['admin', 'manager'] },
  { to: PATHS.traceLive, label: 'Đang hiện diện', icon: <Radio size={18} />, end: true },
  { to: PATHS.trace, label: 'Tra cứu hành trình', icon: <MapPinned size={18} />, end: true },
  { to: PATHS.strangers, label: 'Người lạ', icon: <UserX size={18} /> },
  { to: PATHS.reports, label: 'Báo cáo', icon: <FileBarChart2 size={18} />, roles: ['admin', 'manager'] },
  { to: PATHS.settings, label: 'Cấu hình', icon: <Settings size={18} />, roles: ['admin'] },
];

export const AppSidebar: FC = () => {
  const { user, logout } = useAuthStore();
  const appTitle = usePublicAppTitle();

  return (
    <aside
      className="fixed left-0 top-0 h-screen flex flex-col"
      style={{ width: 'var(--sidebar-width)', background: 'rgb(27 58 92)' }}
    >
      {/* Brand */}
      <div className="flex items-center gap-3 px-5 py-5 border-b border-primary-600">
        <ShieldCheck size={28} className="text-accent-500 flex-shrink-0" />
        <div className="min-w-0">
          <p className="text-white font-bold text-sm leading-tight truncate">BHXH Camera</p>
          <p className="text-primary-300 text-xs truncate">{appTitle ?? 'Hệ thống Chấm Công'}</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 py-4 px-3 space-y-0.5 overflow-y-auto scrollbar-thin">
        {NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role))).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end ?? false}
            className={({ isActive }) => cn('sidebar-link', isActive && 'active')}
          >
            {item.icon}
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {/* User */}
      <div className="px-4 py-4 border-t border-primary-600">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-8 h-8 rounded-full bg-accent-500 flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
            {user?.username?.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-white text-sm font-medium truncate">{user?.username}</p>
            <p className="text-primary-300 text-xs truncate capitalize">{user?.role}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="flex items-center gap-2 text-xs text-primary-300 hover:text-white transition-colors"
        >
          <LogOut size={14} /> Đăng xuất
        </button>
      </div>
    </aside>
  );
};
