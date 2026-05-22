/** Relative app-server URL to stream a MinIO object (client prefixes VITE_API_BASE_URL). */
export function buildStorageProxyPath(bucket: string, objectPath: string): string {
  const key = objectPath.replace(/^\/+/, '');
  const encoded = key.split('/').map((seg) => encodeURIComponent(seg)).join('/');
  return `/api/storage/${encodeURIComponent(bucket)}/${encoded}`;
}
