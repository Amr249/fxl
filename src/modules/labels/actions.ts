'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { asLocale } from '@/lib/i18n';
import { requireCustomer } from '@/modules/auth/session';
import { ordersRepo } from '@/modules/orders/repo';
import { quotesRepo } from '@/modules/quotes/repo';
import { ownerScope } from '@/modules/quotes/service';
import { requireStaff } from '@/modules/staff/session';
import { labelsDict } from './i18n';
import { saveLabels } from './saved';

export type LabelsState = { ok?: string; error?: string } | null;

const schema = z.object({
  orderId: z.string().uuid(),
  n: z.coerce.number().int().min(1).max(500),
  kg: z.union([z.literal(''), z.coerce.number().min(0).max(1e7)]),
  cbm: z.union([z.literal(''), z.coerce.number().min(0).max(1e5)]),
});

/** Saves the carton count, weight and volume of a shipping order, from the customer's order page or the staff one. */
export async function saveLabelsAction(_: LabelsState, fd: FormData): Promise<LabelsState> {
  const locale = asLocale(fd.get('locale'));
  const t = labelsDict(locale);
  const p = schema.safeParse({ orderId: fd.get('orderId'), n: fd.get('n'), kg: fd.get('kg') ?? '', cbm: fd.get('cbm') ?? '' });
  if (!p.success) return { error: t.invalid };
  const v = { n: p.data.n, kg: p.data.kg === '' ? 0 : p.data.kg, cbm: p.data.cbm === '' ? 0 : p.data.cbm };
  if (fd.get('side') === 'staff') {
    const me = await requireStaff(locale);
    const r = await quotesRepo.staffDetail(p.data.orderId, ownerScope(me)); // the same access as the order page
    if (!r || r.order.type !== 'shipping') return { error: t.error };
    await saveLabels(p.data.orderId, v, { type: 'staff', id: me.id });
  } else {
    const c = await requireCustomer(locale);
    const d = await ordersRepo.detail(c.id, p.data.orderId); // ownership check
    if (!d || d.order.type !== 'shipping') return { error: t.error };
    await saveLabels(p.data.orderId, v, { type: 'customer', id: c.id });
  }
  revalidatePath(`/${locale}/orders/${p.data.orderId}`);
  revalidatePath(`/${locale}/staff/orders/${p.data.orderId}`);
  return { ok: t.saved };
}
