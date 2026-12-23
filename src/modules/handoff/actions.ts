'use server';

import { revalidatePath } from 'next/cache';
import { ringStaff } from '@/modules/notify/staff-bell';
import { z } from 'zod';
import { getDb } from '@/db';
import { logCrm } from '@/modules/crm/auto';
import { audit } from '@/modules/notify';
import { requireStaff } from '@/modules/staff/session';
import { HANDOFF_DEPTS, handoffDict } from './i18n';
import { canHandoff, handoffRepo } from './repo';
import { asLocale } from '@/lib/i18n';

export type HandoffFormState = { ok?: string; error?: string } | null;

const schema = z.object({
  orderId: z.string().uuid(),
  dept: z.enum(HANDOFF_DEPTS),
  staffId: z.string().uuid().optional().or(z.literal('')).transform((v) => v || null),
  note: z.string().trim().max(1000).optional().transform((v) => v || null),
});

/**
 * Hands an order to operations (shipping or purchasing), optionally to one employee, and marks the customer serious.
 * Sent again, it changes the department, the employee or the note; the first hand-over keeps its date and sender.
 */
export async function handoffAction(_: HandoffFormState, fd: FormData): Promise<HandoffFormState> {
  const locale = asLocale(fd.get('locale'));
  const me = await requireStaff(locale, ['support']);
  const d = handoffDict(locale);
  const p = schema.safeParse(Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === 'string')));
  if (!p.success) return { error: d.errors.invalid };
  const v = p.data;
  const o = await handoffRepo.order(v.orderId);
  // someone else's customer looks the same as a missing order
  if (!o || (me.role !== 'admin' && o.ownerId !== me.id)) return { error: d.errors.notFound };
  if (!canHandoff(me, o)) return { error: d.errors.locked };
  if (['draft', 'completed', 'cancelled'].includes(o.status)) return { error: d.errors.state };
  if (v.staffId && !(await handoffRepo.opsStaff()).some((s) => s.id === v.staffId)) return { error: d.errors.assignee };

  const first = !o.handoffAt;
  const db = await getDb();
  try {
    await db.transaction(async (tx) => {
      await handoffRepo.set(tx, o.id, {
        handoffDept: v.dept, assignedStaffId: v.staffId, handoffNote: v.note,
        ...(first ? { handoffAt: new Date(), handoffBy: me.id } : {}),
      });
      if (o.seriousness !== 'serious') {
        await handoffRepo.markSerious(tx, o.customerId);
        await logCrm(tx, { customerId: o.customerId, staffId: me.id, kind: 'serious' });
      }
      await audit(tx, {
        actorType: 'staff', actorId: me.id, action: first ? 'order.handoff' : 'order.handoff_change', entity: 'order', entityId: o.id,
        diff: { orderNo: o.orderNo, dept: v.dept, assignedStaffId: v.staffId, note: v.note, from: first ? null : { dept: o.handoffDept, assignedStaffId: o.assignedStaffId } },
      });
      if (first || v.staffId !== o.assignedStaffId || v.dept !== o.handoffDept) await ringStaff(tx, 'order.handoff', { ...(v.staffId ? { staffId: v.staffId } : {}), orderId: o.id, orderNo: o.orderNo, note: v.note }, { by: v.staffId ? undefined : me.id });
    });
  } catch (e) {
    console.error('[handoff]', e);
    return { error: d.errors.generic };
  }
  revalidatePath(`/${locale}/staff/orders/${o.id}`);
  revalidatePath(`/${locale}/staff/orders`);
  revalidatePath(`/${locale}/staff/customers/${o.customerId}`);
  revalidatePath(`/${locale}/staff`);
  return { ok: d.saved };
}
