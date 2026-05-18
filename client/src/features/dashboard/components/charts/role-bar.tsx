import type { FC } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, LabelList,
} from 'recharts';
import { useTranslation } from 'react-i18next';
import type { RoleBucket } from '../../types/analytics.types';

interface RoleBarProps {
  data: RoleBucket[];
}

export const RoleBar: FC<RoleBarProps> = ({ data }) => {
  const { t } = useTranslation('dashboard');
  const unassigned = t('charts.unassignedRole');

  const sorted = [...data]
    .sort((a, b) => b.total - a.total)
    .slice(0, 10)
    .map((d) => {
      const label = d.role.trim() ? d.role : unassigned;
      return {
        role: label.length > 16 ? `${label.slice(0, 16)}…` : label,
        fullRole: label,
        present: d.present,
        absent: Math.max(0, d.total - d.present),
        total: d.total,
        rate: d.total > 0 ? Math.round((d.present / d.total) * 100) : 0,
      };
    });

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
          dataKey="role"
          width={110}
          tick={{ fontSize: 11, fill: '#475569' }}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip
          formatter={(v, name) => [v ?? 0, name === 'present' ? t('charts.present') : t('charts.absent')]}
          labelFormatter={(label, payload) => {
            const full = (payload?.[0]?.payload as { fullRole?: string })?.fullRole ?? label;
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
