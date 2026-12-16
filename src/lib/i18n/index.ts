import ar, { type Dict } from './ar';
import en from './en';
import zh from './zh';

export const LOCALES = ['ar', 'en', 'zh'] as const;
export type Locale = (typeof LOCALES)[number];
export type { Dict };

/** Each language in its own script, for the language menu. */
export const LANG_NAMES: Record<Locale, string> = { ar: 'العربية', en: 'English', zh: '中文' };
/** The internal (staff) system is in Arabic and English only. */
export const STAFF_LOCALES = ['ar', 'en'] as const satisfies readonly Locale[];

export function isLocale(v: string): v is Locale {
  return (LOCALES as readonly string[]).includes(v);
}

/** Any value (form field, cookie, query) to a known locale; Arabic when it is not one. */
export function asLocale(v: unknown): Locale {
  return typeof v === 'string' && isLocale(v) ? v : 'ar';
}

/**
 * For things that exist in Arabic and English only (message templates, staff texts, saved AI text): Chinese uses
 * English, anything unknown uses Arabic.
 */
export function twoLang(v: unknown): 'ar' | 'en' {
  return v === 'en' || v === 'zh' ? 'en' : 'ar';
}

/** Picks the text for the locale; Chinese falls back to English when it has none. */
export function pick<T>(locale: string, ar: T, en: T, zh?: T): T {
  return locale === 'ar' ? ar : locale === 'zh' && zh !== undefined ? zh : en;
}

/** BCP 47 tag for Intl (dates, numbers, country names). */
export function intlTag(locale: string) {
  return locale === 'zh' ? 'zh-CN' : locale === 'en' ? 'en' : 'ar';
}

export function getDict(locale: string): Dict {
  return locale === 'zh' ? zh : locale === 'en' ? en : ar;
}

export function dirOf(locale: string) {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

/** "{n} left" → fill("{n} left", { n: 3 }) */
export function fill(s: string, vars: Record<string, string | number>) {
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));
}
