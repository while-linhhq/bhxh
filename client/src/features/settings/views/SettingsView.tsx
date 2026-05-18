import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FC } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';

import { Spinner } from '@/components/ui/spinner';
import { EnvOnlyFieldCard, SettingFieldRow } from '../components/setting-field-row';
import {
  ENV_ONLY_CATEGORY_ORDER,
  ENV_ONLY_PARAMS,
  SETTING_CATEGORY_ORDER,
  type SettingCategory,
} from '../config/settings-layout';
import { useSettingsNavSync, type SettingsNavId } from '../hooks/use-settings-nav-sync';
import { listAdminSettings, patchAdminSettings } from '../services/settings-api';
import type { AdminSettingRow } from '../services/settings-api';

function groupSettings(rows: AdminSettingRow[]) {
  const byCat = new Map<SettingCategory, Map<string, AdminSettingRow[]>>();
  for (const row of rows) {
    const cat = row.category as SettingCategory;
    if (!byCat.has(cat)) byCat.set(cat, new Map());
    const bySec = byCat.get(cat)!;
    if (!bySec.has(row.section)) bySec.set(row.section, []);
    bySec.get(row.section)!.push(row);
  }
  return SETTING_CATEGORY_ORDER.filter((c) => byCat.has(c)).map((category) => ({
    category,
    sections: [...byCat.get(category)!.entries()].map(([section, fields]) => ({
      section,
      fields,
    })),
  }));
}

function groupEnvOnly() {
  return ENV_ONLY_CATEGORY_ORDER.map((category) => ({
    category,
    params: ENV_ONLY_PARAMS.filter((p) => p.category === category),
  })).filter((g) => g.params.length > 0);
}

export const SettingsView: FC = () => {
  const { t } = useTranslation(['settings', 'common']);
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
      next[row.key] = row.dbValue ?? row.effectiveValue;
    }
    setForm(next);
  }, [data]);

  const grouped = useMemo(() => (data ? groupSettings(data) : []), [data]);
  const envGrouped = useMemo(() => groupEnvOnly(), []);

  const navIds = useMemo<SettingsNavId[]>(
    () => [...grouped.map((g) => g.category), 'env'],
    [grouped],
  );

  const { activeId, scrollToSection, registerNavButton } = useSettingsNavSync({
    navIds,
    enabled: !isLoading && !error && navIds.length > 0,
  });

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

  const apiUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000';
  const wsUrl = import.meta.env.VITE_WS_URL ?? t('settings:wsDefault');

  if (isLoading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }

  if (error) {
    return <div className="p-6 text-danger-600 text-sm">{t('settings:loadError')}</div>;
  }

  const navItems: { id: SettingsNavId; label: string }[] = [
    ...grouped.map((g) => ({
      id: g.category,
      label: t(`categories.${g.category}`),
    })),
    { id: 'env', label: t('envOnlyNav') },
  ];

  const renderCategoryBlock = (category: SettingCategory) => {
    const block = grouped.find((g) => g.category === category);
    if (!block) return null;
    return (
      <section
        key={category}
        id={`settings-${category}`}
        className="scroll-mt-28 space-y-6"
      >
        <div>
          <h2 className="text-xl font-semibold text-primary-900">{t(`categories.${category}`)}</h2>
          <p className="text-sm text-neutral-600 mt-1">{t(`categoryDesc.${category}`)}</p>
        </div>
        {block.sections.map(({ section, fields }) => (
          <div key={section}>
            <h3 className="text-sm font-semibold text-primary-800 mb-3 flex items-center gap-2">
              <span className="h-px flex-1 bg-neutral-200" />
              <span className="shrink-0 px-2">{t(`sections.${section}`)}</span>
              <span className="h-px flex-1 bg-neutral-200" />
            </h3>
            <div className="grid gap-4 md:grid-cols-2">
              {fields.map((row) => (
                <SettingFieldRow
                  key={row.key}
                  row={row}
                  value={form[row.key] ?? ''}
                  onChange={(v) => setForm((f) => ({ ...f, [row.key]: v }))}
                />
              ))}
            </div>
          </div>
        ))}
        {category === 'reid' ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-sm text-amber-950">
            <p className="font-medium">{t('notes.cameraTopologyTitle')}</p>
            <p className="mt-1 text-xs leading-relaxed">{t('notes.cameraTopologyBody')}</p>
          </div>
        ) : null}
      </section>
    );
  };

  return (
    <div className="p-6 max-w-7xl mx-auto pb-28">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-primary-900">{t('settings:title')}</h1>
        <p className="text-neutral-600 text-sm mt-1 max-w-3xl">{t('settings:subtitle')}</p>
        <p className="text-neutral-500 text-xs mt-2">
          <Trans
            i18nKey="settings:buildHint"
            values={{ apiUrl, wsUrl }}
            components={{ code: <code className="bg-neutral-100 px-1 rounded" /> }}
          />
        </p>
      </div>

      <div className="lg:flex gap-8 items-start">
        <nav
          className="lg:w-56 shrink-0 mb-6 lg:mb-0 lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto lg:overscroll-contain"
          aria-label={t('navTitle')}
        >
          <p className="text-xs font-semibold text-neutral-500 uppercase tracking-wide mb-2 px-1">
            {t('navTitle')}
          </p>
          <ul className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0 scroll-smooth snap-x lg:snap-none">
            {navItems.map((item) => {
              const isActive = activeId === item.id;
              return (
                <li key={item.id} className="snap-start shrink-0 lg:shrink">
                  <button
                    ref={(el) => registerNavButton(item.id, el)}
                    type="button"
                    onClick={() => scrollToSection(item.id)}
                    aria-current={isActive ? 'true' : undefined}
                    className={[
                      'relative whitespace-nowrap lg:w-full text-left text-sm px-3 py-2.5 rounded-lg',
                      'transition-[background-color,color,box-shadow,transform] duration-200 ease-out',
                      'motion-safe:active:scale-[0.98]',
                      isActive
                        ? 'bg-primary-100 text-primary-800 font-medium shadow-sm ring-1 ring-primary-200/80 lg:border-l-[3px] lg:border-l-primary-600 lg:rounded-l-md'
                        : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-800',
                    ].join(' ')}
                  >
                    {item.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <form onSubmit={onSubmit} className="flex-1 min-w-0 space-y-12">
          {grouped.map(({ category }) => renderCategoryBlock(category))}

          <section id="settings-env" className="scroll-mt-28 space-y-6">
            <div>
              <h2 className="text-xl font-semibold text-primary-900">{t('envOnlyTitle')}</h2>
              <p className="text-sm text-neutral-600 mt-1">{t('envOnlySubtitle')}</p>
            </div>
            {envGrouped.map(({ category, params }) => (
              <div key={category}>
                <h3 className="text-sm font-semibold text-primary-800 mb-3">
                  {t(`envOnlyCategories.${category}`)}
                </h3>
                <div className="grid gap-4 md:grid-cols-2">
                  {params.map((p) => (
                    <EnvOnlyFieldCard key={p.envVar} envVar={p.envVar} server={p.server} />
                  ))}
                </div>
              </div>
            ))}
          </section>

          <div className="sticky bottom-4 z-10 flex flex-wrap items-center gap-4 rounded-xl border border-neutral-200 bg-white/95 backdrop-blur p-4 shadow-md">
            {mutation.isError && (
              <p className="text-sm text-danger-600 flex-1">
                {(mutation.error as Error)?.message ?? t('settings:updateFailed')}
              </p>
            )}
            {mutation.isSuccess && (
              <p className="text-sm text-emerald-700 flex-1">{t('settings:saveSuccess')}</p>
            )}
            <button type="submit" disabled={mutation.isPending} className="btn-primary ml-auto">
              {mutation.isPending ? (
                <>
                  <Spinner size="sm" /> {t('common:actions.saving')}
                </>
              ) : (
                <>
                  <Save size={18} /> {t('settings:saveButton')}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
