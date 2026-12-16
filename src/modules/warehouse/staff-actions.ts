'use server';

import { revalidatePath } from 'next/cache';
import { fill, asLocale } from '@/lib/i18n';
import { requireStaff } from '@/modules/staff/session';
import type { ActionResult } from '@/ui/toast';
import { bulkIds, eachRow } from '@/modules/staff/bulk';
import { dict } from './i18n';
import { receiptSchema } from './schema';
import { recordReceipt, staffSetReceiptStatus } from './service';
import { waybillDict } from './waybill-i18n';

export type ReceiptFormState = { ok?: string; error?: string; fields?: Record<string, string> } | null;

const loc = (fd: FormData) => asLocale(fd.get('locale'));
const fields = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === 'string' && v !== '' && !k.startsWith('$')));
const ids = (fd: FormData, name: string) => fd.getAll(name).map(String).filter((v) => /^[0-9a-f-]{36}$/i.test(v)).slice(0, 30);

function refresh(locale: string) {
  revalidatePath(`/${locale}/staff/warehouse`);
  revalidatePath(`/${locale}/warehouse`);
  revalidatePath(`/${locale}/staff/tasks`); // the "incomplete goods" task follows the receipts
  revalidatePath(`/${locale}/staff`, 'layout');
}

export async function recordReceiptAction(_: ReceiptFormState, fd: FormData): Promise<ReceiptFormState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const t = dict(locale);
  const p = receiptSchema.safeParse(fields(fd));
  if (!p.success) {
    const f: Record<string, string> = {};
    for (const i of p.error.issues) f[i.path.join('.') || 'form'] ??= waybillDict(locale).errors[i.message] ?? t.errors[i.message] ?? t.errors.invalid;
    return { error: Object.values(f)[0] ?? t.errors.invalid, fields: f };
  }
  const r = await recordReceipt(st.id, p.data, ids(fd, 'photos'));
  if (!r.ok) return { error: t.errors[r.code] ?? t.errors.generic, fields: r.field ? { [r.field]: t.errors[r.code] ?? t.errors.generic } : undefined };
  refresh(locale);
  return { ok: fill(r.value.sent ? t.staff.saved : waybillDict(locale).left, { no: r.value.receiptNo }) };
}

export async function setReceiptStatusAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const id = String(fd.get('id') ?? '');
  const to = fd.get('to') === 'shipped' ? 'shipped' : 'in_stock';
  const e = dict(locale).errors;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: e.invalid };
  const r = await staffSetReceiptStatus(st.id, id, to);
  if (!r.ok) return { error: e[r.code] ?? e.generic };
  refresh(locale);
}

/** The receipt list's bulk bar (operations): `to` shipped | in_stock for every ticked reserved receipt, like the row buttons. */
export async function receiptBulkStatusAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const e = dict(locale).errors;
  const list = bulkIds(fd);
  const to = fd.get('to') === 'shipped' ? 'shipped' : fd.get('to') === 'in_stock' ? 'in_stock' : null;
  if (!list || !to) return { error: e.invalid };
  const res = await eachRow(locale, list, async (id) => {
    const r = await staffSetReceiptStatus(st.id, id, to);
    return r.ok || (e[r.code] ?? e.generic);
  });
  refresh(locale);
  return res;
}
