export type ReportType =
  | 'attendance'
  | 'presence'
  | 'journey'
  | 'strangers'
  | 'unconfirmed';

export type ReportFormat = 'xlsx' | 'pdf';

export interface ReportTypeMeta {
  type: ReportType;
  title: string;
}
