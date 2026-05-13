import 'dotenv/config';

const VITE_DEV_ORIGINS = new Set(['http://localhost:5173', 'http://127.0.0.1:5173']);

/** Comma-separated `CORS_ORIGIN`; empty → both Vite dev hostnames. */
export function parseCorsOrigins(raw: string | undefined, runNodeEnv: string): readonly string[] {
  let list: string[];
  if (raw === undefined || raw.trim() === '') {
    list = [...VITE_DEV_ORIGINS];
  } else {
    const parsed = raw.split(',').map((s) => s.trim()).filter(Boolean);
    list = parsed.length > 0 ? parsed : [...VITE_DEV_ORIGINS];
  }
  if (runNodeEnv === 'production') {
    return list;
  }
  const set = new Set(list);
  const touchesVite = [...set].some((o) => VITE_DEV_ORIGINS.has(o));
  if (touchesVite) {
    VITE_DEV_ORIGINS.forEach((v) => set.add(v));
  }
  return [...set];
}

const nodeEnv = process.env.NODE_ENV ?? 'development';

/**
 * Express `trust proxy` (hop count). Default off — use only when Node sits behind
 * a reverse proxy that sets X-Forwarded-For (e.g. nginx). Example: TRUST_PROXY=1
 */
function parseTrustProxy(): number | boolean {
  const raw = (process.env.TRUST_PROXY ?? '').trim().toLowerCase();
  if (raw === '' || raw === 'false' || raw === '0') {
    return false;
  }
  if (raw === 'true') {
    return 1;
  }
  const n = Number(raw);
  if (Number.isInteger(n) && n > 0) {
    return n;
  }
  return false;
}

export const env = {
  nodeEnv,
  port: Number(process.env.PORT ?? 4000),
  trustProxy: parseTrustProxy(),
  corsOrigins: parseCorsOrigins(process.env.CORS_ORIGIN, nodeEnv),
  databaseUrl: process.env.DATABASE_URL ?? '',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  aiServiceUrl: process.env.AI_SERVICE_URL ?? 'http://localhost:8000',
  minio: {
    endpoint: process.env.MINIO_ENDPOINT ?? 'localhost:9000',
    accessKey: process.env.MINIO_ACCESS_KEY ?? 'minioadmin',
    secretKey: process.env.MINIO_SECRET_KEY ?? 'minioadmin',
    bucketSnapshots: process.env.MINIO_BUCKET_SNAPSHOTS ?? 'snapshots',
    bucketEnrollment: process.env.MINIO_BUCKET_ENROLLMENT ?? 'face-enrollment',
    bucketFaceTraining: process.env.MINIO_BUCKET_FACE_TRAINING ?? 'face-training',
    bucketModels: process.env.MINIO_BUCKET_MODELS ?? 'model-registry',
  },
  jwt: {
    secret: process.env.JWT_SECRET ?? 'dev-secret',
    expiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '30d',
  },
} as const;
