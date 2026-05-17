import type { FC, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { usePublicAppTitle } from '@/features/settings';
import { ShieldCheck } from 'lucide-react';

interface AuthLayoutProps {
  children: ReactNode;
}

const AuthLayout: FC<AuthLayoutProps> = ({ children }) => {
  const { t } = useTranslation('common');
  const appTitle = usePublicAppTitle();

  return (
    <div className="min-h-screen bg-primary-700 flex items-center justify-center p-4">
      <div className="absolute inset-0 opacity-5 bg-[radial-gradient(circle_at_50%_50%,_white_1px,_transparent_1px)] bg-[size:30px_30px]" />

      <div className="relative z-10 w-full max-w-md">
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 rounded-full bg-accent-500/20 border-2 border-accent-500 flex items-center justify-center mb-4">
            <ShieldCheck size={32} className="text-accent-500" />
          </div>
          <h1 className="text-white text-2xl font-bold text-center">{appTitle ?? t('brand.authTitle')}</h1>
          <p className="text-primary-300 text-sm text-center mt-1">{t('brand.authSubtitle')}</p>
        </div>

        <div className="bg-white rounded-lg shadow-panel p-8">{children}</div>

        <p className="text-center text-primary-400 text-xs mt-6">{t('brand.footer')}</p>
      </div>
    </div>
  );
};

export default AuthLayout;
