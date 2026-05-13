import { Suspense, lazy, type FC } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';

import AuthLayout from '@/layouts/AuthLayout';
import MainLayout from '@/layouts/MainLayout';
import { FullPageSpinner } from '@/components/ui/spinner';
import { useAuthStore } from '@/features/auth';
import { PATHS } from './paths';

const LoginPage = lazy(() => import('@/pages/LoginPage'));
const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const EmployeesPage = lazy(() => import('@/pages/EmployeesPage'));
const AttendancePage = lazy(() => import('@/pages/AttendancePage'));
const CamerasPage = lazy(() => import('@/pages/CamerasPage'));
const TracePage = lazy(() => import('@/pages/TracePage'));
const LivePage = lazy(() => import('@/pages/LivePage'));
const StrangersPage = lazy(() => import('@/pages/StrangersPage'));
const ReportsPage = lazy(() => import('@/pages/ReportsPage'));

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuthStore();
  if (!isAuthenticated()) return <Navigate to={PATHS.login} replace />;
  return <MainLayout>{children}</MainLayout>;
}

const AppRouter: FC = () => (
  <Suspense fallback={<FullPageSpinner />}>
    <Routes>
      <Route path={PATHS.login} element={<AuthLayout><LoginPage /></AuthLayout>} />
      <Route path="/" element={<Navigate to={PATHS.dashboard} replace />} />

      <Route path={PATHS.dashboard} element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
      <Route path={PATHS.employees} element={<ProtectedRoute><EmployeesPage /></ProtectedRoute>} />
      <Route path={PATHS.attendance} element={<ProtectedRoute><AttendancePage /></ProtectedRoute>} />
      <Route path={PATHS.cameras} element={<ProtectedRoute><CamerasPage /></ProtectedRoute>} />
      <Route path={PATHS.trace} element={<ProtectedRoute><TracePage /></ProtectedRoute>} />
      <Route path={PATHS.traceLive} element={<ProtectedRoute><LivePage /></ProtectedRoute>} />
      <Route path={PATHS.strangers} element={<ProtectedRoute><StrangersPage /></ProtectedRoute>} />
      <Route path={PATHS.reports} element={<ProtectedRoute><ReportsPage /></ProtectedRoute>} />

      <Route path="*" element={<Navigate to={PATHS.dashboard} replace />} />
    </Routes>
  </Suspense>
);

export default AppRouter;
