import type { FC } from 'react';
import { cn } from '@/lib/utils';

interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const Spinner: FC<SpinnerProps> = ({ size = 'md', className }) => {
  const sizeClass = { sm: 'w-4 h-4', md: 'w-6 h-6', lg: 'w-10 h-10' }[size];
  return (
    <div className={cn('animate-spin rounded-full border-2 border-neutral-300 border-t-primary-700', sizeClass, className)} />
  );
};

export const FullPageSpinner: FC = () => (
  <div className="fixed inset-0 flex items-center justify-center bg-white/80 z-50">
    <Spinner size="lg" />
  </div>
);
