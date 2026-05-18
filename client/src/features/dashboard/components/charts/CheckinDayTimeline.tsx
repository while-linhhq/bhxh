import type { FC } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTranslation } from 'react-i18next';
import type { HourlyBucket } from '../../types/analytics.types';
import { fillHourlyTimeline, hourlyTotals } from '../../utils/fill-hourly-buckets';

interface Props {
  data: HourlyBucket[];
  /** When set, draws a vertical marker at this hour (0–23). */
  currentHour?: number;
  height?: number;
}

export const CheckinDayTimeline: FC<Props> = ({ data, currentHour, height = 240 }) => {
  const { t } = useTranslation('dashboard');
  const points = fillHourlyTimeline(data, currentHour);
  const { total, peakHour, peakCount } = hourlyTotals(data);
  const hasData = total > 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-4 text-sm">
        <div>
          <span className="text-neutral-500">{t('charts.timelineTotal')}</span>
          <p className="text-xl font-bold text-primary-800 tabular-nums">{total}</p>
        </div>
        {hasData && (
          <div>
            <span className="text-neutral-500">{t('charts.timelinePeak')}</span>
            <p className="text-xl font-bold text-neutral-800 tabular-nums">
              {String(peakHour).padStart(2, '0')}:00
              <span className="text-sm font-normal text-neutral-500 ml-1">
                ({peakCount} {t('charts.people')})
              </span>
            </p>
          </div>
        )}
        {currentHour !== undefined && (
          <div>
            <span className="text-neutral-500">{t('charts.timelineNow')}</span>
            <p className="text-xl font-bold text-amber-700 tabular-nums">
              {String(currentHour).padStart(2, '0')}:00
            </p>
          </div>
        )}
      </div>

      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={points} margin={{ top: 8, right: 12, bottom: 4, left: -8 }}>
          <defs>
            <linearGradient id="checkinTimelineFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563eb" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#2563eb" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: '#64748b' }}
            tickLine={false}
            axisLine={{ stroke: '#e2e8f0' }}
            interval={1}
            angle={-45}
            textAnchor="end"
            height={48}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 10, fill: '#64748b' }}
            tickLine={false}
            axisLine={false}
            width={32}
          />
          <Tooltip
            cursor={{ stroke: '#94a3b8', strokeWidth: 1 }}
            contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }}
            formatter={(value) => [value ?? 0, t('charts.timelineNewCheckins')]}
            labelFormatter={(label) => t('charts.timelineAt', { time: label })}
          />
          {currentHour !== undefined && (
            <ReferenceLine
              x={`${String(currentHour).padStart(2, '0')}:00`}
              stroke="#d97706"
              strokeWidth={2}
              strokeDasharray="4 4"
              label={{
                value: t('charts.timelineNow'),
                position: 'top',
                fill: '#d97706',
                fontSize: 10,
              }}
            />
          )}
          <Area
            type="monotone"
            dataKey="count"
            stroke="#2563eb"
            strokeWidth={2}
            fill="url(#checkinTimelineFill)"
            dot={({ cx, cy, payload }) =>
              payload.count > 0 ? (
                <circle cx={cx} cy={cy} r={payload.isPeak ? 4 : 3} fill={payload.isPeak ? '#1d4ed8' : '#2563eb'} />
              ) : (
                <circle cx={cx} cy={cy} r={0} fill="transparent" />
              )
            }
            activeDot={{ r: 5, fill: '#1d4ed8' }}
          />
        </AreaChart>
      </ResponsiveContainer>

      {!hasData && (
        <p className="text-center text-sm text-neutral-400 -mt-2">{t('charts.timelineEmpty')}</p>
      )}
    </div>
  );
};
