'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getDb } from '@/db';
import { fill, asLocale } from '@/lib/i18n';
import { audit, notifyStaff } from '@/modules/notify';
import { requireStaff } from '@/modules/staff/session';
import { closeFollowUp, syncFollowUpTask } from '@/modules/tasks/auto';
import type { ActionResult } from '@/ui/toast';
import { canAssign, canOpenCustomer } from './access';
import { logCrm } from './auto';
import { ksaDay, ksaNoon } from './dates';
import { crmDict, SERIOUSNESS, SOURCES, STAGES } from './i18n';
import { crmRepo } from './repo';

/** `goto`: the customer left the employee's list (handed to someone else), so the form sends them back to the list. */
export type CrmState = { ok?: string; error?: string; goto?: string } | null;

const loc = (fd: FormData) => asLocale(fd.get('locale'));
/** The customer file, the list, and the sidebar badge / dashboard reminder. */
function refresh(locale: string, id: string) {
  revalidatePath(`/${locale}/staff/customers/${id}`);
  revalidatePath(`/${locale}/staff/customers`);
  revalidatePath(`/${locale}/staff`, 'layout');
}

const schema = z.object({
  id: z.string().uuid(),
  stage: z.enum(STAGES),
  seriousness: z.enum(SERIOUSNESS).or(z.literal('')),
  source: z.enum(SOURCES),
  followUpAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal('')),
  ownerId: z.string().uuid().or(z.literal('')).optional(),
  note: z.string().trim().max(2000),
});

/** Stage, seriousness, source, next follow-up, owner (management and the sales manager) and an optional note, in one save. */
export async function crmSaveAction(_: CrmState, fd: FormData): Promise<CrmState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['support']);
  const d = crmDict(locale);
  const p = schema.safeParse({ ...Object.fromEntries(fd), note: fd.get('note') ?? '' });
  if (!p.success) return { error: d.error };
  const v = p.data;
  if (v.followUpAt && Number.isNaN(ksaNoon(v.followUpAt).getTime())) return { error: d.error };
  const cur = await crmRepo.current(v.id);
  if (!cur || !canOpenCustomer(me, cur.ownerId)) return { error: d.error };

  const ownerId = canAssign(me) && v.ownerId !== undefined ? v.ownerId || null : cur.ownerId;
  // a new owner must be someone who can own customers, not any id typed into the form
  if (ownerId && ownerId !== cur.ownerId && !(await crmRepo.owners()).some((o) => o.id === ownerId)) return { error: d.error };
  // the day is compared, not the instant, so an untouched date is left exactly as stored
  const followChanged = v.followUpAt !== (cur.followUpAt ? ksaDay(cur.followUpAt) : '');
  const set = {
    stage: v.stage, seriousness: v.seriousness || null, source: v.source,
    ...(followChanged ? { followUpAt: v.followUpAt ? ksaNoon(v.followUpAt) : null } : {}),
    ...(ownerId !== cur.ownerId ? { ownerId } : {}),
  };
  const db = await getDb();
  await db.transaction(async (tx) => {
    await crmRepo.update(tx, v.id, set);
    if (v.note) await crmRepo.addNote(tx, { customerId: v.id, staffId: me.id, body: v.note });
    const ev = (kind: Parameters<typeof logCrm>[1]['kind'], value?: string | null) => logCrm(tx, { customerId: v.id, staffId: me.id, kind, value });
    if (set.stage !== cur.stage) await ev('stage', set.stage);
    if (set.seriousness === 'serious' && cur.seriousness !== 'serious') await ev('serious');
    if (v.note || followChanged) await ev('follow_up');
    if (set.ownerId) await ev('assigned', set.ownerId);
    if (set.ownerId && set.ownerId !== me.id) await notifyStaff(tx, 'customer.assigned', { staffId: set.ownerId, count: 1, customerId: v.id });
    // the follow-up task follows the date and the owner as they now stand (every save, so older follow-ups get theirs too)
    await syncFollowUpTask(tx, v.id, me.id);
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'customer.crm', entity: 'customer', entityId: v.id, diff: { ...set, note: !!v.note } });
  });
  refresh(locale, v.id);
  if (!canOpenCustomer(me, ownerId)) redirect(`/${locale}/staff/customers`); // handed to someone else: back to the list
  return { ok: d.saved };
}

/** Closes the reminder without choosing a new date. */
export async function followUpDoneAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['support']);
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: crmDict(locale).error };
  const cur = await crmRepo.current(id.data);
  if (!cur || !canOpenCustomer(me, cur.ownerId)) return { error: crmDict(locale).error };
  if (!cur.followUpAt) return; // no reminder to close
  const db = await getDb();
  await db.transaction((tx) => closeFollowUp(tx, id.data, me.id));
  refresh(locale, id.data);
}

const name = z.string().trim().max(40);

/** Stage names, management only. An empty name, or the built-in one, removes the rename. */
export async function saveStagesAction(_: CrmState, fd: FormData): Promise<CrmState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['admin']);
  const d = crmDict(locale);
  const [ar, en] = [crmDict('ar').stages, crmDict('en').stages];
  const rows: Parameters<typeof crmRepo.saveStages>[1] = [];
  for (const key of STAGES) {
    const a = name.safeParse(fd.get(`ar_${key}`) ?? '');
    const e = name.safeParse(fd.get(`en_${key}`) ?? '');
    if (!a.success || !e.success) return { error: d.error };
    const labelAr = a.data === ar[key] ? '' : a.data;
    const labelEn = e.data === en[key] ? '' : e.data;
    // the table needs both names: the language left alone keeps its built-in name
    if (labelAr || labelEn) rows.push({ key, labelAr: labelAr || ar[key], labelEn: labelEn || en[key] });
  }
  const db = await getDb();
  await db.transaction(async (tx) => {
    await crmRepo.saveStages(tx, rows);
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'crm.stages', entity: 'crm_stages', entityId: 'all', diff: rows });
  });
  revalidatePath(`/${locale}/staff`, 'layout');
  return { ok: d.saved };
}

const bulkSchema = z.object({
  toId: z.string().uuid(),
  fromId: z.string().uuid().or(z.literal('')), // '' = customers nobody owns
  all: z.boolean(), // every customer of `fromId`, not only the ticked ones
  ids: z.array(z.string().uuid()).max(2000),
});

/**
 * Management hands many customers to one employee: the ticked ones (unowned, or one employee's), or every customer of
 * an employee. Each customer gets what a single assignment gives (owner, `assigned` event, follow-up task, audit row);
 * the receiving employee gets one notification for the whole operation.
 */
export async function bulkAssignAction(_: CrmState, fd: FormData): Promise<CrmState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, []); // no role listed: only admin passes
  const d = crmDict(locale);
  const p = bulkSchema.safeParse({ toId: fd.get('toId'), fromId: fd.get('fromId') ?? '', all: fd.get('all') === '1', ids: fd.getAll('ids').map(String) });
  if (!p.success) return { error: d.dist.pick };
  const { toId, all } = p.data;
  const from = p.data.fromId || null;
  if (toId === from || (all ? !from : !p.data.ids.length)) return { error: d.dist.pick };
  if (!(await crmRepo.owners()).some((o) => o.id === toId)) return { error: d.error };
  const db = await getDb();
  const n = await db.transaction(async (tx) => {
    // only customers still with the source: a stale page cannot pull customers away from someone else
    const ids = await crmRepo.lockOwned(tx, from, all ? undefined : p.data.ids);
    if (!ids.length) return 0;
    await crmRepo.bulkAssign(tx, ids, { to: toId, from, by: me.id });
    for (const id of await crmRepo.missingFollowUpTask(tx, ids)) await syncFollowUpTask(tx, id, me.id);
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'customer.bulk_assign', entity: 'staff', entityId: toId, diff: { from, all, count: ids.length } });
    if (toId !== me.id) await notifyStaff(tx, 'customer.assigned', { staffId: toId, count: ids.length });
    return ids.length;
  });
  if (!n) return { error: d.dist.none };
  revalidatePath(`/${locale}/staff/distribution`);
  revalidatePath(`/${locale}/staff/customers`);
  revalidatePath(`/${locale}/staff`, 'layout');
  return { ok: fill(d.dist.done, { n }) };
}

/**
 * Stage from the customers list: one customer (the row's stage select) or the ticked ones (the bulk bar).
 * Each customer is checked like the customer file does (the employee must be able to open it) and gets the same
 * `stage` event and audit row as a save from the file.
 */
export async function customerStageAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['support']);
  const d = crmDict(locale);
  const p = z.object({ stage: z.enum(STAGES), ids: z.array(z.string().uuid()).min(1).max(200) })
    .safeParse({ stage: fd.get('stage'), ids: fd.getAll('ids').map(String) });
  if (!p.success) return { error: d.error };
  const db = await getDb();
  let n = 0;
  for (const id of p.data.ids) {
    const cur = await crmRepo.current(id);
    if (!cur || !canOpenCustomer(me, cur.ownerId) || cur.stage === p.data.stage) continue;
    await db.transaction(async (tx) => {
      await crmRepo.update(tx, id, { stage: p.data.stage });
      await logCrm(tx, { customerId: id, staffId: me.id, kind: 'stage', value: p.data.stage });
      await audit(tx, { actorType: 'staff', actorId: me.id, action: 'customer.crm', entity: 'customer', entityId: id, diff: { stage: p.data.stage, from: 'list' } });
    });
    revalidatePath(`/${locale}/staff/customers/${id}`);
    n++;
  }
  revalidatePath(`/${locale}/staff/customers`);
  revalidatePath(`/${locale}/staff`, 'layout');
  return { ok: d.saved };
}

/** Assign the ticked customers to one employee from the list's bulk bar (management only). */
export async function customerAssignAction(fd: FormData): Promise<ActionResult> {
  const f = new FormData();
  f.set('locale', String(fd.get('locale') ?? 'ar'));
  f.set('toId', String(fd.get('toId') ?? ''));
  for (const id of fd.getAll('ids')) f.append('ids', String(id));
  // only customers nobody owns, or owned by one employee, can be moved at once by bulkAssignAction; move each by its owner
  const ids = fd.getAll('ids').map(String);
  const owners = new Map<string, string[]>();
  for (const id of ids) {
    const cur = await crmRepo.current(id);
    if (!cur) continue;
    const k = cur.ownerId ?? '';
    owners.set(k, [...(owners.get(k) ?? []), id]);
  }
  let last: CrmState = null;
  for (const [from, list] of owners) {
    if (from === f.get('toId')) continue;
    const g = new FormData();
    g.set('locale', String(f.get('locale'))); g.set('toId', String(f.get('toId'))); g.set('fromId', from);
    for (const id of list) g.append('ids', id);
    last = await bulkAssignAction(null, g);
    if (last?.error) return { error: last.error };
  }
  return { ok: last?.ok ?? crmDict(asLocale(fd.get('locale'))).saved };
}
