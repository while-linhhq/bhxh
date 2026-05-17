import type { FC } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';

import { listEmployees } from '@/features/employees/services/employees-api';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';

import { runEnrollmentVerification } from '../services/enrollment-verification-api';
import type { EnrollmentVerificationResponse, VerifyImageRow } from '../types/enrollment-verification.types';

function scoreAsPercent(score: number): string {
  if (!Number.isFinite(score)) return '—';
  const s = Math.abs(score) <= 1 ? score * 100 : score;
  return `${s.toFixed(1)}%`;
}

function ResultRow({ row }: { row: VerifyImageRow }) {
  if (!row.ok) {
    return (
      <tr className="border-b border-neutral-100">
        <td className="py-2 pr-2 font-mono text-xs">{row.filename}</td>
        <td colSpan={5} className="py-2 text-sm text-danger-600">
          {row.error === 'NO_FACE' ? 'Không phát hiện khuôn mặt đạt chất lượng' : row.error === 'UNREADABLE_IMAGE' ? 'Không đọc được ảnh' : row.error}
        </td>
      </tr>
    );
  }
  const top = row.qdrantTopMatch;
  const cos = row.cosineToEnrolledTemplate;
  return (
    <tr className="border-b border-neutral-100 align-top">
      <td className="py-2 pr-2 font-mono text-xs break-all">{row.filename}</td>
      <td className="py-2 text-sm">{row.facesDetected ?? '—'}</td>
      <td className="py-2 text-sm">{scoreAsPercent(row.bestFaceQuality ?? 0)}</td>
      <td className="py-2 text-sm">
        {top ? (
          <>
            <span className="font-mono text-xs">{top.identityId}</span>
            <div className="text-neutral-600">Điểm Qdrant: {scoreAsPercent(top.score)}</div>
          </>
        ) : (
          '—'
        )}
      </td>
      <td className="py-2 text-sm space-y-1">
        <div>
          Top1 đúng NV:{' '}
          <Badge variant={row.expectedIsQdrantTop1 ? 'active' : 'inactive'}>
            {row.expectedIsQdrantTop1 ? 'Có' : 'Không'}
          </Badge>
        </div>
        {row.expectedEmployeeRank != null && (
          <div className="text-neutral-600 text-xs">Hạng NV trong top5: {row.expectedEmployeeRank}</div>
        )}
        <div>
          Cosine vs embedding đã đăng ký:{' '}
          {row.enrolledTemplatePresent && cos != null ? (
            <strong>{scoreAsPercent(cos)}</strong>
          ) : (
            <span className="text-neutral-500">Không có vector trong Qdrant</span>
          )}
        </div>
      </td>
    </tr>
  );
}

function EmployeePanel({ data }: { data: EnrollmentVerificationResponse }) {
  const e = data.employee;
  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-4 mb-6">
      <h3 className="text-sm font-semibold text-primary-800 mb-3">Thông tin nhân viên</h3>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
        <div><dt className="text-neutral-500">Mã NV</dt><dd className="font-mono font-medium">{e.id}</dd></div>
        <div><dt className="text-neutral-500">Họ tên</dt><dd className="font-medium">{e.fullName}</dd></div>
        <div><dt className="text-neutral-500">Phòng ban</dt><dd>{e.department ?? '—'}</dd></div>
        <div><dt className="text-neutral-500">Chức vụ</dt><dd>{e.position ?? '—'}</dd></div>
        <div><dt className="text-neutral-500">Trạng thái đăng ký</dt><dd><Badge variant={e.enrollmentStatus}>{e.enrollmentStatus}</Badge></dd></div>
        <div><dt className="text-neutral-500">Đăng ký lúc</dt><dd>{e.enrolledAt ? new Date(e.enrolledAt).toLocaleString('vi-VN') : '—'}</dd></div>
      </dl>
    </div>
  );
}

export const EnrollmentVerificationView: FC = () => {
  const [searchParams] = useSearchParams();
  const [employeeId, setEmployeeId] = useState('');
  const [files, setFiles] = useState<FileList | null>(null);

  useEffect(() => {
    const fromUrl = searchParams.get('employeeId');
    if (fromUrl) setEmployeeId(fromUrl);
  }, [searchParams]);

  const { data: employees = [], isLoading } = useQuery({
    queryKey: ['employees'],
    queryFn: listEmployees,
  });

  const enrolled = useMemo(
    () => employees.filter((e) => e.enrollmentStatus === 'enrolled'),
    [employees],
  );

  const mutation = useMutation({
    mutationFn: () => {
      if (!employeeId || !files?.length) {
        return Promise.reject(new Error('missing'));
      }
      return runEnrollmentVerification(employeeId, files);
    },
  });

  return (
    <div className="p-6 max-w-5xl">
      <div className="page-header mb-6">
        <h1 className="page-title flex items-center gap-2">
          <FlaskConical size={22} className="text-primary-700" />
          Kiểm tra đăng ký
        </h1>
        <p className="text-neutral-600 text-sm mt-1 max-w-3xl">
          Upload ảnh bất kỳ để so khớp với pipeline nhận diện (Qdrant + embedding đã train) — không cần mở camera.
        </p>
      </div>

      <div className="card p-5 space-y-4 mb-6">
        <div>
          <label className="form-label">Chọn nhân viên đã đăng ký khuôn mặt</label>
          {isLoading ? (
            <Spinner />
          ) : (
            <select
              className="form-input mt-1"
              value={employeeId}
              onChange={(ev) => setEmployeeId(ev.target.value)}
            >
              <option value="">— Chọn —</option>
              {enrolled.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.id} — {e.fullName}
                </option>
              ))}
            </select>
          )}
          {enrolled.length === 0 && !isLoading && (
            <p className="text-xs text-amber-700 mt-2">Chưa có nhân viên nào ở trạng thái &quot;enrolled&quot;.</p>
          )}
        </div>
        <div>
          <label className="form-label">Ảnh kiểm tra (một hoặc nhiều file)</label>
          <input
            type="file"
            multiple
            accept="image/*"
            className="form-input mt-1"
            onChange={(ev) => setFiles(ev.target.files)}
          />
        </div>
        <button
          type="button"
          className="btn-primary"
          disabled={!employeeId || !files?.length || mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          {mutation.isPending ? 'Đang chạy…' : 'Chạy kiểm tra'}
        </button>
        {mutation.isError && (
          <p className="text-sm text-danger-600">{(mutation.error as Error)?.message ?? 'Lỗi'}</p>
        )}
      </div>

      {mutation.data && (
        <>
          <EmployeePanel data={mutation.data} />
          <div className="card overflow-x-auto">
            <h3 className="text-sm font-semibold text-primary-800 p-4 border-b border-neutral-100">Kết quả từng ảnh</h3>
            <table className="w-full text-left text-sm p-4">
              <thead>
                <tr className="text-neutral-500 text-xs uppercase border-b border-neutral-200">
                  <th className="pb-2 pr-2">File</th>
                  <th className="pb-2 pr-2">Mặt</th>
                  <th className="pb-2 pr-2">Chất lượng</th>
                  <th className="pb-2 pr-2">Top1 Qdrant</th>
                  <th className="pb-2">Đối chiếu NV đã chọn</th>
                </tr>
              </thead>
              <tbody>
                {mutation.data.verification.images.map((row, idx) => (
                  <ResultRow key={`${row.filename}-${idx}`} row={row} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
