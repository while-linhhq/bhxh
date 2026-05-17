import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import enAttendance from './locales/en/attendance.json';
import enAuth from './locales/en/auth.json';
import enCameras from './locales/en/cameras.json';
import enCommon from './locales/en/common.json';
import enDashboard from './locales/en/dashboard.json';
import enEmployees from './locales/en/employees.json';
import enEnrollment from './locales/en/enrollment.json';
import enNav from './locales/en/nav.json';
import enReports from './locales/en/reports.json';
import enSettings from './locales/en/settings.json';
import enStrangers from './locales/en/strangers.json';
import enTrace from './locales/en/trace.json';
import viAttendance from './locales/vi/attendance.json';
import viAuth from './locales/vi/auth.json';
import viCameras from './locales/vi/cameras.json';
import viCommon from './locales/vi/common.json';
import viDashboard from './locales/vi/dashboard.json';
import viEmployees from './locales/vi/employees.json';
import viEnrollment from './locales/vi/enrollment.json';
import viNav from './locales/vi/nav.json';
import viReports from './locales/vi/reports.json';
import viSettings from './locales/vi/settings.json';
import viStrangers from './locales/vi/strangers.json';
import viTrace from './locales/vi/trace.json';

export const LOCALE_STORAGE_KEY = 'bhxh_locale';
export const defaultLocale = 'vi' as const;
export const supportedLocales = ['vi', 'en'] as const;
export type AppLocale = (typeof supportedLocales)[number];

export const i18nNamespaces = [
  'common',
  'nav',
  'auth',
  'dashboard',
  'employees',
  'attendance',
  'cameras',
  'trace',
  'strangers',
  'reports',
  'settings',
  'enrollment',
] as const;

const resources = {
  vi: {
    common: viCommon,
    nav: viNav,
    auth: viAuth,
    dashboard: viDashboard,
    employees: viEmployees,
    attendance: viAttendance,
    cameras: viCameras,
    trace: viTrace,
    strangers: viStrangers,
    reports: viReports,
    settings: viSettings,
    enrollment: viEnrollment,
  },
  en: {
    common: enCommon,
    nav: enNav,
    auth: enAuth,
    dashboard: enDashboard,
    employees: enEmployees,
    attendance: enAttendance,
    cameras: enCameras,
    trace: enTrace,
    strangers: enStrangers,
    reports: enReports,
    settings: enSettings,
    enrollment: enEnrollment,
  },
} as const;

function getStoredLocale(): AppLocale {
  try {
    const raw = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (raw === 'vi' || raw === 'en') return raw;
  } catch {
    /* private mode */
  }
  return defaultLocale;
}

export function setAppLocale(locale: AppLocale): void {
  localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  document.documentElement.lang = locale;
  void i18n.changeLanguage(locale);
}

void i18n.use(initReactI18next).init({
  lng: getStoredLocale(),
  fallbackLng: defaultLocale,
  supportedLngs: [...supportedLocales],
  ns: [...i18nNamespaces],
  defaultNS: 'common',
  resources,
  interpolation: { escapeValue: false },
});

document.documentElement.lang = i18n.language;

export { i18n };
export { useTranslation, Trans } from 'react-i18next';
