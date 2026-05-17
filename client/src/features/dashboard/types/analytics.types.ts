export interface HourlyBucket { hour: number; count: number }
export interface DeptBucket { dept: string; present: number; total: number }
export interface DayAnalytics {
  period: 'day';
  date: string;
  totalEmployees: number;
  presentCount: number;
  strangerCount: number;
  avgDurationMinutes: number | null;
  attendanceByHour: HourlyBucket[];
  departmentBreakdown: DeptBucket[];
}

export interface AttendanceDayPoint { date: string; present: number; total: number; rate: number }
export interface StrangerDayPoint { date: string; count: number }
export interface MonthAnalytics {
  period: 'month';
  yearMonth: string;
  totalEmployees: number;
  attendanceSeries: AttendanceDayPoint[];
  strangerSeries: StrangerDayPoint[];
}

export interface AttendanceMonthPoint { month: number; present: number; absent: number; rate: number }
export interface StrangerMonthPoint { month: number; count: number }
export interface YearAnalytics {
  period: 'year';
  year: number;
  totalEmployees: number;
  attendanceSeries: AttendanceMonthPoint[];
  strangerSeries: StrangerMonthPoint[];
}

export type DashboardAnalytics = DayAnalytics | MonthAnalytics | YearAnalytics;
