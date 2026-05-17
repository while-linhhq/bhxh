import type { FC } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from 'recharts';
import { useTranslation } from 'react-i18next';
import type { HourlyBucket } from '../../types/analytics.types';

interface Props { data: HourlyBucket[] }

// Build full 0-23 array, fill missing hours with 0
function fillHours(buckets: HourlyBucket[]): Array<{ hour: string; count: number; isPeak: boolean }> {
  const map = new Map(buckets.map((b) => [b.hour, b.count]));
  const counts = Array.from({ length: 24 }, (_, h) => map.get(h) ?? 0);
  const max = Math.max(...counts, 1);
  return Array.from({ length: 24 }, (_, h) => ({
    hour: `${String(h).padStart(2, '0')}h`,
    count: counts[h],
    isPeak: counts[h] >= max * 0.75 && counts[h] > 0,
  }));
}

export const HourlyCheckinBar: FC<Props> = ({ data }) => {
  const { t } = useTranslation('dashboard');
  const filled = fillHours(data);

  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={filled} margin={{ top: 4, right: 8, bottom: 0, left: -20 }} barSize={10}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
        <XAxis
          dataKey="hour"
          tick={{ fontSize: 10, fill: '#94a3b8' }}
          interval={1}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fontSize: 10, fill: '#94a3b8' }}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip
          cursor={{ fill: '#f8fafc' }}
          formatter={(v) => [v ?? 0, t('charts.arrivals')]}
          contentStyle={{ fontSize: 12, borderRadius: 8 }}
        />
        <Bar dataKey="count" radius={[3, 3, 0, 0]}>
          {filled.map((entry, i) => (
            <Cell key={i} fill={entry.isPeak ? '#2563eb' : '#bfdbfe'} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
};
