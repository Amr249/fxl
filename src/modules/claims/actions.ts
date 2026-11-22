'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { fill } from '@/lib/i18n';
import { requireCustomer } from '@/modules/auth/session';
import { kickOutbox } from '@/modules/notify/sender';
import { dict } from './i18n';
import { newClaimSchema } from './schema';
import { createClaim } from './service';

export type ClaimFormState = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | null;

const loc = (fd: FormData) => (fd.get('locale') === 'en' ? 'en' : 'ar');
const str = (fd: FormData, k: string) => { const v = fd.get(k); return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined; };
const ids = (fd: FormData, k: string) => fd.getAll(k).filter((v): v is string => typeof v === 'string' && v !== '');
/** "1,250.50" → "1250.50"; blank → undefined. */
const amount = (fd: FormData, k: string) => str(fd, k)?.replace(/[,\s]/g, '').replace('٫', '.');

export async function createClaimAction(_: ClaimFormState, fd: FormData): Promise<ClaimFormState> {
  const locale = loc(fd);
  const c = await requireCustomer(locale);
  const e = dict(locale).errors as Record<string, string>;
  const p = newClaimSchema.safeParse({
    shipmentId: str(fd, 'shipmentId') ?? '', kind: str(fd, 'kind'), description: str(fd, 'description') ?? '',
    claimedAmount: amount(fd, 'claimedAmount'), currency: str(fd, 'currency'), files: ids(fd, 'files'),
  });
  if (!p.success) {
    const fe: Record<string, string> = {};
    for (const i of p.error.issues) fe[String(i.path[0] ?? 'form')] ??= e[i.message] ?? e.generic;
    return { error: Object.values(fe)[0], fieldErrors: fe };
  }
  const r = await createClaim(c, p.data);
  if (!r.ok) {
    const msg = fill(e[r.code] ?? e.generic, r.vars ?? {});
    return { error: msg, fieldErrors: r.field ? { [r.field]: msg } : undefined };
  }
  kickOutbox();
  revalidatePath(`/${locale}/claims`, 'layout');
  redirect(`/${locale}/claims/${r.value.id}?sent=1`);
}
