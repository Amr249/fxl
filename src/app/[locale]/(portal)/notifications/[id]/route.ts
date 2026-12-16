import { NextResponse } from 'next/server';
import { currentCustomer } from '@/modules/auth/session';
import { notifyRepo } from '@/modules/notify/repo';
import { canonicalType, customerPath } from '@/modules/notify/templates';
import { asLocale } from '@/lib/i18n';

// Opening a notification: mark it as read, then go to the order / invoice / shipment / ticket it is about.
export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale: raw, id } = await params;
  const locale = asLocale(raw);
  const to = (path: string) => NextResponse.redirect(new URL(`/${locale}/${path}`, req.url), 303);
  const c = await currentCustomer();
  if (!c) return to('sign-in');
  const nid = Number(id);
  const n = Number.isInteger(nid) && nid > 0 ? await notifyRepo.get(c.id, nid) : null;
  if (!n) return to('notifications');
  await notifyRepo.markRead(c.id, n.id);

  const type = canonicalType(n.type);
  const p = { ...((n.payload && typeof n.payload === 'object' ? n.payload : {}) as Record<string, unknown>) };
  // Older notifications only carry the number: look the id up among the customer's own records.
  const no = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : null);
  if (!p.ticketId && no('ticketNo') && type.startsWith('ticket.')) p.ticketId = await notifyRepo.idByNumber(c.id, 'ticket', no('ticketNo')!);
  if (!p.invoiceId && no('invoiceNo') && (type.startsWith('invoice.') || type.startsWith('payment.'))) p.invoiceId = await notifyRepo.idByNumber(c.id, 'invoice', no('invoiceNo')!);
  if (!p.orderId && no('orderNo')) p.orderId = await notifyRepo.idByNumber(c.id, 'order', no('orderNo')!);
  return to(customerPath(type, p));
}
