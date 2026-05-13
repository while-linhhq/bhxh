import { useState } from 'react';
import { format, subDays } from 'date-fns';
import { Download, FileSpreadsheet } from 'lucide-react';
import { http } from '@/services/httpClient';

export function ReportView() {
  const today = format(new Date(), 'yyyy-MM-dd');
  const monthStart = format(subDays(new Date(), 30), 'yyyy-MM-dd');

  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [isLoading, setIsLoading] = useState(false);

  const handleExport = async () => {
    setIsLoading(true);
    try {
      const response = await http.get('/api/reports/attendance', {
        params: { from, to },
        responseType: 'blob',
      });
      const url = URL.createObjectURL(new Blob([response.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `chamcong_${from}_${to}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div>
      <div className="page-header flex items-center gap-3">
        <FileSpreadsheet size={20} className="text-accent-500" />
        <h1 className="page-title">Báo cáo chấm công</h1>
      </div>

      <div className="px-6">
        <div className="card p-6 max-w-lg">
          <h3 className="mb-5 text-base font-semibold text-neutral-800">Xuất báo cáo Excel</h3>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="form-label">Từ ngày</label>
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="form-input" max={to} />
              </div>
              <div>
                <label className="form-label">Đến ngày</label>
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="form-input" min={from} max={today} />
              </div>
            </div>

            <div className="bg-neutral-50 border border-neutral-200 rounded p-4 text-sm text-neutral-600 space-y-1">
              <p>📋 Nội dung báo cáo bao gồm:</p>
              <ul className="list-disc list-inside space-y-0.5 text-xs text-neutral-500">
                <li>Mã nhân viên, họ tên, phòng ban, chức vụ</li>
                <li>Ngày làm việc, giờ vào, giờ ra</li>
                <li>Tổng thời gian làm việc (phút)</li>
                <li>Trạng thái: Có mặt / Đi muộn / Vắng</li>
              </ul>
            </div>

            <button
              className="btn-accent w-full justify-center"
              disabled={isLoading || !from || !to}
              onClick={handleExport}
            >
              <Download size={16} />
              {isLoading ? 'Đang xuất…' : 'Xuất file Excel (.xlsx)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
