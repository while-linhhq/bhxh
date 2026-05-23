/** Human-readable duration for trace / attendance (locale-aware). */
export function formatDurationSeconds(
  totalSeconds: number | null | undefined,
  locale: string,
): string {
  if (totalSeconds == null || totalSeconds < 0) {
    return '—';
  }
  if (totalSeconds < 60) {
    return new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: 'second',
      unitDisplay: 'short',
    }).format(totalSeconds);
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) {
    const minPart = new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: 'minute',
      unitDisplay: 'short',
    }).format(minutes);
    if (seconds === 0) {
      return minPart;
    }
    const secPart = new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: 'second',
      unitDisplay: 'short',
    }).format(seconds);
    return `${minPart} ${secPart}`;
  }
  const hours = Math.floor(minutes / 60);
  const remainMin = minutes % 60;
  const hourPart = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'hour',
    unitDisplay: 'short',
  }).format(hours);
  if (remainMin === 0) {
    return hourPart;
  }
  const minPart = new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: 'minute',
    unitDisplay: 'short',
  }).format(remainMin);
  return `${hourPart} ${minPart}`;
}
