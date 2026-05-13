import type { FC } from 'react';
import { cn } from '@/lib/utils';

type BadgeVariant = 'present' | 'late' | 'absent' | 'stranger' | 'enrolled' | 'pending' | 'failed' | 'active' | 'inactive';

interface BadgeProps {
  variant: BadgeVariant;
  children: React.ReactNode;
  className?: string;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  present:  'bg-success-500/10 text-green-700',
  late:     'bg-warning-500/10 text-amber-700',
  absent:   'bg-danger-500/10 text-red-700',
  stranger: 'bg-accent-500/15 text-amber-800',
  enrolled: 'bg-primary-100 text-primary-700',
  pending:  'bg-neutral-100 text-neutral-600',
  failed:   'bg-danger-500/10 text-red-700',
  active:   'bg-success-500/10 text-green-700',
  inactive: 'bg-neutral-100 text-neutral-500',
};

export const Badge: FC<BadgeProps> = ({ variant, children, className }) => (
  <span className={cn('inline-flex items-center px-2 py-0.5 rounded text-xs font-medium', VARIANT_CLASSES[variant], className)}>
    {children}
  </span>
);
