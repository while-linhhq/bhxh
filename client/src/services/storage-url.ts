const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

/**
 * Turn API-relative storage path (/api/storage/...) into a full URL for <img src>.
 * Appends JWT query param because browsers do not send Authorization on image requests.
 */
export function resolveStorageUrl(relativeOrAbsolute: string | null | undefined): string | null {
  if (!relativeOrAbsolute) return null;

  const path = relativeOrAbsolute.startsWith('http')
    ? relativeOrAbsolute
    : `${API_BASE}${relativeOrAbsolute.startsWith('/') ? '' : '/'}${relativeOrAbsolute}`;

  const token = localStorage.getItem('access_token');
  if (!token) return path;

  try {
    const url = new URL(path);
    url.searchParams.set('access_token', token);
    return url.toString();
  } catch {
    return path;
  }
}

/** Build proxy path when only bucket + object key are known (client-side). */
export function buildStorageProxyPath(bucket: string, objectPath: string): string {
  const key = objectPath.replace(/^\/+/, '');
  const encoded = key.split('/').map((seg) => encodeURIComponent(seg)).join('/');
  return `/api/storage/${encodeURIComponent(bucket)}/${encoded}`;
}
