'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getDb } from '@/db';
import { canOpenCustomer } from '@/modules/crm/access';
import { audit } from '@/modules/notify';
import { requireStaff } from '@/modules/staff/session';
import { askScore } from './client/openrouter';
import { aiScoreDict } from './i18n';
import { aiScoreRepo } from './repo';
import { asLocale, twoLang } from '@/lib/i18n';

export type AiScoreState = { error?: string } | null;

const COOLDOWN_MS = 60_000;

/** Scores the customer with the model and stores the answer. Advisory: the manual seriousness and the stage stay as they are. */
export async function scoreCustomerAction(_: AiScoreState, fd: FormData): Promise<AiScoreState> {
  const locale = asLocale(fd.get('locale'));
  const me = await requireStaff(locale, ['support']); // management and sales
  const d = aiScoreDict(locale);
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: d.error };
  const cur = await aiScoreRepo.current(id.data);
  if (!cur || !canOpenCustomer(me, cur.ownerId)) return { error: d.error };
  if (cur.aiScoredAt && Date.now() - cur.aiScoredAt.getTime() < COOLDOWN_MS) return { error: d.cooldown };

  const facts = await aiScoreRepo.customerFacts(id.data);
  if (!facts) return { error: d.error };
  const r = await askScore(facts, twoLang(locale));
  if (!r) return { error: d.error }; // nothing is stored on a failed call

  try {
    const db = await getDb();
    await db.transaction(async (tx) => {
      await aiScoreRepo.save(tx, id.data, { aiScore: r.score, aiReasons: r.reasons, aiNextStep: r.next_step, aiModel: r.model, aiLocale: locale });
      await audit(tx, { actorType: 'staff', actorId: me.id, action: 'customer.ai_score', entity: 'customer', entityId: id.data, diff: { score: r.score } });
    });
  } catch (e) {
    console.error('[ai-score] save', e);
    return { error: d.error };
  }
  revalidatePath(`/${locale}/staff/customers/${id.data}`);
  revalidatePath(`/${locale}/staff/customers`);
  return null;
}
