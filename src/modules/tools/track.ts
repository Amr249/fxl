// Tracking-number checks and tracker links, ported from the website (fxl-site/track.js). Pure, no React.

export type TrackKind = 'air' | 'container' | 'bol';

/** The independent track-trace.com pages (results come straight from the airline or shipping line). */
export const TRACKERS: Record<TrackKind, string> = {
  air: 'https://www.track-trace.com/aircargo',
  container: 'https://www.track-trace.com/container',
  bol: 'https://www.track-trace.com/bol',
};

/** IATA airline prefixes FXL customers see most (first 3 digits of the AWB). */
export const AIRLINE_PREFIXES = [
  { prefix: '176', name: 'Emirates' },
  { prefix: '065', name: 'Saudia' },
  { prefix: '157', name: 'Qatar Airways' },
  { prefix: '607', name: 'Etihad' },
  { prefix: '235', name: 'Turkish Airlines' },
  { prefix: '071', name: 'Ethiopian' },
  { prefix: '077', name: 'EgyptAir' },
  { prefix: '784', name: 'China Southern' },
  { prefix: '999', name: 'Air China' },
  { prefix: '781', name: 'China Eastern' },
  { prefix: '112', name: 'China Cargo Airlines' },
  { prefix: '160', name: 'Cathay Pacific' },
];

/** Arabic-Indic digits → Latin, upper case, no spaces. */
export const cleanNo = (v: string) => v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
  .toUpperCase().replace(/\s+/g, '');

/** ISO 6346 container check digit. */
export function containerOk(c: string) {
  if (!/^[A-Z]{4}\d{7}$/.test(c)) return false;
  const val = (ch: string) => { if (/\d/.test(ch)) return +ch; const v = ch.charCodeAt(0) - 55; return v + Math.floor((v - 1) / 10); };
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += val(c[i]) * 2 ** i;
  return (sum % 11) % 10 === +c[10];
}

type Check = { ok: false; msg: 'errAir' | 'errContainer' | 'errBol' } | { ok: true; value: string; warn?: 'warnAir' | 'warnContainer' };

export const CHECKS: Record<TrackKind, (v: string) => Check> = {
  air: (v) => {
    const d = v.replace(/-/g, '');
    if (!/^\d{11}$/.test(d)) return { ok: false, msg: 'errAir' };
    const value = `${d.slice(0, 3)}-${d.slice(3)}`;
    // IATA check digit: the 8th serial digit = first 7 serial digits mod 7
    if (+d.slice(3, 10) % 7 !== +d[10]) return { ok: true, value, warn: 'warnAir' };
    return { ok: true, value };
  },
  container: (v) => {
    if (!/^[A-Z]{4}\d{7}$/.test(v)) return { ok: false, msg: 'errContainer' };
    if (!containerOk(v)) return { ok: true, value: v, warn: 'warnContainer' };
    return { ok: true, value: v };
  },
  bol: (v) => {
    if (!/^[A-Z0-9-]{6,25}$/.test(v)) return { ok: false, msg: 'errBol' };
    return { ok: true, value: v };
  },
};
