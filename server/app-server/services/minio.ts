import type { Readable } from 'node:stream';

import { Client } from 'minio';

import { env } from '../config/env.js';
import { AppError } from '../utils/app-error.js';

function parseEndpoint(raw: string): { host: string; port: number; useSSL: boolean } {
  const withProto = raw.startsWith('http') ? raw : `http://${raw}`;
  const u = new URL(withProto);
  return {
    host: u.hostname,
    port: u.port ? Number(u.port) : (u.protocol === 'https:' ? 443 : 9000),
    useSSL: u.protocol === 'https:',
  };
}

const { host, port, useSSL } = parseEndpoint(env.minio.endpoint);

const client = new Client({
  endPoint: host,
  port,
  useSSL,
  accessKey: env.minio.accessKey,
  secretKey: env.minio.secretKey,
});

const ALLOWED_BUCKETS = new Set([
  env.minio.bucketSnapshots,
  env.minio.bucketEnrollment,
  env.minio.bucketFaceTraining,
  env.minio.bucketModels,
]);

export function getAllowedBuckets(): readonly string[] {
  return [...ALLOWED_BUCKETS];
}

export function assertAllowedBucket(bucket: string): string {
  const name = bucket.trim();
  if (!ALLOWED_BUCKETS.has(name)) {
    throw new AppError('Bucket not allowed', 403, 'FORBIDDEN');
  }
  return name;
}

/** Reject path traversal and empty keys. Allows Unicode filenames from MinIO. */
export function normalizeObjectPath(raw: string): string {
  let key = raw.replace(/^\/+/, '').trim();
  try {
    key = key
      .split('/')
      .map((seg) => decodeURIComponent(seg))
      .join('/');
  } catch {
    throw new AppError('Invalid object path', 400, 'VALIDATION_ERROR');
  }
  if (!key || key.includes('..')) {
    throw new AppError('Invalid object path', 400, 'VALIDATION_ERROR');
  }
  if (/[\0-\x1f\x7f]/.test(key)) {
    throw new AppError('Invalid object path', 400, 'VALIDATION_ERROR');
  }
  return key;
}

export async function statObject(bucket: string, objectPath: string) {
  return client.statObject(bucket, objectPath);
}

export async function getObjectStream(bucket: string, objectPath: string): Promise<Readable> {
  return client.getObject(bucket, objectPath);
}

/** List object keys under prefix (sorted), up to maxKeys. */
export async function listObjectKeys(
  bucket: string,
  prefix: string,
  maxKeys = 50,
): Promise<string[]> {
  const safeBucket = assertAllowedBucket(bucket);
  const keys: string[] = [];
  const stream = client.listObjectsV2(safeBucket, prefix.replace(/^\/+/, ''), true);

  await new Promise<void>((resolve, reject) => {
    stream.on('data', (obj) => {
      if (obj.name) {
        keys.push(obj.name);
      }
    });
    stream.on('error', reject);
    stream.on('end', resolve);
  });

  return keys.sort().slice(0, maxKeys);
}
