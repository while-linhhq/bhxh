import type { FC, ReactNode } from 'react';
import { AppSidebar } from '@/components/usable/app-sidebar';
import { useCameraStatsSse } from '@/features/dashboard/hooks/use-camera-stats-sse';
import { useRealtime } from '@/features/dashboard/hooks/use-realtime';

interface MainLayoutProps {
  children: ReactNode;
}

const MainLayout: FC<MainLayoutProps> = ({ children }) => {
  useRealtime();
  useCameraStatsSse();

  return (
  <div className="min-h-screen bg-neutral-50">
    <AppSidebar />
    <main
      className="min-h-screen"
      style={{ marginLeft: 'var(--sidebar-width)' }}
    >
      {children}
    </main>
  </div>
  );
};

export default MainLayout;
