import { cityZh } from './china-zh';
// Latin digits in both languages (UI kit rule), Gregorian calendar.
export function fmtDate(d: Date | string | null | undefined, locale: string, withTime = false) {
  if (!d) return '—';
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : locale !== 'ar' ? 'en-GB' : 'ar-u-nu-latn-ca-gregory', {
    timeZone: 'Asia/Riyadh', // the Worker's clock is UTC; staff and customers read Saudi time
    day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(new Date(d));
}

export const cityName = (r: { nameAr?: string | null; nameEn?: string | null; regionEn?: string | null } | null | undefined, locale: string) =>
  r ? ((locale === 'zh' ? cityZh(r.regionEn, r.nameEn) ?? r.nameEn : locale !== 'ar' ? r.nameEn : r.nameAr) ?? '—') : '—';
