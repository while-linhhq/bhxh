export interface Stranger {
  id: string;
  firstSeenAt: string;
  firstCamera: string | null;
  firstCameraName: string | null;
  isResolved: boolean;
  note: string | null;
  snapshotPath: string | null;
  snapshotUrl: string | null;
  bodySnapshotPath: string | null;
  bodySnapshotUrl: string | null;
  createdAt: string;
}

export interface StrangerReference {
  id: string;
  strangerId: string;
  bodySnapshotPath: string;
  faceSnapshotPath: string | null;
  bodySnapshotUrl: string;
  faceSnapshotUrl: string | null;
  qdrantFacePointId: string | null;
  qdrantBodyPointId: string | null;
  faceScore: number | null;
  bodyScore: number | null;
  avgScore: number | null;
  isBaseline: boolean;
  createdAt: string;
}

export interface StrangersResponse {
  success: boolean;
  data: Stranger[];
  pagination: { total: number; limit: number; offset: number };
}

export interface StrangerReferencesResponse {
  success: boolean;
  data: StrangerReference[];
}
