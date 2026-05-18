import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Info, Link2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { useAuthStore } from '@/features/auth/store/auth-store';
import { canManageCameras } from '@/utils/roles';
import * as camerasApi from '@/features/cameras/services/cameras-api';
import type { CameraTopology, TransitConfig } from '../types/camera-topology.types';
import * as api from '../services/camera-topology-api';
import { TopologyCameraSidebar } from '../components/topology-camera-sidebar';
import { TopologyEdgeList, type EdgeRow } from '../components/topology-edge-list';

function topologyToEdgeMap(topo: CameraTopology): Record<string, EdgeRow[]> {
  const map: Record<string, EdgeRow[]> = {};
  for (const [src, neighbors] of Object.entries(topo)) {
    map[src] = Object.entries(neighbors).map(([neighborId, cfg]) => ({
      neighborId,
      minSec: cfg.min_transit_sec,
      maxSec: cfg.max_transit_sec,
    }));
  }
  return map;
}

function edgeMapToTopology(
  allCameraIds: string[],
  edgeMap: Record<string, EdgeRow[]>,
): CameraTopology {
  const topo: CameraTopology = {};
  for (const camId of allCameraIds) {
    const edges = edgeMap[camId] ?? [];
    if (edges.length === 0) continue;
    const neighbors: Record<string, TransitConfig> = {};
    for (const e of edges) {
      if (e.neighborId && e.neighborId !== camId) {
        neighbors[e.neighborId] = {
          min_transit_sec: e.minSec,
          max_transit_sec: Math.max(e.maxSec, e.minSec + 1),
        };
      }
    }
    if (Object.keys(neighbors).length > 0) {
      topo[camId] = neighbors;
    }
  }
  return topo;
}

function countTotalLinks(edgeMap: Record<string, EdgeRow[]>) {
  return Object.values(edgeMap).reduce((sum, edges) => sum + edges.length, 0);
}

export function CameraTopologyView() {
  const { t } = useTranslation(['cameras', 'common']);
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.user?.role);
  const canEdit = canManageCameras(role);

  const [selectedCam, setSelectedCam] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [edgeMap, setEdgeMap] = useState<Record<string, EdgeRow[]>>({});
  const [initialized, setInitialized] = useState(false);

  const { data: cameras = [], isLoading: camsLoading } = useQuery({
    queryKey: ['cameras'],
    queryFn: camerasApi.listCameras,
  });

  const cameraIds = cameras.map((c) => c.id);
  const camerasById = useMemo(() => new Map(cameras.map((c) => [c.id, c])), [cameras]);

  const { data: topology } = useQuery({
    queryKey: ['camera-topology'],
    queryFn: api.getTopology,
    enabled: cameras.length > 0,
  });

  useEffect(() => {
    if (!initialized && topology !== undefined) {
      setEdgeMap(topologyToEdgeMap(topology));
      setInitialized(true);
      if (cameraIds.length > 0 && selectedCam === null) {
        setSelectedCam(cameraIds[0]);
      }
    }
  }, [initialized, topology, cameraIds, selectedCam]);

  const saveMutation = useMutation({
    mutationFn: (topo: CameraTopology) => api.upsertTopology(topo),
    onSuccess: () => {
      toast.success(t('cameras:topology.saved'));
      qc.invalidateQueries({ queryKey: ['camera-topology'] });
      setDirty(false);
    },
    onError: (err: Error) => toast.error(t('common:error.generic', { message: err.message })),
  });

  function handleEdgeChange(camId: string, edges: EdgeRow[]) {
    setEdgeMap((prev) => ({ ...prev, [camId]: edges }));
    setDirty(true);
  }

  const edgeCounts = useMemo(
    () =>
      Object.fromEntries(cameraIds.map((id) => [id, edgeMap[id]?.length ?? 0])),
    [cameraIds, edgeMap],
  );

  const totalLinks = countTotalLinks(edgeMap);

  const hasValidationErrors = Object.values(edgeMap).some((edges) =>
    edges.some((e) => e.maxSec <= e.minSec),
  );

  function handleSave() {
    if (hasValidationErrors) return;
    saveMutation.mutate(edgeMapToTopology(cameraIds, edgeMap));
  }

  const selectedCamera = cameras.find((c) => c.id === selectedCam);

  if (camsLoading) {
    return (
      <div className="flex items-center justify-center h-48">
        <div
          className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"
          role="status"
          aria-label="Loading"
        />
      </div>
    );
  }

  return (
    <div>
      <div className="page-header flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="page-title">{t('cameras:topology.title')}</h1>
          <p className="text-sm text-neutral-500 mt-1 max-w-2xl">{t('cameras:topology.description')}</p>
        </div>
        {canEdit && cameras.length > 0 && (
          <div className="flex items-center gap-3 shrink-0">
            {dirty && (
              <span className="text-xs font-medium text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full">
                {t('cameras:topology.unsaved')}
              </span>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={!dirty || saveMutation.isPending || hasValidationErrors}
              className="btn-primary btn-sm inline-flex items-center gap-2"
            >
              <Save size={15} aria-hidden />
              {saveMutation.isPending ? t('common:saving') : t('cameras:topology.save')}
            </button>
          </div>
        )}
      </div>

      {cameras.length === 0 ? (
        <div className="px-6">
          <div className="card py-12 text-center">
            <p className="text-sm text-neutral-600">{t('cameras:topology.noCameras')}</p>
          </div>
        </div>
      ) : (
        <div className="px-6 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-xl">
            <div className="card px-4 py-3">
              <p className="text-xs text-neutral-500">{t('cameras:topology.statCameras')}</p>
              <p className="text-2xl font-bold text-neutral-900 dark:text-neutral-100">{cameras.length}</p>
            </div>
            <div className="card px-4 py-3">
              <p className="text-xs text-neutral-500">{t('cameras:topology.statLinks')}</p>
              <p className="text-2xl font-bold text-primary-700 inline-flex items-center gap-1.5">
                <Link2 size={18} aria-hidden />
                {totalLinks}
              </p>
            </div>
            {selectedCamera && (
              <div className="card px-4 py-3 col-span-2 sm:col-span-1">
                <p className="text-xs text-neutral-500">{t('cameras:topology.statSelected')}</p>
                <p className="text-sm font-semibold truncate">{selectedCamera.name}</p>
                <p className="text-xs text-neutral-500">
                  {t('cameras:topology.statSelectedLinks', { count: edgeCounts[selectedCamera.id] ?? 0 })}
                </p>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-primary-200 bg-primary-50/80 px-4 py-3 flex gap-3 dark:border-primary-900 dark:bg-primary-950/40">
            <Info size={18} className="text-primary-700 shrink-0 mt-0.5" aria-hidden />
            <p className="text-sm text-primary-900 dark:text-primary-100">{t('cameras:topology.howItWorks')}</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(260px,320px)_1fr] gap-4 items-start">
            <TopologyCameraSidebar
              cameras={cameras}
              selectedId={selectedCam}
              edgeCounts={edgeCounts}
              onSelect={setSelectedCam}
            />

            <section className="card min-h-[420px] lg:min-h-[520px] flex flex-col">
              {selectedCam && selectedCamera ? (
                <>
                  <header className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                          {selectedCamera.name}
                        </h2>
                        <p className="text-xs text-neutral-500 mt-0.5 font-mono">{selectedCam}</p>
                        {(selectedCamera.location || selectedCamera.zone) && (
                          <p className="text-sm text-neutral-500 mt-1">
                            {[selectedCamera.location, selectedCamera.zone].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                      <Badge variant={selectedCamera.isActive ? 'enrolled' : 'absent'}>
                        {selectedCamera.isActive ? t('common:status.running') : t('common:status.stopped')}
                      </Badge>
                    </div>
                    <h3 className="text-sm font-medium text-neutral-700 dark:text-neutral-300 mt-4">
                      {t('cameras:topology.adjacentCameras')}
                    </h3>
                    <p className="text-xs text-neutral-500 mt-0.5">{t('cameras:topology.adjacentHint')}</p>
                  </header>

                  <div className="flex-1 px-5 py-4 overflow-y-auto">
                    <TopologyEdgeList
                      sourceCamId={selectedCam}
                      sourceCamera={selectedCamera}
                      camerasById={camerasById}
                      allCameraIds={cameraIds}
                      edges={edgeMap[selectedCam] ?? []}
                      readonly={!canEdit}
                      onChange={(edges) => handleEdgeChange(selectedCam, edges)}
                    />
                    {!canEdit && (
                      <p className="text-xs text-neutral-500 mt-6 border-t border-neutral-100 pt-4 dark:border-neutral-800">
                        {t('cameras:topology.readonlyHint')}
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
                  <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
                    {t('cameras:topology.selectCamera')}
                  </p>
                  <p className="text-sm text-neutral-500 mt-1">{t('cameras:topology.selectCameraHint')}</p>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
