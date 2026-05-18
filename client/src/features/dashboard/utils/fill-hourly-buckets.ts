import type { HourlyBucket } from '../types/analytics.types';

export interface HourlyTimelinePoint {
  hour: number;
  label: string;
  count: number;
  isPeak: boolean;
  isCurrent: boolean;
}

/** Fill 0–23h buckets; missing hours get count 0. */
export function fillHourlyTimeline(
  buckets: HourlyBucket[],
  currentHour?: number,
): HourlyTimelinePoint[] {
  const map = new Map(buckets.map((b) => [b.hour, b.count]));
  const counts = Array.from({ length: 24 }, (_, h) => map.get(h) ?? 0);
  const max = Math.max(...counts, 0);

  return Array.from({ length: 24 }, (_, h) => ({
    hour: h,
    label: `${String(h).padStart(2, '0')}:00`,
    count: counts[h],
    isPeak: max > 0 && counts[h] === max,
    isCurrent: currentHour !== undefined && h === currentHour,
  }));
}

export function hourlyTotals(buckets: HourlyBucket[]) {
  const points = fillHourlyTimeline(buckets);
  const total = points.reduce((s, p) => s + p.count, 0);
  const peak = points.reduce(
    (best, p) => (p.count > best.count ? p : best),
    points[0] ?? { hour: 0, label: '00:00', count: 0, isPeak: false, isCurrent: false },
  );
  return { total, peakHour: peak.hour, peakCount: peak.count };
}
