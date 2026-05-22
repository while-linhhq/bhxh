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

/** Reject path traversal and empty keys. */
export function normalizeObjectPath(raw: string): string {
  const key = raw.replace(/^\/+/, '').trim();
  if (!key || key.includes('..')) {
    throw new AppError('Invalid object path', 400, 'VALIDATION_ERROR');
  }
  if (!/^[\w./\-]+$/.test(key)) {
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
