import type { FC, ReactNode } from 'react';
import { AppSidebar } from '@/components/usable/app-sidebar';

interface MainLayoutProps {
  children: ReactNode;
}

const MainLayout: FC<MainLayoutProps> = ({ children }) => (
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

export default MainLayout;
