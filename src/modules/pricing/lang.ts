import 'server-only';
import { cookies } from 'next/headers';
import { priceLangOf } from './i18n';

// The pricing desk has its own language (Arabic or Chinese), kept in a cookie and independent of the /ar or /en in the address.
export const PRICE_LANG_COOKIE = 'fxl_price_lang';
/** An employee's name on the desk: in the Chinese version a name written in Arabic is replaced by the person's job. */
export const deskName = (u: { name: string; role: string | null }, lang: string) => (lang === 'zh' && /[\u0600-\u06FF]/.test(u.name) ? (u.role === 'pricing' ? '运价更新员' : '管理员') : u.name);
export const deskLang = async () => priceLangOf((await cookies()).get(PRICE_LANG_COOKIE)?.value);
