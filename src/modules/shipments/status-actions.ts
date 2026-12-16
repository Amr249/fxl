'use server';

import { revalidatePath } from 'next/cache';
import { eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema as s } from '@/db';
import { audit } from '@/modules/notify';
import { requireStaff } from '@/modules/staff/session';
import { dict } from './i18n';
import { SHIPMENT_STAGES } from './stages';
import { asLocale } from '@/lib/i18n';

// Owner settings for shipment statuses (see ./statuses.ts): stage names and custom statuses. Admin only.

export type StatusState = { ok?: string; error?: string } | null;

const loc = (fd: FormData) => asLocale(fd.get('locale'));
const name = z.string().trim().max(60);

/** The stage names, Arabic and English, in one save. A name left empty or equal to the built-in one is not stored. */
export async function saveStageNamesAction(_: StatusState, fd: FormData): Promise<StatusState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['admin']);
  const t = dict(locale).admin;
  const [ar, en] = [dict('ar').stages, dict('en').stages];
  const rows: { key: string; labelAr: string; labelEn: string }[] = [];
  for (const key of SHIPMENT_STAGES) {
    const a = name.safeParse(fd.get(`ar_${key}`) ?? '');
    const e = name.safeParse(fd.get(`en_${key}`) ?? '');
    if (!a.success || !e.success) return { error: t.errInput };
    const labelAr = a.data === ar[key] ? '' : a.data;
    const labelEn = e.data === en[key] ? '' : e.data;
    if (labelAr || labelEn) rows.push({ key, labelAr, labelEn });
  }
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(s.shipmentStageLabels).where(inArray(s.shipmentStageLabels.key, [...SHIPMENT_STAGES]));
    if (rows.length) await tx.insert(s.shipmentStageLabels).values(rows);
    await audit(tx, { actorType: 'staff', actorId: me.id, action: 'shipment.stage_names', entity: 'shipment_stage_labels', entityId: 'all', diff: rows });
  });
  revalidatePath('/', 'layout');
  return { ok: t.saved };
}

const statusSchema = z.object({
  id: z.string().regex(/^\d{1,9}$/).optional().or(z.literal('').transform(() => undefined)),
  stage: z.enum(SHIPMENT_STAGES),
  labelAr: name.min(1, { message: 'name' }),
  labelEn: name.min(1, { message: 'name' }),
  sort: z.string().trim().regex(/^\d{0,4}$/).transform((v) => Number(v || 0)),
});

/** Adds a custom status, or edits one (name, parent stage, order, shown / hidden). There is no delete: old events keep their status. */
export async function saveStatusAction(_: StatusState, fd: FormData): Promise<StatusState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['admin']);
  const t = dict(locale).admin;
  const p = statusSchema.safeParse({ id: fd.get('id') ?? '', stage: fd.get('stage'), labelAr: fd.get('labelAr') ?? '', labelEn: fd.get('labelEn') ?? '', sort: fd.get('sort') ?? '' });
  if (!p.success) return { error: p.error.issues[0].message === 'name' ? t.errName : t.errInput };
  const { id, ...v } = p.data;
  const db = await getDb();
  if (id) {
    const active = fd.get('active') === 'on';
    const done = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(s.shipmentStatuses).where(eq(s.shipmentStatuses.id, Number(id))).limit(1);
      if (!before) return false;
      await tx.update(s.shipmentStatuses).set({ ...v, active }).where(eq(s.shipmentStatuses.id, before.id));
      await audit(tx, { actorType: 'staff', actorId: me.id, action: 'shipment.status_edit', entity: 'shipment_status', entityId: String(before.id),
        diff: { from: { stage: before.stage, labelAr: before.labelAr, labelEn: before.labelEn, sort: before.sort, active: before.active }, to: { ...v, active } } });
      return true;
    });
    if (!done) return { error: t.errInput };
  } else {
    await db.transaction(async (tx) => {
      const [row] = await tx.insert(s.shipmentStatuses).values(v).returning({ id: s.shipmentStatuses.id });
      await audit(tx, { actorType: 'staff', actorId: me.id, action: 'shipment.status_add', entity: 'shipment_status', entityId: String(row.id), diff: v });
    });
  }
  revalidatePath('/', 'layout');
  return { ok: id ? t.saved : t.added };
}
