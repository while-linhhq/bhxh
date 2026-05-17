import { http } from '@/services/httpClient';
import type { CameraTopology } from '../types/camera-topology.types';

export async function getTopology(): Promise<CameraTopology> {
  const { data } = await http.get<{ success: boolean; data: CameraTopology }>('/api/cameras/topology');
  return data.data ?? {};
}

export async function upsertTopology(topology: CameraTopology): Promise<CameraTopology> {
  const { data } = await http.put<{ success: boolean; data: CameraTopology }>(
    '/api/cameras/topology',
    topology,
  );
  return data.data;
}
