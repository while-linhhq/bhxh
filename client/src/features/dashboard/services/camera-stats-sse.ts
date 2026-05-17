import type { CameraStatsPayload } from '../store/dashboard-store';

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000';

function parseSseChunk(chunk: string): CameraStatsPayload | null {
  const line = chunk.split('\n').find((l) => l.startsWith('data:'));
  if (!line) return null;
  const json = line.replace(/^data:\s?/, '').trim();
  if (!json) return null;
  try {
    return JSON.parse(json) as CameraStatsPayload;
  } catch {
    return null;
  }
}

/**
 * Subscribe to camera stats via SSE (fetch + ReadableStream for Bearer auth).
 * Returns cleanup; calls onEnd when stream closes so caller can reconnect.
 */
export function subscribeCameraStatsStream(
  onMessage: (payload: CameraStatsPayload) => void,
  onEnd?: () => void,
): () => void {
  const ac = new AbortController();

  void (async () => {
    const token = localStorage.getItem('access_token');
    if (!token) {
      onEnd?.();
      return;
    }

    const res = await fetch(`${BASE_URL}/api/cameras/stats/stream`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'text/event-stream',
      },
      signal: ac.signal,
    });

    if (!res.ok || !res.body) {
      onEnd?.();
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sep = buffer.indexOf('\n\n');
      while (sep !== -1) {
        const part = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        const payload = parseSseChunk(part);
        if (payload?.cameras) {
          onMessage(payload);
        }
        sep = buffer.indexOf('\n\n');
      }
    }

    if (!ac.signal.aborted) {
      onEnd?.();
    }
  })().catch(() => {
    if (!ac.signal.aborted) {
      onEnd?.();
    }
  });

  return () => ac.abort();
}
