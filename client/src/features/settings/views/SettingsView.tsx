import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FC } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';

import { Spinner } from '@/components/ui/spinner';
import { listAdminSettings, patchAdminSettings } from '../services/settings-api';
import type { AdminSettingRow } from '../types/settings.types';
import { SETTINGS_CATEGORY_LABEL } from '../types/settings.types';

function groupByCategory(rows: AdminSettingRow[]) {
  const order: AdminSettingRow['category'][] = ['app', 'security', 'integrations', 'ai', 'storage'];
  const map = new Map<AdminSettingRow['category'], AdminSettingRow[]>();
  for (const r of rows) {
    const list = map.get(r.category) ?? [];
    list.push(r);
    map.set(r.category, list);
  }
  return order.filter((c) => map.has(c)).map((c) => ({ category: c, rows: map.get(c)! }));
}

export const SettingsView: FC = () => {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: listAdminSettings,
  });

  const [form, setForm] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!data) return;
    const next: Record<string, string> = {};
    for (const row of data) {
      // dbValue null → hiển thị giá trị đang hiệu lực (.env/mặc định) để submit không gửi chuỗi rỗng gây 422
      next[row.key] = row.dbValue ?? row.effectiveValue;
    }
    setForm(next);
  }, [data]);

  const grouped = useMemo(() => (data ? groupByCategory(data) : []), [data]);

  const mutation = useMutation({
    mutationFn: patchAdminSettings,
    onSuccess: (rows) => {
      qc.setQueryData(['admin', 'settings'], rows);
      qc.invalidateQueries({ queryKey: ['settings', 'public'] });
    },
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate(form);
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-danger-600 text-sm">
        Không tải được cấu hình. Chỉ tài khoản admin mới xem được trang này.
      </div>
    );
  }

  return (
    <div className="p-6 max-w-4xl">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-primary-900">Cấu hình hệ thống</h1>
        <p className="text-neutral-600 text-sm mt-1">
          Các giá trị tương ứng biến môi trường (.env). Không lưu mật khẩu, JWT secret hay chuỗi kết
          nối DB/Redis — vẫn chỉnh trong file .env trên server.
        </p>
        <p className="text-neutral-500 text-xs mt-2">
          Client build: <code className="bg-neutral-100 px-1 rounded">VITE_API_BASE_URL</code> ={' '}
          {import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000'} ·{' '}
          <code className="bg-neutral-100 px-1 rounded">VITE_WS_URL</code> ={' '}
          {import.meta.env.VITE_WS_URL ?? '(mặc định cùng host API)'}
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-10">
        {grouped.map(({ category, rows }) => (
          <section key={category}>
            <h2 className="text-lg font-semibold text-primary-800 border-b border-neutral-200 pb-2 mb-4">
              {SETTINGS_CATEGORY_LABEL[category]}
            </h2>
            <div className="space-y-6">
              {rows.map((row) => (
                <div key={row.key}>
                  <label className="form-label flex flex-wrap gap-x-2 items-baseline">
                    <span>{row.label}</span>
                    <span className="text-xs font-normal text-neutral-400">({row.envVar})</span>
                  </label>
                  <input
                    className="form-input mt-1"
                    value={form[row.key] ?? ''}
                    onChange={(e) => setForm((f) => ({ ...f, [row.key]: e.target.value }))}
                    placeholder={row.effectiveValue}
                  />
                  <p className="text-xs text-neutral-500 mt-1">{row.hint}</p>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Đang hiệu lực: <span className="font-mono">{row.effectiveValue}</span>
                    {row.dbValue === null ? ' · (chưa ghi DB — dùng mặc định/.env)' : ''}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ))}

        {mutation.isError && (
          <p className="text-sm text-danger-600">
            {(mutation.error as Error)?.message ?? 'Cập nhật thất bại'}
          </p>
        )}
        {mutation.isSuccess && (
          <p className="text-sm text-emerald-700">
            Đã lưu. CORS, JWT, URL AI và tham số AI trong DB áp dụng trong vài giây (ai-server cache ~15s);
            số worker suy luận cần khởi động lại ai-server.
          </p>
        )}

        <button type="submit" disabled={mutation.isPending} className="btn-primary">
          {mutation.isPending ? (
            <>
              <Spinner size="sm" /> Đang lưu…
            </>
          ) : (
            <>
              <Save size={18} /> Lưu cấu hình
            </>
          )}
        </button>
      </form>
    </div>
  );
};
