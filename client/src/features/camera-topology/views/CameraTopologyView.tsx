import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Save, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/features/auth/store/auth-store';
import { canManageCameras } from '@/utils/roles';
import * as camerasApi from '@/features/cameras/services/cameras-api';
import type { CameraTopology, TransitConfig } from '../types/camera-topology.types';
import * as api from '../services/camera-topology-api';

interface EdgeRow {
  neighborId: string;
  minSec: number;
  maxSec: number;
}

function EdgeEditor({
  sourceCamId,
  allCameraIds,
  edges,
  readonly,
  onChange,
}: {
  sourceCamId: string;
  allCameraIds: string[];
  edges: EdgeRow[];
  readonly: boolean;
  onChange: (edges: EdgeRow[]) => void;
}) {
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
      <p className="text-sm text-muted-foreground py-4">
        {t('topology.needMoreCameras')}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {edges.length === 0 && (
        <p className="text-sm text-muted-foreground py-2">{t('topology.noEdges')}</p>
      )}
      {edges.map((edge, idx) => (
        <div key={idx} className="flex items-center gap-2 flex-wrap">
          <ArrowRight size={14} className="text-muted-foreground flex-shrink-0" />
          {readonly ? (
            <span className="text-sm font-mono bg-muted px-2 py-1 rounded min-w-[120px]">
              {edge.neighborId}
            </span>
          ) : (
            <select
              className="text-sm border rounded px-2 py-1 bg-background min-w-[120px]"
              value={edge.neighborId}
              onChange={(e) => {
                const newId = e.target.value;
                if (!edges.some((r, i) => i !== idx && r.neighborId === newId)) {
                  updateEdge(idx, { neighborId: newId });
                }
              }}
            >
              <option value={edge.neighborId}>{edge.neighborId}</option>
              {available.map((id) => (
                <option key={id} value={id}>{id}</option>
              ))}
            </select>
          )}

          <label className="text-xs text-muted-foreground">{t('topology.minSec')}</label>
          <input
            type="number"
            min={0}
            max={3600}
            disabled={readonly}
            className="text-sm border rounded px-2 py-1 bg-background w-20"
            value={edge.minSec}
            onChange={(e) => updateEdge(idx, { minSec: Math.max(0, Number(e.target.value)) })}
          />
          <label className="text-xs text-muted-foreground">{t('topology.maxSec')}</label>
          <input
            type="number"
            min={1}
            max={3600}
            disabled={readonly}
            className={`text-sm border rounded px-2 py-1 bg-background w-20 ${edge.maxSec <= edge.minSec ? 'border-destructive' : ''}`}
            value={edge.maxSec}
            onChange={(e) => updateEdge(idx, { maxSec: Math.max(1, Number(e.target.value)) })}
          />
          {edge.maxSec <= edge.minSec && (
            <span className="text-xs text-destructive">{t('topology.maxSecError')}</span>
          )}
          {!readonly && (
            <button
              type="button"
              onClick={() => removeEdge(idx)}
              className="p-1 rounded hover:bg-destructive/10 text-destructive"
              aria-label={t('topology.removeEdge')}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      ))}
      {!readonly && available.length > 0 && (
        <button
          type="button"
          onClick={addEdge}
          className="flex items-center gap-1 text-xs text-primary hover:underline mt-1"
        >
          <Plus size={12} /> {t('topology.addEdge')}
        </button>
      )}
    </div>
  );
}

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

  const hasValidationErrors = Object.values(edgeMap).some((edges) =>
    edges.some((e) => e.maxSec <= e.minSec),
  );

  function handleSave() {
    if (hasValidationErrors) return;
    const topo = edgeMapToTopology(cameraIds, edgeMap);
    saveMutation.mutate(topo);
  }

  if (camsLoading) {
    return (
      <div className="flex items-center justify-center h-40">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  const selectedCamera = cameras.find((c) => c.id === selectedCam);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">{t('cameras:topology.title')}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {t('cameras:topology.description')}
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={handleSave}
            disabled={!dirty || saveMutation.isPending || hasValidationErrors}
            className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm font-medium hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save size={15} />
            {saveMutation.isPending ? t('common:saving') : t('cameras:topology.save')}
          </button>
        )}
      </div>

      {cameras.length === 0 ? (
        <p className="text-muted-foreground text-sm py-8 text-center">
          {t('cameras:topology.noCameras')}
        </p>
      ) : (
        <div className="grid grid-cols-[240px_1fr] gap-4">
          {/* Camera list */}
          <div className="border rounded-lg overflow-hidden">
            <div className="bg-muted/40 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground border-b">
              {t('cameras:topology.cameras')}
            </div>
            <ul className="divide-y">
              {cameras.map((cam) => {
                const edgeCount = edgeMap[cam.id]?.length ?? 0;
                return (
                  <li key={cam.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedCam(cam.id)}
                      className={`w-full text-left px-3 py-2.5 text-sm hover:bg-accent transition-colors flex items-center justify-between gap-2 ${selectedCam === cam.id ? 'bg-accent font-medium' : ''}`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs">{cam.id}</p>
                        <p className="truncate text-muted-foreground text-xs">{cam.name}</p>
                      </div>
                      {edgeCount > 0 && (
                        <span className="flex-shrink-0 bg-primary/10 text-primary text-xs px-1.5 py-0.5 rounded-full">
                          {edgeCount}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Adjacency editor */}
          <div className="border rounded-lg p-4">
            {selectedCam && selectedCamera ? (
              <>
                <div className="mb-4">
                  <p className="font-semibold text-sm font-mono">{selectedCam}</p>
                  <p className="text-muted-foreground text-xs">{selectedCamera.name}</p>
                  {selectedCamera.location && (
                    <p className="text-muted-foreground text-xs">{selectedCamera.location}</p>
                  )}
                </div>
                <h3 className="text-sm font-medium mb-3">{t('cameras:topology.adjacentCameras')}</h3>
                <EdgeEditor
                  sourceCamId={selectedCam}
                  allCameraIds={cameraIds}
                  edges={edgeMap[selectedCam] ?? []}
                  readonly={!canEdit}
                  onChange={(edges) => handleEdgeChange(selectedCam, edges)}
                />
                {!canEdit && (
                  <p className="text-xs text-muted-foreground mt-4 italic">
                    {t('cameras:topology.readonlyHint')}
                  </p>
                )}
              </>
            ) : (
              <p className="text-muted-foreground text-sm py-8 text-center">
                {t('cameras:topology.selectCamera')}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
