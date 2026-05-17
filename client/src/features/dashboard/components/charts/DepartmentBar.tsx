import type { FC } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, LabelList,
} from 'recharts';
import { useTranslation } from 'react-i18next';
import type { DeptBucket } from '../../types/analytics.types';

interface Props { data: DeptBucket[] }

export const DepartmentBar: FC<Props> = ({ data }) => {
  const { t } = useTranslation('dashboard');

  const sorted = [...data]
    .sort((a, b) => b.total - a.total)
    .slice(0, 8)
    .map((d) => ({
      dept: d.dept.length > 14 ? d.dept.slice(0, 14) + '…' : d.dept,
      fullDept: d.dept,
      present: d.present,
      absent: Math.max(0, d.total - d.present),
      total: d.total,
      rate: d.total > 0 ? Math.round((d.present / d.total) * 100) : 0,
    }));

  if (sorted.length === 0) return null;

  return (
    <ResponsiveContainer width="100%" height={Math.max(180, sorted.length * 38)}>
      <BarChart
        layout="vertical"
        data={sorted}
        margin={{ top: 4, right: 50, bottom: 0, left: 0 }}
        barSize={14}
      >
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
        <XAxis type="number" tick={{ fontSize: 10, fill: '#94a3b8' }} tickLine={false} axisLine={false} />
        <YAxis
          type="category"
          dataKey="dept"
          width={100}
          tick={{ fontSize: 11, fill: '#475569' }}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip
          formatter={(v, name) => [v ?? 0, name === 'present' ? t('charts.present') : t('charts.absent')]}
          labelFormatter={(label, payload) => {
            const full = (payload?.[0]?.payload as { fullDept?: string })?.fullDept ?? label;
            return `${full} — ${(payload?.[0]?.payload as { rate?: number })?.rate ?? 0}%`;
          }}
          contentStyle={{ fontSize: 12, borderRadius: 8 }}
        />
        <Legend
          iconType="circle"
          iconSize={8}
          formatter={(v) => <span className="text-xs text-neutral-600">{t(`charts.${v}`)}</span>}
        />
        <Bar dataKey="present" fill="#2563eb" stackId="a" radius={[0, 0, 0, 0]}>
          <LabelList
            dataKey="rate"
            position="right"
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            formatter={(v: any) => `${v ?? 0}%`}
            style={{ fontSize: 10, fill: '#475569' }}
          />
        </Bar>
        <Bar dataKey="absent" fill="#e2e8f0" stackId="a" radius={[0, 3, 3, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
};
