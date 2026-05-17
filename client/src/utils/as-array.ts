/** API list endpoints must never return non-arrays to UI (null, paginated object, stale cache). */
export function asArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) {
    return val as T[];
  }
  if (val && typeof val === 'object' && 'data' in val) {
    const nested = (val as { data: unknown }).data;
    if (Array.isArray(nested)) {
      return nested as T[];
    }
  }
  return [];
}
