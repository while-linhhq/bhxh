import type { FC } from 'react';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { useTranslation } from 'react-i18next';
import type { AttendanceMonthPoint, StrangerMonthPoint } from '../../types/analytics.types';

const MONTH_LABELS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTH_LABELS_VI = ['T1','T2','T3','T4','T5','T6','T7','T8','T9','T10','T11','T12'];

interface Props {
  attendance: AttendanceMonthPoint[];
  strangers: StrangerMonthPoint[];
}

export const YearlyChart: FC<Props> = ({ attendance, strangers }) => {
  const { t, i18n } = useTranslation('dashboard');
  const labels = i18n.language === 'vi' ? MONTH_LABELS_VI : MONTH_LABELS;
  const strMap = new Map(strangers.map((s) => [s.month, s.count]));

  const data = attendance.map((a) => ({
    label: labels[a.month - 1],
    present: a.present,
    absent: a.absent,
    rate: a.rate,
    strangers: strMap.get(a.month) ?? 0,
  }));

  const maxBar = Math.max(...data.map((d) => d.present + d.absent), 1);

  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={data} margin={{ top: 4, right: 40, bottom: 0, left: -20 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 11, fill: '#94a3b8' }}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          yAxisId="left"
          domain={[0, maxBar + 10]}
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
            if (name === 'absent') return [v ?? 0, t('charts.absent')];
            return [v ?? 0, t('charts.present')];
          }}
        />
        <Legend
          iconType="circle"
          iconSize={8}
          formatter={(v) => <span className="text-xs text-neutral-600">{
            v === 'rate' ? t('charts.attendanceRate') :
            v === 'strangers' ? t('charts.strangers') :
            v === 'absent' ? t('charts.absent') : t('charts.present')
          }</span>}
        />
        <Bar yAxisId="left" dataKey="present" fill="#2563eb" stackId="a" barSize={20} />
        <Bar yAxisId="left" dataKey="absent" fill="#e2e8f0" stackId="a" radius={[3,3,0,0]} barSize={20} />
        <Bar yAxisId="left" dataKey="strangers" fill="#fed7aa" stackId="b" radius={[3,3,0,0]} barSize={8} />
        <Line
          yAxisId="right"
          type="monotone"
          dataKey="rate"
          stroke="#10b981"
          strokeWidth={2}
          dot={{ r: 3, fill: '#10b981' }}
          activeDot={{ r: 5 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
};
