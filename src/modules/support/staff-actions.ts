'use server';

import { revalidatePath } from 'next/cache';
import { kickOutbox } from '@/modules/notify/sender';
import { requireStaff } from '@/modules/staff/session';
import { dict } from './i18n';
import { TICKET_STATUSES, staffReplySchema, type TicketStatus } from './schema';
import { staffAssignToMe, staffReply, staffSetStatus } from './service';
import type { TicketFormState } from './actions';

const ROLES = ['support', 'ops'] as const;
const loc = (fd: FormData) => (fd.get('locale') === 'en' ? 'en' : 'ar');
const str = (fd: FormData, k: string) => { const v = fd.get(k); return typeof v === 'string' && v.trim() !== '' ? v : undefined; };

export async function staffReplyAction(_: TicketFormState, fd: FormData): Promise<TicketFormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...ROLES]);
  const t = dict(locale);
  const e = t.errors as Record<string, string>;
  const p = staffReplySchema.safeParse({
    ticketId: str(fd, 'ticketId') ?? '', body: str(fd, 'body') ?? '', after: str(fd, 'after'),
    files: fd.getAll('files').filter((v): v is string => typeof v === 'string' && v !== ''),
  });
  if (!p.success) {
    const fe: Record<string, string> = {};
    for (const i of p.error.issues) fe[String(i.path[0] ?? 'form')] ??= e[i.message] ?? e.generic;
    return { error: Object.values(fe)[0], fieldErrors: fe };
  }
  const r = await staffReply(st, p.data);
  if (!r.ok) return { error: e[r.code] ?? e.generic };
  kickOutbox();
  revalidatePath(`/${locale}/staff/tickets`, 'layout');
  return { ok: t.staff.replied };
}

export async function staffStatusAction(fd: FormData) {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...ROLES]);
  const status = str(fd, 'status');
  const id = str(fd, 'ticketId');
  if (!id || !(TICKET_STATUSES as readonly string[]).includes(status ?? '')) return;
  await staffSetStatus(st, id, status as TicketStatus);
  revalidatePath(`/${locale}/staff/tickets`, 'layout');
}

export async function staffAssignAction(fd: FormData) {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...ROLES]);
  const id = str(fd, 'ticketId');
  if (!id) return;
  await staffAssignToMe(st, id);
  revalidatePath(`/${locale}/staff/tickets`, 'layout');
}
