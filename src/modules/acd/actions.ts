'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireCustomer } from '@/modules/auth/session';
import { requireStaff } from '@/modules/staff/session';
import type { ActionResult } from '@/ui/toast';
import { ACD_BY, ACD_CURRENCIES, ACD_STATUSES, acdDict } from './i18n';
import { attachAcdCustomerFiles, attachAcdFiles, moveAcd, removeAcdCustomerFile, removeAcdFile, saveAcd, setAcdBy, unlockAcd } from './service';
import { asLocale } from '@/lib/i18n';

export type AcdState = { ok?: string; error?: string } | null;

const loc = (fd: FormData) => asLocale(fd.get('locale'));
const fields = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === 'string'));
const uuid = z.string().uuid();
const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const amount = z.string().trim().optional().transform((v) => (v ? Number(v.replace(/,/g, '')) : null))
  .refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v < 1e11));

/** The staff order page, the list, the tasks (page, dashboard card, badge) and the customer's order page, in both languages. */
function refresh(orderId: string) {
  for (const l of ['ar', 'en']) {
    revalidatePath(`/${l}/staff/orders/${orderId}`);
    revalidatePath(`/${l}/orders/${orderId}`);
    revalidatePath(`/${l}/staff/acd`);
    revalidatePath(`/${l}/staff/tasks`);
    revalidatePath(`/${l}/staff`, 'layout');
  }
}
const fail = (locale: string, code: string): AcdState => {
  const e = acdDict(locale).errors as Record<string, string>;
  return { error: e[code] ?? e.generic };
};
async function run<T extends { orderId?: string; id?: string }>(locale: string, orderId: string | null, fn: () => Promise<{ ok: true; value: T } | { ok: false; code: string }>): Promise<AcdState> {
  try {
    const r = await fn();
    if (!r.ok) return fail(locale, r.code);
    const id = orderId ?? r.value.orderId;
    if (id) refresh(id);
    return { ok: acdDict(locale).saved };
  } catch (e) {
    console.error('[acd]', e);
    return fail(locale, 'generic');
  }
}

/** A removed file: the refusal as it is, a general "done" otherwise ("saved" does not fit a removal). */
const removed = (r: AcdState): ActionResult => (r?.error ? { error: r.error } : undefined);

const bySchema = z.object({ orderId: uuid, by: z.enum(ACD_BY) });

/** Staff answers "who obtains the certificate" on the order page. */
export async function acdSetByAction(_: AcdState, fd: FormData): Promise<AcdState> {
  const locale = loc(fd);
  const me = await requireStaff(locale);
  const p = bySchema.safeParse(fields(fd));
  if (!p.success) return fail(locale, 'invalid');
  const r = await run(locale, p.data.orderId, () => setAcdBy({ staff: me }, p.data.orderId, p.data.by));
  // from the "new certificate" page: continue on the order, where the certificate is worked on
  if (r?.ok && fd.get('go') === 'order') redirect(`/${locale}/staff/orders/${p.data.orderId}#acd`);
  return r;
}

/** The customer answers it on their order page. */
export async function acdCustomerSetByAction(_: AcdState, fd: FormData): Promise<AcdState> {
  const locale = loc(fd);
  const c = await requireCustomer(locale);
  const p = bySchema.safeParse(fields(fd));
  if (!p.success) return fail(locale, 'invalid');
  return run(locale, p.data.orderId, () => setAcdBy({ customerId: c.id }, p.data.orderId, p.data.by));
}

const saveSchema = z.object({
  id: uuid,
  certificateNo: text(80), note: text(2000),
  assigneeId: uuid.or(z.literal('')).optional().transform((v) => (v === undefined ? undefined : v || null)),
  goodsValue: amount, freightValue: amount,
  currency: z.enum(ACD_CURRENCIES).optional().default('USD'),
});

/** Certificate number, note, assignee and the declared values; the service keeps only what this employee may change. */
export async function acdSaveAction(_: AcdState, fd: FormData): Promise<AcdState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['ops', 'finance']);
  const p = saveSchema.safeParse(fields(fd));
  if (!p.success) return fail(locale, 'invalid');
  const { id, ...v } = p.data;
  return run(locale, null, () => saveAcd(me, id, v));
}

const moveSchema = z.object({ id: uuid, to: z.enum(ACD_STATUSES), confirm: z.string().optional() });

export async function acdMoveAction(_: AcdState, fd: FormData): Promise<AcdState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['ops']);
  const p = moveSchema.safeParse(fields(fd));
  if (!p.success) return fail(locale, 'invalid');
  return run(locale, null, () => moveAcd(me, p.data.id, p.data.to, p.data.confirm === '1'));
}

export async function acdUnlockAction(_: AcdState, fd: FormData): Promise<AcdState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, []);
  const id = uuid.safeParse(fd.get('id'));
  if (!id.success) return fail(locale, 'invalid');
  return run(locale, null, () => unlockAcd(me, id.data));
}

export async function acdFilesAction(_: AcdState, fd: FormData): Promise<AcdState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['ops']);
  const p = z.object({ id: uuid, role: z.enum(['certificate', 'support']), files: z.array(uuid).min(1).max(20) })
    .safeParse({ id: fd.get('id'), role: fd.get('role'), files: fd.getAll('files').map(String) });
  if (!p.success) return fail(locale, 'files');
  return run(locale, null, () => attachAcdFiles(me, p.data.id, p.data.role, p.data.files));
}

export async function acdFileRemoveAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['ops']);
  const p = z.object({ id: uuid, fileId: uuid }).safeParse(fields(fd));
  if (!p.success) return removed(fail(locale, 'invalid'));
  return removed(await run(locale, null, () => removeAcdFile(me, p.data.id, p.data.fileId)));
}

/** The customer who obtains the certificate themself uploads it on their order page. */
export async function acdCustomerFilesAction(_: AcdState, fd: FormData): Promise<AcdState> {
  const locale = loc(fd);
  const c = await requireCustomer(locale);
  const p = z.object({ orderId: uuid, files: z.array(uuid).min(1).max(10) }).safeParse({ orderId: fd.get('orderId'), files: fd.getAll('files').map(String) });
  if (!p.success) return fail(locale, 'files');
  return run(locale, p.data.orderId, () => attachAcdCustomerFiles(c.id, p.data.orderId, p.data.files));
}

export async function acdCustomerFileRemoveAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const c = await requireCustomer(locale);
  const p = z.object({ orderId: uuid, fileId: uuid }).safeParse(fields(fd));
  if (!p.success) return removed(fail(locale, 'invalid'));
  return removed(await run(locale, p.data.orderId, () => removeAcdCustomerFile(c.id, p.data.orderId, p.data.fileId)));
}
