export interface TransitConfig {
  min_transit_sec: number;
  max_transit_sec: number;
}

/** { sourceCamId: { neighborCamId: TransitConfig } } */
export type CameraTopology = Record<string, Record<string, TransitConfig>>;
