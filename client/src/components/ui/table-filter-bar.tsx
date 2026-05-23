import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface TableFilterBarProps {
  children: ReactNode;
  className?: string;
}

export function TableFilterBar({ children, className }: TableFilterBarProps) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-end gap-3 px-4 py-3 border-b border-neutral-100 bg-neutral-50/60',
        className,
      )}
      data-testid="table-filter-bar"
    >
      {children}
    </div>
  );
}

export interface FilterFieldProps {
  label: string;
  children: ReactNode;
  className?: string;
}

export function FilterField({ label, children, className }: FilterFieldProps) {
  return (
    <div className={cn('min-w-[8rem] flex-1 max-w-[14rem]', className)}>
      <label className="form-label text-xs mb-1 block">{label}</label>
      {children}
    </div>
  );
}
