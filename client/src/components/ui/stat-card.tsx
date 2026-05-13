import type { FC, ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface StatCardProps {
  title: string;
  value: string | number;
  icon: ReactNode;
  iconBgClass?: string;
  subtitle?: string;
  trend?: { value: number; label: string };
  className?: string;
}

export const StatCard: FC<StatCardProps> = ({ title, value, icon, iconBgClass = 'bg-primary-100', subtitle, trend, className }) => (
  <div className={cn('stat-card', className)}>
    <div className={cn('stat-icon', iconBgClass)}>
      {icon}
    </div>
    <div className="min-w-0 flex-1">
      <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 truncate">{title}</p>
      <p className="text-2xl font-bold text-neutral-900 mt-0.5">{value}</p>
      {subtitle && <p className="text-xs text-neutral-400 mt-0.5">{subtitle}</p>}
      {trend && (
        <p className={cn('text-xs font-medium mt-1', trend.value >= 0 ? 'text-success-600' : 'text-danger-600')}>
          {trend.value >= 0 ? '+' : ''}{trend.value}% {trend.label}
        </p>
      )}
    </div>
  </div>
);
