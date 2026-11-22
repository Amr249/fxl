import ar, { type Dict } from './ar';
import en from './en';

export const LOCALES = ['ar', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export type { Dict };

export function isLocale(v: string): v is Locale {
  return (LOCALES as readonly string[]).includes(v);
}

export function getDict(locale: string): Dict {
  return locale === 'en' ? en : ar;
}

export function dirOf(locale: string) {
  return locale === 'en' ? 'ltr' : 'rtl';
}

/** "{n} left" → fill("{n} left", { n: 3 }) */
export function fill(s: string, vars: Record<string, string | number>) {
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}
