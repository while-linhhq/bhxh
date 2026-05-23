export type ReportType =
  | 'attendance'
  | 'presence'
  | 'journey'
  | 'strangers'
  | 'unconfirmed';

export type ReportFormat = 'xlsx' | 'pdf';

export interface ReportColumn {
  header: string;
  key: string;
  width?: number;
  /** Embed MinIO snapshot in this column (Excel/PDF). */
  isImage?: boolean;
}

export interface ReportSheetMeta {
  type: ReportType;
  title: string;
  sheetName: string;
  filenamePrefix: string;
  columns: ReportColumn[];
}

export const REPORT_META: Record<ReportType, ReportSheetMeta> = {
  attendance: {
    type: 'attendance',
    title: 'Báo cáo có mặt',
    sheetName: 'Có mặt',
    filenamePrefix: 'bao-cao-co-mat',
    columns: [
      { header: 'STT', key: 'rowNum', width: 6 },
      { header: 'Ảnh đối chiếu', key: 'photo', width: 14, isImage: true },
      { header: 'Mã thành viên', key: 'employeeId', width: 14 },
      { header: 'Họ tên', key: 'fullName', width: 28 },
      { header: 'Phòng ban', key: 'department', width: 18 },
      { header: 'Chức vụ', key: 'position', width: 18 },
      { header: 'Ngày', key: 'workDate', width: 12 },
      { header: 'Giờ vào', key: 'firstSeenAt', width: 12 },
      { header: 'Giờ ra', key: 'lastSeenAt', width: 12 },
      { header: 'Phút', key: 'totalMinutes', width: 8 },
      { header: 'Camera vào', key: 'firstCamera', width: 16 },
      { header: 'Trạng thái', key: 'status', width: 12 },
    ],
  },
  presence: {
    type: 'presence',
    title: 'Báo cáo hiện diện',
    sheetName: 'Hiện diện',
    filenamePrefix: 'bao-cao-hien-dien',
    columns: [
      { header: 'STT', key: 'rowNum', width: 6 },
      { header: 'Ảnh đối chiếu', key: 'photo', width: 14, isImage: true },
      { header: 'Loại', key: 'identityType', width: 12 },
      { header: 'ID đối tượng', key: 'identityId', width: 18 },
      { header: 'Họ tên', key: 'fullName', width: 24 },
      { header: 'Camera', key: 'cameraName', width: 18 },
      { header: 'Vào lúc', key: 'enteredAt', width: 18 },
      { header: 'Ra lúc', key: 'exitedAt', width: 18 },
      { header: 'Từ camera', key: 'cameFromCamera', width: 14 },
    ],
  },
  journey: {
    type: 'journey',
    title: 'Báo cáo hành trình',
    sheetName: 'Hành trình',
    filenamePrefix: 'bao-cao-hanh-trinh',
    columns: [
      { header: 'STT', key: 'rowNum', width: 6 },
      { header: 'Ảnh đối chiếu', key: 'photo', width: 14, isImage: true },
      { header: 'Loại', key: 'identityType', width: 12 },
      { header: 'ID đối tượng', key: 'identityId', width: 18 },
      { header: 'Họ tên', key: 'fullName', width: 24 },
      { header: 'Camera', key: 'cameraName', width: 18 },
      { header: 'Vào lúc', key: 'enteredAt', width: 18 },
      { header: 'Ra lúc', key: 'exitedAt', width: 18 },
      { header: 'Từ camera', key: 'cameFromCamera', width: 14 },
      { header: 'Đến camera', key: 'nextCamera', width: 14 },
    ],
  },
  strangers: {
    type: 'strangers',
    title: 'Báo cáo người lạ',
    sheetName: 'Người lạ',
    filenamePrefix: 'bao-cao-nguoi-la',
    columns: [
      { header: 'STT', key: 'rowNum', width: 6 },
      { header: 'Ảnh đối chiếu', key: 'photo', width: 14, isImage: true },
      { header: 'ID', key: 'id', width: 20 },
      { header: 'Lần đầu thấy', key: 'firstSeenAt', width: 20 },
      { header: 'Camera', key: 'cameraName', width: 18 },
      { header: 'Trạng thái', key: 'resolved', width: 14 },
      { header: 'Ghi chú', key: 'note', width: 24 },
    ],
  },
  unconfirmed: {
    type: 'unconfirmed',
    title: 'Báo cáo chưa xác nhận danh tính',
    sheetName: 'Chưa xác nhận',
    filenamePrefix: 'bao-cao-chua-xac-nhan',
    columns: [
      { header: 'STT', key: 'rowNum', width: 6 },
      { header: 'Ảnh đối chiếu', key: 'photo', width: 14, isImage: true },
      { header: 'Track ID', key: 'globalTrackId', width: 18 },
      { header: 'Camera', key: 'cameraName', width: 18 },
      { header: 'Vào lúc', key: 'enteredAt', width: 20 },
      { header: 'Ra lúc', key: 'exitedAt', width: 20 },
    ],
  },
};

export function isReportType(value: string): value is ReportType {
  return value in REPORT_META;
}

export function isReportFormat(value: string): value is ReportFormat {
  return value === 'xlsx' || value === 'pdf';
}
