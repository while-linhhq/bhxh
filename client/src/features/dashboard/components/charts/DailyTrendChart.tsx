import type { FC } from 'react';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { useTranslation } from 'react-i18next';
import type { AttendanceDayPoint, StrangerDayPoint } from '../../types/analytics.types';

interface Props {
  attendance: AttendanceDayPoint[];
  strangers: StrangerDayPoint[];
}

export const DailyTrendChart: FC<Props> = ({ attendance, strangers }) => {
  const { t } = useTranslation('dashboard');

  const strMap = new Map(strangers.map((s) => [s.date, s.count]));

  const data = attendance.map((a) => ({
    label: a.date.slice(5), // MM-DD
    present: a.present,
    rate: a.rate,
    strangers: strMap.get(a.date) ?? 0,
  }));

  const maxPresent = Math.max(...data.map((d) => d.present), 1);

  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={data} margin={{ top: 4, right: 40, bottom: 0, left: -20 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 10, fill: '#94a3b8' }}
          tickLine={false}
          axisLine={false}
          interval={Math.ceil(data.length / 10) - 1}
        />
        <YAxis
          yAxisId="left"
          domain={[0, maxPresent + 2]}
          tick={{ fontSize: 10, fill: '#94a3b8' }}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          yAxisId="right"
          orientation="right"
          domain={[0, 100]}
          unit="%"
          tick={{ fontSize: 10, fill: '#10b981' }}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip
          contentStyle={{ fontSize: 12, borderRadius: 8 }}
          formatter={(v, name) => {
            if (name === 'rate') return [`${v ?? 0}%`, t('charts.attendanceRate')];
            if (name === 'strangers') return [v ?? 0, t('charts.strangers')];
            return [v ?? 0, t('charts.present')];
          }}
        />
        <Legend
          iconType="circle"
          iconSize={8}
          formatter={(v) => <span className="text-xs text-neutral-600">{
            v === 'rate' ? t('charts.attendanceRate') :
            v === 'strangers' ? t('charts.strangers') : t('charts.present')
          }</span>}
        />
        <Bar yAxisId="left" dataKey="present" fill="#bfdbfe" radius={[3, 3, 0, 0]} barSize={8} />
        <Bar yAxisId="left" dataKey="strangers" fill="#fed7aa" radius={[3, 3, 0, 0]} barSize={8} />
        <Line
          yAxisId="right"
          type="monotone"
          dataKey="rate"
          stroke="#10b981"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
};
