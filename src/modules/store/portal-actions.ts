'use server';

import { revalidatePath } from 'next/cache';
import { requireCustomer } from '@/modules/auth/session';
import { kickOutbox } from '@/modules/notify/sender';
import { storeDict } from './portal-i18n';
import { createQuoteRequest, quoteRequestSchema } from './requests';
import { asLocale } from '@/lib/i18n';

export type QuoteFormState = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | null;

const str = (fd: FormData, k: string) => { const v = fd.get(k); return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined; };

/** "Request a quote" on a product page. */
export async function requestQuoteAction(_: QuoteFormState, fd: FormData): Promise<QuoteFormState> {
  const locale = asLocale(fd.get('locale'));
  const c = await requireCustomer(locale);
  const t = storeDict(locale);
  const e = t.errors;
  const p = quoteRequestSchema.safeParse({ slug: str(fd, 'slug') ?? '', quantity: str(fd, 'quantity') ?? '', note: str(fd, 'note') });
  if (!p.success) {
    const fe: Record<string, string> = {};
    for (const i of p.error.issues) fe[String(i.path[0] ?? 'form')] ??= e[i.message] ?? e.generic;
    return { error: Object.values(fe)[0], fieldErrors: fe };
  }
  let r: Awaited<ReturnType<typeof createQuoteRequest>>;
  try {
    r = await createQuoteRequest(c, p.data);
  } catch (err) {
    console.error('[store] quote request failed', err);
    return { error: e.generic };
  }
  if (!r.ok) return { error: e[r.code] ?? e.generic };
  kickOutbox();
  revalidatePath(`/${locale}/products`, 'layout');
  return { ok: t.sent };
}
