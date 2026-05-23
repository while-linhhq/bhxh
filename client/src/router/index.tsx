import { Suspense, lazy, type FC } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';

import AuthLayout from '@/layouts/AuthLayout';
import MainLayout from '@/layouts/MainLayout';
import { FullPageSpinner } from '@/components/ui/spinner';
import { RouteErrorBoundary } from '@/components/ui/route-error-boundary';
import { useAuthStore } from '@/features/auth';
import { PATHS } from './paths';

const LoginPage = lazy(() => import('@/pages/LoginPage'));
const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const MembersPage = lazy(() => import('@/pages/MembersPage'));
const RolesRedirectPage = lazy(() => import('@/pages/RolesPage'));
const AttendancePage = lazy(() => import('@/pages/AttendancePage'));
const CamerasPage = lazy(() => import('@/pages/CamerasPage'));
const TracePage = lazy(() => import('@/pages/TracePage'));
const LivePage = lazy(() => import('@/pages/LivePage'));
const StrangersPage = lazy(() => import('@/pages/StrangersPage'));
const ReportsPage = lazy(() => import('@/pages/ReportsPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));
const EnrollmentVerificationPage = lazy(() => import('@/pages/EnrollmentVerificationPage'));
const CameraTopologyPage = lazy(() => import('@/pages/CameraTopologyPage'));

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const hydrated = useAuthStore((s) => s._hydrated);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (!hydrated) {
    return <FullPageSpinner />;
  }
  if (!isAuthenticated()) {
    return <Navigate to={PATHS.login} replace />;
  }
  return <MainLayout>{children}</MainLayout>;
}

const AppRouter: FC = () => {
  const location = useLocation();
  return (
    <RouteErrorBoundary key={location.pathname}>
      <Suspense fallback={<FullPageSpinner />}>
        <Routes>
          <Route path={PATHS.login} element={<AuthLayout><LoginPage /></AuthLayout>} />
          <Route path="/" element={<Navigate to={PATHS.dashboard} replace />} />

          <Route path={PATHS.dashboard} element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
          <Route path={PATHS.members} element={<ProtectedRoute><MembersPage /></ProtectedRoute>} />
          <Route
            path="/roles"
            element={<ProtectedRoute><RolesRedirectPage /></ProtectedRoute>}
          />
          <Route path={PATHS.attendance} element={<ProtectedRoute><AttendancePage /></ProtectedRoute>} />
          <Route path={PATHS.cameras} element={<ProtectedRoute><CamerasPage /></ProtectedRoute>} />
          <Route path={PATHS.cameraTopology} element={<ProtectedRoute><CameraTopologyPage /></ProtectedRoute>} />
          <Route path={PATHS.live} element={<ProtectedRoute><LivePage /></ProtectedRoute>} />
          <Route path="/trace/live" element={<Navigate to={PATHS.live} replace />} />
          <Route path={PATHS.trace} element={<ProtectedRoute><TracePage /></ProtectedRoute>} />
          <Route path={PATHS.strangers} element={<ProtectedRoute><StrangersPage /></ProtectedRoute>} />
          <Route path={PATHS.reports} element={<ProtectedRoute><ReportsPage /></ProtectedRoute>} />
          <Route path={PATHS.settings} element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
          <Route path={PATHS.enrollmentVerify} element={<ProtectedRoute><EnrollmentVerificationPage /></ProtectedRoute>} />

          <Route path="*" element={<Navigate to={PATHS.dashboard} replace />} />
        </Routes>
      </Suspense>
    </RouteErrorBoundary>
  );
};

export default AppRouter;
