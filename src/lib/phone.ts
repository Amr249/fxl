// Phone numbers are stored in E.164 form: +966547014904
import { WORLD_DIAL } from './world';

/** Dialing code per country (every country, see lib/world.ts). */
export const DIAL: Record<string, string> = WORLD_DIAL;

const E164 = /^\+[1-9]\d{7,14}$/;

/** Local number typed with a chosen country (sign-up form). */
export function toE164(country: string, raw: string): string | null {
  let d = raw.replace(/[\s\-()]/g, '');
  if (d.startsWith('+')) return E164.test(d) ? d : null;
  if (d.startsWith('00')) return toE164(country, '+' + d.slice(2));
  const dial = DIAL[country];
  if (!dial) return null;
  if (d.startsWith(dial)) d = d.slice(dial.length);
  d = d.replace(/^0+/, '');
  const out = `+${dial}${d}`;
  return E164.test(out) ? out : null;
}

/**
 * Sign-in field: a phone written any way the customer is used to.
 * Local Saudi (05…) and Sudanese (09… / 01…) numbers are recognised; others need the + code.
 */
export function guessE164(raw: string): string | null {
  const d = raw.replace(/[\s\-()]/g, '');
  if (d.startsWith('+') || d.startsWith('00')) return toE164('', d);
  if (/^05\d{8}$/.test(d) || /^5\d{8}$/.test(d)) return toE164('SA', d);
  if (/^0?(9|1)\d{8}$/.test(d)) return toE164('SD', d);
  if (/^(966|249|971|86)\d{7,12}$/.test(d)) return toE164('', '+' + d);
  return null;
}

/** +966547014904 → +966 54 701 4904-ish masking for screens: +966 •••• 4904 */
export function maskPhone(p: string) {
  return p.slice(0, 4) + ' •••• ' + p.slice(-4);
}

export function maskEmail(e: string) {
  const [u, d] = e.split('@');
  return (u.length <= 2 ? u[0] + '•' : u.slice(0, 2) + '•••') + '@' + d;
}
