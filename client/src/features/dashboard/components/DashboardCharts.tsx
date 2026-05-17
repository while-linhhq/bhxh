import type { FC } from 'react';
import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { Clock, TrendingUp, Calendar } from 'lucide-react';
import { Spinner } from '@/components/ui/spinner';
import { fetchDayAnalytics, fetchMonthAnalytics, fetchYearAnalytics } from '../services/analytics-api';
import type { DayAnalytics, MonthAnalytics, YearAnalytics } from '../types/analytics.types';
import { PresentAbsentPie } from './charts/PresentAbsentPie';
import { HourlyCheckinBar } from './charts/HourlyCheckinBar';
import { DepartmentBar } from './charts/DepartmentBar';
import { DailyTrendChart } from './charts/DailyTrendChart';
import { YearlyChart } from './charts/YearlyChart';

type Period = 'day' | 'month' | 'year';

// ─── Small helpers ────────────────────────────────────────────────────────────

function ChartCard({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-primary-600">{icon}</span>
        <span className="font-semibold text-sm text-neutral-800">{title}</span>
      </div>
      {children}
    </div>
  );
}

function StatBadge({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="flex flex-col items-center px-4 py-3 rounded-xl bg-neutral-50 min-w-[90px]">
      <span className="text-2xl font-bold text-primary-800 tabular-nums">{value}</span>
      <span className="text-xs text-neutral-500 text-center leading-tight mt-0.5">{label}</span>
      {sub && <span className="text-xs text-neutral-400 mt-0.5">{sub}</span>}
    </div>
  );
}

function EmptyState({ msg }: { msg: string }) {
  return <p className="text-center text-sm text-neutral-400 py-8">{msg}</p>;
}

// ─── Period panels ────────────────────────────────────────────────────────────

const DayPanel: FC<{ date: string }> = ({ date }) => {
  const { t } = useTranslation('dashboard');
  const { data, isLoading } = useQuery({
    queryKey: ['analytics', 'day', date],
    queryFn: () => fetchDayAnalytics(date),
    staleTime: 60_000,
  });
  const d = data as DayAnalytics | undefined;

  if (isLoading) return <div className="flex justify-center py-16"><Spinner /></div>;
  if (!d) return <EmptyState msg={t('charts.noData')} />;

  return (
    <div className="space-y-4">
      {/* KPI row */}
      <div className="flex flex-wrap gap-3">
        <StatBadge
          label={t('charts.attendanceRate')}
          value={d.totalEmployees > 0 ? `${Math.round((d.presentCount / d.totalEmployees) * 100)}%` : '—'}
          sub={`${d.presentCount}/${d.totalEmployees}`}
        />
        <StatBadge label={t('charts.strangers')} value={d.strangerCount} />
        <StatBadge
          label={t('charts.avgDuration')}
          value={d.avgDurationMinutes != null ? `${d.avgDurationMinutes}m` : '—'}
        />
      </div>

      {/* Pie + Hourly */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <ChartCard title={t('charts.presentAbsent')} icon={<TrendingUp size={15} />}>
          <PresentAbsentPie presentCount={d.presentCount} totalEmployees={d.totalEmployees} />
        </ChartCard>
        <ChartCard title={t('charts.checkinByHour')} icon={<Clock size={15} />}>
          {d.attendanceByHour.length === 0
            ? <EmptyState msg={t('charts.noData')} />
            : <HourlyCheckinBar data={d.attendanceByHour} />}
        </ChartCard>
      </div>

      {/* Department */}
      {d.departmentBreakdown.length > 0 && (
        <ChartCard title={t('charts.departmentAttendance')} icon={<TrendingUp size={15} />}>
          <DepartmentBar data={d.departmentBreakdown} />
        </ChartCard>
      )}
    </div>
  );
};

const MonthPanel: FC<{ month: string }> = ({ month }) => {
  const { t } = useTranslation('dashboard');
  const { data, isLoading } = useQuery({
    queryKey: ['analytics', 'month', month],
    queryFn: () => fetchMonthAnalytics(month),
    staleTime: 120_000,
  });
  const d = data as MonthAnalytics | undefined;

  if (isLoading) return <div className="flex justify-center py-16"><Spinner /></div>;
  if (!d) return <EmptyState msg={t('charts.noData')} />;

  const avgRate = d.attendanceSeries.length > 0
    ? Math.round(d.attendanceSeries.reduce((s, r) => s + r.rate, 0) / d.attendanceSeries.length)
    : 0;
  const totalStr = d.strangerSeries.reduce((s, r) => s + r.count, 0);
  const peakDay = [...d.attendanceSeries].sort((a, b) => b.present - a.present)[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <StatBadge label={t('charts.avgAttendanceRate')} value={`${avgRate}%`} />
        <StatBadge label={t('charts.strangerTotal')} value={totalStr} />
        {peakDay && (
          <StatBadge label={t('charts.peakDay')} value={peakDay.date.slice(5)} sub={`${peakDay.present} ${t('charts.people')}`} />
        )}
      </div>
      <ChartCard title={t('charts.dailyTrend')} icon={<TrendingUp size={15} />}>
        {d.attendanceSeries.every((r) => r.present === 0)
          ? <EmptyState msg={t('charts.noData')} />
          : <DailyTrendChart attendance={d.attendanceSeries} strangers={d.strangerSeries} />}
      </ChartCard>
    </div>
  );
};

const YearPanel: FC<{ year: number }> = ({ year }) => {
  const { t } = useTranslation('dashboard');
  const { data, isLoading } = useQuery({
    queryKey: ['analytics', 'year', year],
    queryFn: () => fetchYearAnalytics(year),
    staleTime: 300_000,
  });
  const d = data as YearAnalytics | undefined;

  if (isLoading) return <div className="flex justify-center py-16"><Spinner /></div>;
  if (!d) return <EmptyState msg={t('charts.noData')} />;

  const filledMonths = d.attendanceSeries.filter((m) => m.present > 0 || m.absent > 0);
  const avgRate = filledMonths.length > 0
    ? Math.round(filledMonths.reduce((s, m) => s + m.rate, 0) / filledMonths.length)
    : 0;
  const totalStr = d.strangerSeries.reduce((s, m) => s + m.count, 0);
  const bestMonth = [...filledMonths].sort((a, b) => b.rate - a.rate)[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <StatBadge label={t('charts.avgAttendanceRate')} value={`${avgRate}%`} />
        <StatBadge label={t('charts.strangerTotal')} value={totalStr} />
        {bestMonth && (
          <StatBadge label={t('charts.bestMonth')} value={`T${bestMonth.month}`} sub={`${bestMonth.rate}%`} />
        )}
      </div>
      <ChartCard title={t('charts.yearlyOverview', { year })} icon={<Calendar size={15} />}>
        {filledMonths.length === 0
          ? <EmptyState msg={t('charts.noData')} />
          : <YearlyChart attendance={d.attendanceSeries} strangers={d.strangerSeries} />}
      </ChartCard>
    </div>
  );
};

// ─── Main component ───────────────────────────────────────────────────────────

export const DashboardCharts: FC = () => {
  const { t } = useTranslation('dashboard');
  const today = format(new Date(), 'yyyy-MM-dd');
  const currentMonth = today.slice(0, 7);
  const currentYear = new Date().getFullYear();

  const [period, setPeriod] = useState<Period>('day');
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedYear, setSelectedYear] = useState(currentYear);

  const yearOptions = useMemo(() => {
    const yr = currentYear;
    return [yr, yr - 1, yr - 2].filter((y) => y >= 2020);
  }, [currentYear]);

  const TABS: { id: Period; label: string }[] = [
    { id: 'day', label: t('charts.tabs.day') },
    { id: 'month', label: t('charts.tabs.month') },
    { id: 'year', label: t('charts.tabs.year') },
  ];

  return (
    <div className="card overflow-hidden mb-6">
      {/* Tab header */}
      <div className="px-4 pt-3 pb-0 border-b border-neutral-100">
        <div className="flex items-center gap-2 mb-3">
          <TrendingUp size={16} className="text-primary-600" />
          <span className="font-semibold text-sm text-neutral-800">{t('charts.sectionTitle')}</span>
          {/* Date picker inline */}
          <div className="ml-auto">
            {period === 'day' && (
              <input
                type="date"
                value={selectedDate}
                max={today}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="text-xs border border-neutral-200 rounded-md px-2 py-1 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-primary-400"
              />
            )}
            {period === 'month' && (
              <input
                type="month"
                value={selectedMonth}
                max={currentMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="text-xs border border-neutral-200 rounded-md px-2 py-1 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-primary-400"
              />
            )}
            {period === 'year' && (
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="text-xs border border-neutral-200 rounded-md px-2 py-1 text-neutral-700 focus:outline-none focus:ring-1 focus:ring-primary-400"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            )}
          </div>
        </div>
        {/* Tabs */}
        <div className="flex gap-1">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setPeriod(tab.id)}
              className={`px-4 py-1.5 text-sm font-medium rounded-t-md transition-colors border-b-2 ${
                period === tab.id
                  ? 'border-primary-600 text-primary-700 bg-primary-50'
                  : 'border-transparent text-neutral-500 hover:text-neutral-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-4">
        {period === 'day' && <DayPanel date={selectedDate} />}
        {period === 'month' && <MonthPanel month={selectedMonth} />}
        {period === 'year' && <YearPanel year={selectedYear} />}
      </div>
    </div>
  );
};
