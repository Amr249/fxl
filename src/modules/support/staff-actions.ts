'use server';

import { revalidatePath } from 'next/cache';
import { kickOutbox } from '@/modules/notify/sender';
import { requireStaff } from '@/modules/staff/session';
import type { ActionResult } from '@/ui/toast';
import { dict } from './i18n';
import { supportRepo, ticketOwnerScope } from './repo';
import { TICKET_STATUSES, staffReplySchema, type TicketStatus } from './schema';
import { staffAssignToMe, staffReply, staffSetAssignee, staffSetStatus } from './service';
import type { TicketFormState } from './actions';
import { asLocale } from '@/lib/i18n';
import { bulkIds, eachRow } from '@/modules/staff/bulk';

const ROLES = ['support', 'ops'] as const;
const loc = (fd: FormData) => asLocale(fd.get('locale'));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Every action re-checks it: a sales employee acts only on tickets of their own customers. */
const allowed = (st: { id: string; role: string }, ticketId: string) => UUID.test(ticketId) && supportRepo.staffCan(ticketId, ticketOwnerScope(st));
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
  if (!(await allowed(st, p.data.ticketId))) return { error: e.notFound ?? e.generic };
  const r = await staffReply(st, p.data);
  if (!r.ok) return { error: e[r.code] ?? e.generic };
  kickOutbox();
  revalidatePath(`/${locale}/staff/tickets`, 'layout');
  return { ok: t.staff.replied };
}

export async function staffStatusAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...ROLES]);
  const status = str(fd, 'status');
  const id = str(fd, 'ticketId');
  const e = dict(locale).errors as Record<string, string>;
  if (!id || !(TICKET_STATUSES as readonly string[]).includes(status ?? '')) return { error: e.generic };
  if (!(await allowed(st, id))) return { error: e.notFound ?? e.generic };
  const r = await staffSetStatus(st, id, status as TicketStatus);
  if (!r.ok) return { error: e[r.code] ?? e.generic };
  revalidatePath(`/${locale}/staff/tickets`, 'layout');
}

export async function staffAssignAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...ROLES]);
  const id = str(fd, 'ticketId');
  const e = dict(locale).errors as Record<string, string>;
  if (!id || !(await allowed(st, id))) return { error: e.notFound ?? e.generic };
  const r = await staffAssignToMe(st, id);
  if (!r.ok) return { error: e[r.code] ?? e.generic };
  revalidatePath(`/${locale}/staff/tickets`, 'layout');
}

/** Management only: give the ticket to another employee, or to nobody. */
export async function staffSetAssigneeAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['admin']);
  const id = str(fd, 'ticketId');
  const to = str(fd, 'assignee') ?? null;
  const e = dict(locale).errors as Record<string, string>;
  if (st.role !== 'admin' || !id || !UUID.test(id) || (to && !UUID.test(to))) return { error: e.generic };
  const r = await staffSetAssignee(st, id, to);
  if (!r.ok) return { error: e[r.code] ?? e.generic };
  revalidatePath(`/${locale}/staff/tickets`, 'layout');
}

/** The ticket list's status select and bulk bar: `status` sets the status, `cmd=assign` takes the tickets; each ticket re-checked like above. */
export async function ticketBulkAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const st = await requireStaff(locale, [...ROLES]);
  const t = dict(locale);
  const e = t.errors as Record<string, string>;
  const ids = bulkIds(fd);
  const status = str(fd, 'status');
  const assign = fd.get('cmd') === 'assign';
  if (!ids || (!assign && !(TICKET_STATUSES as readonly string[]).includes(status ?? ''))) return { error: e.generic };
  const res = await eachRow(locale, ids, async (id) => {
    if (!(await allowed(st, id))) return e.notFound ?? e.generic;
    const r = assign ? await staffAssignToMe(st, id) : await staffSetStatus(st, id, status as TicketStatus);
    return r.ok || (e[r.code] ?? e.generic);
  });
  revalidatePath(`/${locale}/staff/tickets`, 'layout');
  return res;
}
