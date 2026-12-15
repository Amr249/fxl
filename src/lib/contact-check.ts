import 'server-only';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';
import { WORLD_DIAL } from './world';

/**
 * A phone number typed on sign-up, checked against the chosen country with Google's numbering rules
 * (libphonenumber): right length, a real prefix for that country, and the country's own dialing code.
 * A Saudi number under Sudan, or a number with another country's + code, is refused.
 * Returns the number in E.164 form, or null.
 */
export function checkPhone(country: string, raw: string): string | null {
  const dial = WORLD_DIAL[country];
  if (!dial) return null;
  let v = raw.replace(/[\s\-().]/g, '');
  if (v.startsWith('00')) v = '+' + v.slice(2);
  let p;
  try { p = parsePhoneNumberFromString(v, country as CountryCode); } catch { return null; }
  if (!p || !p.isValid()) return null;
  if (p.countryCallingCode !== dial) return null;
  // The field is a mobile number (codes and WhatsApp go to it): refuse numbers known to be landlines or service lines.
  const type = p.getType();
  if (type && type !== 'MOBILE' && type !== 'FIXED_LINE_OR_MOBILE') return null;
  // Countries that share a dialing code (+1, +7, +44 …): the number must belong to the chosen one when known.
  if (p.country && p.country !== country && WORLD_DIAL[p.country] !== dial) return null;
  return p.number;
}

/**
 * Can this email's domain receive mail? Looks up its MX records (falling back to an address record, as mail
 * servers do) over DNS-over-HTTPS. Catches typos and made-up domains before a code is sent. If the lookup
 * itself fails we let the address through: the one-time code is still the real proof of ownership.
 */
export async function emailDomainExists(email: string): Promise<boolean> {
  const domain = email.split('@')[1]?.toLowerCase();
  if (!domain || !domain.includes('.')) return false;
  const ask = async (type: 'MX' | 'A') => {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=${type}`, {
      headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) throw new Error(`dns ${r.status}`);
    const j = (await r.json()) as { Status: number; Answer?: { type: number; data: string }[] };
    return { status: j.Status, answers: (j.Answer ?? []).filter((a) => a.type === (type === 'MX' ? 15 : 1)) };
  };
  try {
    const mx = await ask('MX');
    if (mx.status === 3) return false; // the domain does not exist
    if (mx.answers.length) return !mx.answers.every((a) => /^0\s+\.?$/.test(a.data.trim())); // "0 ." = accepts no mail
    return (await ask('A')).answers.length > 0;
  } catch {
    return true;
  }
}
