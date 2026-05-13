import { Navigate } from 'react-router-dom';

import { useAuthStore } from '@/features/auth';
import { SettingsView } from '@/features/settings';
import { PATHS } from '@/router/paths';

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  if (user?.role !== 'admin') {
    return <Navigate to={PATHS.dashboard} replace />;
  }
  return <SettingsView />;
}
