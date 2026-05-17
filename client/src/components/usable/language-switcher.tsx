import type { FC } from 'react';
import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { setAppLocale, supportedLocales, type AppLocale } from '@/i18n';
import { cn } from '@/lib/utils';

type LanguageSwitcherProps = {
  variant?: 'sidebar' | 'inline';
};

export const LanguageSwitcher: FC<LanguageSwitcherProps> = ({ variant = 'inline' }) => {
  const { t, i18n } = useTranslation('common');
  const current = (i18n.language === 'en' ? 'en' : 'vi') as AppLocale;

  const onChange = (locale: AppLocale) => {
    if (locale !== current) setAppLocale(locale);
  };

  if (variant === 'sidebar') {
    return (
      <div className="mb-3">
        <p className="text-primary-300 text-xs mb-1.5 flex items-center gap-1.5">
          <Languages size={12} aria-hidden />
          {t('language.label')}
        </p>
        <div className="flex gap-1">
          {supportedLocales.map((loc) => (
            <button
              key={loc}
              type="button"
              onClick={() => onChange(loc)}
              className={cn(
                'flex-1 text-xs py-1.5 rounded transition-colors',
                current === loc
                  ? 'bg-accent-500 text-white font-medium'
                  : 'bg-primary-600 text-primary-200 hover:bg-primary-500',
              )}
            >
              {t(`language.${loc}`)}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <label className="flex items-center gap-2 text-sm text-neutral-600">
      <Languages size={16} className="text-neutral-400" aria-hidden />
      <span className="sr-only">{t('language.label')}</span>
      <select
        className="form-input !w-auto !py-1 !text-sm"
        value={current}
        onChange={(e) => onChange(e.target.value as AppLocale)}
        aria-label={t('language.label')}
      >
        {supportedLocales.map((loc) => (
          <option key={loc} value={loc}>
            {t(`language.${loc}`)}
          </option>
        ))}
      </select>
    </label>
  );
};
