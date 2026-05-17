import type { FC } from 'react';
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { useTranslation } from 'react-i18next';

interface Props {
  presentCount: number;
  totalEmployees: number;
}

const COLORS = ['#2563eb', '#e2e8f0'];

export const PresentAbsentPie: FC<Props> = ({ presentCount, totalEmployees }) => {
  const { t } = useTranslation('dashboard');
  const absent = Math.max(0, totalEmployees - presentCount);
  const rate = totalEmployees > 0 ? Math.round((presentCount / totalEmployees) * 100) : 0;

  const data = [
    { name: t('charts.present'), value: presentCount },
    { name: t('charts.absent'), value: absent },
  ];

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-full" style={{ height: 220 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={90}
              paddingAngle={3}
              dataKey="value"
              startAngle={90}
              endAngle={-270}
            >
              {data.map((_, i) => (
                <Cell key={i} fill={COLORS[i]} strokeWidth={0} />
              ))}
            </Pie>
            <Tooltip
              formatter={(v) => [v ?? 0, '']}
              contentStyle={{ fontSize: 12, borderRadius: 8 }}
            />
            <Legend
              iconType="circle"
              iconSize={10}
              formatter={(value) => <span className="text-xs text-neutral-600">{value}</span>}
            />
          </PieChart>
        </ResponsiveContainer>
        {/* Center label */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-3xl font-bold text-primary-800">{rate}%</span>
          <span className="text-xs text-neutral-500">{t('charts.attendanceRate')}</span>
        </div>
      </div>
      <div className="flex gap-6 text-sm mt-1">
        <span className="text-neutral-500">{t('charts.total')}: <strong>{totalEmployees}</strong></span>
        <span className="text-blue-600">{t('charts.present')}: <strong>{presentCount}</strong></span>
        <span className="text-neutral-400">{t('charts.absent')}: <strong>{absent}</strong></span>
      </div>
    </div>
  );
};
