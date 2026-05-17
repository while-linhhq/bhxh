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
  Network,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { PATHS } from '@/router/paths';
import { useAuthStore } from '@/features/auth/store/auth-store';
import { usePublicAppTitle } from '@/features/settings';
import { LanguageSwitcher } from './language-switcher';

interface NavItem {
  to: string;
  labelKey: string;
  icon: React.ReactNode;
  roles?: string[];
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: PATHS.dashboard, labelKey: 'dashboard', icon: <LayoutDashboard size={18} /> },
  { to: PATHS.employees, labelKey: 'employees', icon: <Users size={18} /> },
  { to: PATHS.enrollmentVerify, labelKey: 'enrollmentVerify', icon: <FlaskConical size={18} />, roles: ['admin', 'manager'] },
  { to: PATHS.attendance, labelKey: 'attendance', icon: <ClockArrowUp size={18} /> },
  { to: PATHS.cameras, labelKey: 'cameras', icon: <Camera size={18} />, roles: ['admin', 'manager'], end: true },
  { to: PATHS.cameraTopology, labelKey: 'cameraTopology', icon: <Network size={18} />, roles: ['admin', 'manager'], end: true },
  { to: PATHS.traceLive, labelKey: 'traceLive', icon: <Radio size={18} />, end: true },
  { to: PATHS.trace, labelKey: 'trace', icon: <MapPinned size={18} />, end: true },
  { to: PATHS.strangers, labelKey: 'strangers', icon: <UserX size={18} /> },
  { to: PATHS.reports, labelKey: 'reports', icon: <FileBarChart2 size={18} />, roles: ['admin', 'manager'] },
  { to: PATHS.settings, labelKey: 'settings', icon: <Settings size={18} />, roles: ['admin'] },
];

export const AppSidebar: FC = () => {
  const { t } = useTranslation(['nav', 'common']);
  const { user, logout } = useAuthStore();
  const appTitle = usePublicAppTitle();

  const roleLabel = user?.role
    ? t(`common:roles.${user.role}`, { defaultValue: user.role })
    : '';

  return (
    <aside
      className="fixed left-0 top-0 h-screen flex flex-col"
      style={{ width: 'var(--sidebar-width)', background: 'rgb(27 58 92)' }}
    >
      <div className="flex items-center gap-3 px-5 py-5 border-b border-primary-600">
        <ShieldCheck size={28} className="text-accent-500 flex-shrink-0" />
        <div className="min-w-0">
          <p className="text-white font-bold text-sm leading-tight truncate">{t('common:brand.product')}</p>
          <p className="text-primary-300 text-xs truncate">{appTitle ?? t('common:brand.defaultTitle')}</p>
        </div>
      </div>

      <nav className="flex-1 py-4 px-3 space-y-0.5 overflow-y-auto scrollbar-thin">
        {NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role))).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end ?? false}
            className={({ isActive }) => cn('sidebar-link', isActive && 'active')}
          >
            {item.icon}
            <span>{t(`nav:${item.labelKey}`)}</span>
          </NavLink>
        ))}
      </nav>

      <div className="px-4 py-4 border-t border-primary-600">
        <LanguageSwitcher variant="sidebar" />
        <div className="flex items-center gap-3 mb-3">
          <div className="w-8 h-8 rounded-full bg-accent-500 flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
            {user?.username?.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-white text-sm font-medium truncate">{user?.username}</p>
            <p className="text-primary-300 text-xs truncate capitalize">{roleLabel}</p>
          </div>
        </div>
        <button
          onClick={logout}
          className="flex items-center gap-2 text-xs text-primary-300 hover:text-white transition-colors"
        >
          <LogOut size={14} /> {t('common:actions.logout')}
        </button>
      </div>
    </aside>
  );
};
