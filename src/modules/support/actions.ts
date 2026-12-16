'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireCustomer } from '@/modules/auth/session';
import { kickOutbox } from '@/modules/notify/sender';
import type { ActionResult } from '@/ui/toast';
import { dict } from './i18n';
import { newTicketSchema, replySchema } from './schema';
import { createTicket, customerReply, customerResolve } from './service';
import { asLocale } from '@/lib/i18n';

export type TicketFormState = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | null;

const loc = (fd: FormData) => asLocale(fd.get('locale'));
const str = (fd: FormData, k: string) => { const v = fd.get(k); return typeof v === 'string' && v.trim() !== '' ? v : undefined; };
const ids = (fd: FormData, k: string) => fd.getAll(k).filter((v): v is string => typeof v === 'string' && v !== '');

function fieldErrors(issues: { path: PropertyKey[]; message: string }[], e: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? 'form')] ??= e[i.message] ?? e.generic;
  return out;
}

export async function createTicketAction(_: TicketFormState, fd: FormData): Promise<TicketFormState> {
  const locale = loc(fd);
  const c = await requireCustomer(locale);
  const e = dict(locale).errors as Record<string, string>;
  const p = newTicketSchema.safeParse({ subject: str(fd, 'subject') ?? '', category: str(fd, 'category'), orderId: str(fd, 'orderId'), body: str(fd, 'body') ?? '', files: ids(fd, 'files') });
  if (!p.success) {
    const fe = fieldErrors(p.error.issues, e);
    return { error: Object.values(fe)[0], fieldErrors: fe };
  }
  const r = await createTicket(c, p.data);
  if (!r.ok) return { error: e[r.code] ?? e.generic, fieldErrors: r.field ? { [r.field]: e[r.code] ?? e.generic } : undefined };
  kickOutbox();
  revalidatePath(`/${locale}/support`);
  redirect(`/${locale}/support/${r.value.id}?sent=1`);
}

export async function replyTicketAction(_: TicketFormState, fd: FormData): Promise<TicketFormState> {
  const locale = loc(fd);
  const c = await requireCustomer(locale);
  const t = dict(locale);
  const e = t.errors as Record<string, string>;
  const p = replySchema.safeParse({ ticketId: str(fd, 'ticketId') ?? '', body: str(fd, 'body') ?? '', files: ids(fd, 'files') });
  if (!p.success) {
    const fe = fieldErrors(p.error.issues, e);
    return { error: Object.values(fe)[0], fieldErrors: fe };
  }
  const r = await customerReply(c, p.data);
  if (!r.ok) return { error: e[r.code] ?? e.generic };
  kickOutbox();
  revalidatePath(`/${locale}/support`, 'layout');
  return { ok: t.replied };
}

export async function resolveTicketAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const c = await requireCustomer(locale);
  const id = str(fd, 'ticketId') ?? '';
  const e = dict(locale).errors as Record<string, string>;
  const r = await customerResolve(c.id, id);
  if (!r.ok) return { error: e[r.code] ?? e.generic };
  revalidatePath(`/${locale}/support`, 'layout');
}
