'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getDb } from '@/db';
import { audit } from '@/modules/notify';
import { requireStaff } from '@/modules/staff/session';
import { askReview } from './ai';
import { perfDict } from './i18n';
import { lastMonths } from './period';
import { perfRepo } from './repo';
import { employeeReview, reviewFacts, reviewRepo } from './review';
import { asLocale, twoLang } from '@/lib/i18n';

export type AiReviewState = { ok?: string; error?: string } | null;
const AI_COOLDOWN_MS = 60_000;

/** AI analysis of an employee's month (management only). Advisory: it is stored and shown, nothing else changes. */
export async function analysePerformanceAction(_: AiReviewState, fd: FormData): Promise<AiReviewState> {
  const locale = asLocale(fd.get('locale'));
  const me = await requireStaff(locale, []); // no role listed: only admin passes
  const d = perfDict(locale).ai;
  const p = z.object({ id: z.string().uuid(), month: z.string() }).safeParse({ id: fd.get('id'), month: fd.get('month') });
  if (!p.success || !lastMonths(12).includes(p.data.month)) return { error: d.error };
  const { id, month } = p.data;
  try {
    const who = await reviewRepo.employee(id);
    if (!who) return { error: d.error };
    const last = await reviewRepo.lastAiReviewAt(id);
    if (last && Date.now() - last.getTime() < AI_COOLDOWN_MS) return { error: d.cooldown };

    // the figures are computed again here: nothing from the browser, and nothing but numbers, goes to the model
    const r = await askReview(reviewFacts(who.role, await employeeReview(who, month)), twoLang(locale));
    if (!r) return { error: d.error }; // nothing is stored on a failed call
    const { model, ...result } = r;
    const db = await getDb();
    await db.transaction(async (tx) => {
      await reviewRepo.saveAiReview(tx, { staffId: id, month, locale, result, model, createdBy: me.id });
      await audit(tx, { actorType: 'staff', actorId: me.id, action: 'staff.ai_review', entity: 'staff', entityId: id, diff: { month, model } });
    });
  } catch (e) {
    console.error('[performance] ai review', e);
    return { error: d.error };
  }
  revalidatePath(`/${locale}/staff/performance/${id}`);
  return { ok: d.done };
}

export type CostState = { ok?: string; error?: string } | null;

const costSchema = z.object({
  orderId: z.string().uuid(),
  // empty = not recorded
  cost: z.string().trim().regex(/^\d{1,12}(\.\d{1,2})?$/).or(z.literal('')),
});

/** Direct costs of an order (the accountant and management only). The commission is counted from them. */
export async function orderCostAction(_: CostState, fd: FormData): Promise<CostState> {
  const locale = asLocale(fd.get('locale'));
  const me = await requireStaff(locale, ['finance']);
  const d = perfDict(locale).cost;
  const p = costSchema.safeParse({ orderId: fd.get('orderId'), cost: fd.get('cost') ?? '' });
  if (!p.success) return { error: d.invalid };
  const cur = await perfRepo.orderCost(p.data.orderId);
  if (!cur) return { error: d.error };
  const next = p.data.cost === '' ? null : Number(p.data.cost).toFixed(2);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await perfRepo.setCost(tx, cur.id, next);
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'order.cost', entity: 'order', entityId: cur.id, diff: { from: cur.costTotal, to: next } });
  });
  revalidatePath(`/${locale}/staff/orders/${cur.id}`);
  revalidatePath(`/${locale}/staff/performance`);
  return { ok: d.saved };
}
