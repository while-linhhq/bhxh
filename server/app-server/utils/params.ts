/** Express params are `string | string[]` — safely coerce to string. */
export function param(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}
