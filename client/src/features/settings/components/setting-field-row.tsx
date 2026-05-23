import type { FC } from 'react';
import { useTranslation } from 'react-i18next';

import type { AdminSettingRow } from '../services/settings-api';

interface SettingFieldRowProps {
  row: AdminSettingRow;
  value: string;
  onChange: (value: string) => void;
}

function inputPropsForType(valueType: AdminSettingRow['valueType']) {
  switch (valueType) {
    case 'int':
      return { type: 'number', step: 1, min: 0 };
    case 'float01':
      return { type: 'number', step: 0.01, min: 0, max: 1 };
    case 'floatSec':
      return { type: 'number', step: 0.1, min: 0.1, max: 600 };
    default:
      return { type: 'text' as const };
  }
}

export const SettingFieldRow: FC<SettingFieldRowProps> = ({ row, value, onChange }) => {
  const { t } = useTranslation('settings');
  const inputProps = inputPropsForType(row.valueType);
  const detail = t(`fields.${row.key}.detail`, { defaultValue: '' });

  return (
    <article className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
        <div>
          <h3 className="font-medium text-neutral-900 text-sm">
            {t(`fields.${row.key}.label`)}
          </h3>
          <p className="text-xs text-neutral-400 font-mono mt-0.5">{row.envVar}</p>
        </div>
        <span
          className="text-[11px] uppercase tracking-wide px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 shrink-0"
          title={t(`applyMode.${row.applyMode}`)}
        >
          {t(`applyModeShort.${row.applyMode}`)}
        </span>
      </div>

      <input
        className="form-input font-mono text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={row.effectiveValue}
        {...inputProps}
      />

      <p className="text-xs text-neutral-600 mt-2 leading-relaxed">
        {t(`fields.${row.key}.hint`)}
      </p>
      {detail ? (
        <p className="text-xs text-neutral-500 mt-2 leading-relaxed border-t border-neutral-100 pt-2">
          {detail}
        </p>
      ) : null}

      <p className="text-[11px] text-neutral-400 mt-2 font-mono">
        {t('effectiveInline', { value: row.effectiveValue })}
        {row.dbValue === null ? ` · ${t('notInDb')}` : ''}
      </p>
    </article>
  );
};

interface EnvOnlyFieldCardProps {
  envVar: string;
  server: 'ai-server' | 'app-server' | 'both';
}

export const EnvOnlyFieldCard: FC<EnvOnlyFieldCardProps> = ({ envVar, server }) => {
  const { t } = useTranslation('settings');
  const label = t(`envOnly.${envVar}.label`, { defaultValue: envVar });
  const detail = t(`envOnly.${envVar}.detail`, { defaultValue: '' });

  return (
    <article className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/80 p-4">
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <h3 className="font-medium text-neutral-800 text-sm">{label}</h3>
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-200 text-neutral-600">
          {server}
        </span>
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
          .env
        </span>
      </div>
      <p className="text-xs font-mono text-neutral-500">{envVar}</p>
      {detail ? (
        <p className="text-xs text-neutral-600 mt-2 leading-relaxed">{detail}</p>
      ) : null}
    </article>
  );
};
