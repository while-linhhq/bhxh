import { ArrowRight, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Camera } from '@/features/cameras/types/camera.types';
import { cn } from '@/utils/cn';

export interface EdgeRow {
  neighborId: string;
  minSec: number;
  maxSec: number;
}

interface TopologyEdgeListProps {
  sourceCamId: string;
  sourceCamera: Camera;
  camerasById: Map<string, Camera>;
  allCameraIds: string[];
  edges: EdgeRow[];
  readonly: boolean;
  onChange: (edges: EdgeRow[]) => void;
}

function cameraLabel(cam: Camera | undefined, id: string) {
  if (!cam) return id;
  return `${cam.name} (${id})`;
}

export function TopologyEdgeList({
  sourceCamId,
  sourceCamera,
  camerasById,
  allCameraIds,
  edges,
  readonly,
  onChange,
}: TopologyEdgeListProps) {
  const { t } = useTranslation('cameras');

  const usedIds = new Set([sourceCamId, ...edges.map((e) => e.neighborId)]);
  const available = allCameraIds.filter((id) => !usedIds.has(id));

  function addEdge() {
    if (available.length === 0) return;
    onChange([...edges, { neighborId: available[0], minSec: 5, maxSec: 60 }]);
  }

  function removeEdge(idx: number) {
    onChange(edges.filter((_, i) => i !== idx));
  }

  function updateEdge(idx: number, patch: Partial<EdgeRow>) {
    onChange(edges.map((e, i) => (i === idx ? { ...e, ...patch } : e)));
  }

  if (allCameraIds.length < 2) {
    return (
      <div className="rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-6 py-10 text-center dark:border-neutral-700 dark:bg-neutral-900/40">
        <p className="text-sm text-neutral-600">{t('topology.needMoreCameras')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {edges.length === 0 ? (
        <div className="rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-6 py-10 text-center dark:border-neutral-700 dark:bg-neutral-900/40">
          <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
            {t('topology.emptyTitle')}
          </p>
          <p className="text-sm text-neutral-500 mt-1 max-w-md mx-auto">{t('topology.emptyDesc')}</p>
          {!readonly && available.length > 0 && (
            <button type="button" onClick={addEdge} className="btn-primary btn-sm mt-4 inline-flex items-center gap-1.5">
              <Plus size={14} aria-hidden />
              {t('topology.addEdge')}
            </button>
          )}
        </div>
      ) : (
        <ul className="space-y-3">
          {edges.map((edge, idx) => {
            const neighbor = camerasById.get(edge.neighborId);
            const invalid = edge.maxSec <= edge.minSec;
            const neighborOptions = [
              edge.neighborId,
              ...available.filter((id) => id !== edge.neighborId),
            ];

            return (
              <li
                key={`${edge.neighborId}-${idx}`}
                className={cn(
                  'rounded-lg border bg-white p-4 shadow-sm dark:bg-neutral-950',
                  invalid ? 'border-destructive/50' : 'border-neutral-200 dark:border-neutral-800',
                )}
              >
                <div className="flex flex-wrap items-center gap-2 mb-4 text-sm">
                  <span className="font-medium text-neutral-900 dark:text-neutral-100 truncate max-w-[40%]">
                    {sourceCamera.name}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600 dark:bg-neutral-800">
                    <ArrowRight size={12} aria-hidden />
                    {t('topology.routeLabel')}
                  </span>
                  <span className="font-medium text-primary-700 dark:text-primary-400 truncate max-w-[40%]">
                    {neighbor?.name ?? edge.neighborId}
                  </span>
                </div>

                <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
                  <div>
                    <label className="form-label" htmlFor={`neighbor-${idx}`}>
                      {t('topology.targetCamera')}
                    </label>
                    {readonly ? (
                      <p className="text-sm text-neutral-800 dark:text-neutral-200">
                        {cameraLabel(neighbor, edge.neighborId)}
                      </p>
                    ) : (
                      <select
                        id={`neighbor-${idx}`}
                        className="form-input w-full"
                        value={edge.neighborId}
                        onChange={(e) => {
                          const newId = e.target.value;
                          if (!edges.some((r, i) => i !== idx && r.neighborId === newId)) {
                            updateEdge(idx, { neighborId: newId });
                          }
                        }}
                      >
                        {neighborOptions.map((id) => (
                          <option key={id} value={id}>
                            {cameraLabel(camerasById.get(id), id)}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="sm:w-28">
                    <label className="form-label" htmlFor={`min-${idx}`}>
                      {t('topology.minSec')}
                    </label>
                    <input
                      id={`min-${idx}`}
                      type="number"
                      min={0}
                      max={3600}
                      disabled={readonly}
                      className="form-input w-full"
                      value={edge.minSec}
                      onChange={(e) => updateEdge(idx, { minSec: Math.max(0, Number(e.target.value)) })}
                    />
                  </div>

                  <div className="sm:w-28">
                    <label className="form-label" htmlFor={`max-${idx}`}>
                      {t('topology.maxSec')}
                    </label>
                    <input
                      id={`max-${idx}`}
                      type="number"
                      min={1}
                      max={3600}
                      disabled={readonly}
                      className={cn('form-input w-full', invalid && 'border-destructive')}
                      value={edge.maxSec}
                      onChange={(e) => updateEdge(idx, { maxSec: Math.max(1, Number(e.target.value)) })}
                      aria-invalid={invalid}
                    />
                  </div>

                  {!readonly && (
                    <div className="flex sm:justify-end sm:pb-0.5">
                      <button
                        type="button"
                        onClick={() => removeEdge(idx)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-200 text-neutral-500 hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive dark:border-neutral-700"
                        aria-label={t('topology.removeEdge')}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  )}
                </div>

                {invalid && (
                  <p className="mt-2 text-xs text-destructive" role="alert">
                    {t('topology.maxSecError')}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!readonly && edges.length > 0 && available.length > 0 && (
        <button
          type="button"
          onClick={addEdge}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-700 hover:text-primary-800"
        >
          <Plus size={16} aria-hidden />
          {t('topology.addEdge')}
        </button>
      )}
    </div>
  );
}
