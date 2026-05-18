import { Camera, ChevronRight, Link2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Camera as CameraModel } from '@/features/cameras/types/camera.types';
import { cn } from '@/utils/cn';

interface TopologyCameraSidebarProps {
  cameras: CameraModel[];
  selectedId: string | null;
  edgeCounts: Record<string, number>;
  onSelect: (id: string) => void;
}

export function TopologyCameraSidebar({
  cameras,
  selectedId,
  edgeCounts,
  onSelect,
}: TopologyCameraSidebarProps) {
  const { t } = useTranslation('cameras');

  return (
    <aside className="card flex flex-col min-h-[420px] lg:min-h-[520px]">
      <header className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
        <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
          {t('topology.cameras')}
        </p>
        <p className="text-xs text-neutral-500 mt-0.5">
          {t('topology.camerasHint', { count: cameras.length })}
        </p>
      </header>

      <ul className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
        {cameras.map((cam) => {
          const count = edgeCounts[cam.id] ?? 0;
          const selected = selectedId === cam.id;

          return (
            <li key={cam.id}>
              <button
                type="button"
                onClick={() => onSelect(cam.id)}
                className={cn(
                  'w-full text-left px-4 py-3 flex items-center gap-3 transition-colors',
                  'hover:bg-neutral-50 dark:hover:bg-neutral-900/60',
                  selected && 'bg-primary-50 dark:bg-primary-950/40 border-l-2 border-l-primary-600',
                )}
              >
                <span
                  className={cn(
                    'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                    selected ? 'bg-primary-100 text-primary-700' : 'bg-neutral-100 text-neutral-500',
                  )}
                >
                  <Camera size={16} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-neutral-900 dark:text-neutral-100 truncate">
                    {cam.name}
                  </span>
                  <span className="block text-xs text-neutral-500 truncate">{cam.id}</span>
                  {(cam.location || cam.zone) && (
                    <span className="block text-xs text-neutral-400 truncate mt-0.5">
                      {[cam.location, cam.zone].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {count > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-primary-100 px-2 py-0.5 text-xs font-medium text-primary-800">
                      <Link2 size={11} aria-hidden />
                      {count}
                    </span>
                  )}
                  <ChevronRight
                    size={16}
                    className={cn('text-neutral-400', selected && 'text-primary-600')}
                    aria-hidden
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
