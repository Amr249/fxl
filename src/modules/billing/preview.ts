import 'server-only';
import { createHmac } from 'node:crypto';
import { sameHash } from '@/lib/crypto';

// A read-only link to one issued invoice. Changing the recipient address invalidates the link.
function signature(invoice: string, customer: string, email: string, expiry: number) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) return null;
  return createHmac('sha256', secret)
    .update(JSON.stringify(['invoice-preview-v1', invoice, customer, email, expiry])).digest('hex');
}

export function previewLink(url: string, invoice: string, customer: string, email: string) {
  const expiry = Date.now() + 72 * 3600_000;
  const mac = signature(invoice, customer, email, expiry);
  return mac ? `${url}/print?preview=${expiry}.${mac}` : `${url}/print?preview=login`;
}

export function validPreview(token: unknown, invoice: string, customer: string, email: string | null) {
  if (!email || typeof token !== 'string' || !/^\d{13}\.[a-f0-9]{64}$/.test(token)) return false;
  const [expiry, mac] = token.split('.');
  if (Number(expiry) <= Date.now()) return false;
  const expected = signature(invoice, customer, email, Number(expiry));
  return !!expected && sameHash(mac, expected);
}
