'use server';

import { revalidatePath } from 'next/cache';
import { fill, asLocale } from '@/lib/i18n';
import { kickOutbox } from '@/modules/notify/sender';
import { requireStaff } from '@/modules/staff/session';
import type { ClaimFormState } from './actions';
import { dict } from './i18n';
import { staffClaimSchema, type StaffClaimInput } from './schema';
import { staffUpdateClaim } from './service';
import { claimsRepo } from './repo';
import { bulkIds, eachRow } from '@/modules/staff/bulk';
import type { ActionResult } from '@/ui/toast';

/** Ops and support handle claims; finance marks them paid (admin passes every check). */
const ROLES = ['ops', 'support', 'finance'] as const;
const loc = (fd: FormData) => asLocale(fd.get('locale'));
const str = (fd: FormData, k: string) => { const v = fd.get(k); return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined; };

export async function staffClaimAction(_: ClaimFormState, fd: FormData): Promise<ClaimFormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...ROLES]);
  const t = dict(locale);
  const e = t.errors as Record<string, string>;
  const p = staffClaimSchema.safeParse({
    claimId: str(fd, 'claimId') ?? '', status: str(fd, 'status'), currency: str(fd, 'currency'), note: str(fd, 'note') ?? '',
    decidedAmount: str(fd, 'decidedAmount')?.replace(/[,\s]/g, '').replace('٫', '.'),
  });
  if (!p.success) {
    const fe: Record<string, string> = {};
    for (const i of p.error.issues) fe[String(i.path[0] ?? 'form')] ??= e[i.message] ?? e.generic;
    return { error: Object.values(fe)[0], fieldErrors: fe };
  }
  const r = await staffUpdateClaim(st, p.data);
  if (!r.ok) {
    const msg = fill(e[r.code] ?? e.generic, r.vars ?? {});
    return { error: msg, fieldErrors: r.field ? { [r.field]: msg } : undefined };
  }
  if (!r.value.changed) return { ok: t.staff.nothing };
  kickOutbox();
  revalidatePath(`/${locale}/staff/claims`, 'layout');
  return { ok: t.staff.saved };
}

/**
 * The claim list's bulk bar: takes the ticked new claims into review (the one move that needs no amount or note),
 * through staffUpdateClaim like the claim page, keeping each claim's amount, currency and note.
 */
export async function claimBulkReviewAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...ROLES]);
  const t = dict(locale);
  const e = t.errors as Record<string, string>;
  const ids = bulkIds(fd);
  if (!ids) return { error: e.generic };
  let changed = false;
  const res = await eachRow(locale, ids, async (id) => {
    const cur = await claimsRepo.get(id, null);
    if (!cur) return e.notFound ?? e.generic;
    const c = cur.claim;
    const r = await staffUpdateClaim(st, { claimId: id, status: 'under_review', currency: c.currency as StaffClaimInput['currency'], note: c.staffNote ?? '', decidedAmount: undefined });
    if (!r.ok) return fill(e[r.code] ?? e.generic, r.vars ?? {});
    if (r.value.changed) changed = true;
    return true;
  }, t.staff.saved);
  if (changed) kickOutbox();
  revalidatePath(`/${locale}/staff/claims`, 'layout');
  return res;
}
