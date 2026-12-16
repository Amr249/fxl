'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireStaff } from '@/modules/staff/session';
import { PRICE_CURRENCIES, PURCHASE_STAGES, purchasingDict } from './i18n';
import { overridePurchaseGate, savePurchaseItem, setPurchaseStage } from './service';
import { asLocale } from '@/lib/i18n';

export type PurchaseState = { ok?: string; error?: string } | null;

const loc = (fd: FormData) => asLocale(fd.get('locale'));
const fields = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === 'string'));
const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

function refresh(orderId: string) {
  for (const l of ['ar', 'en']) {
    revalidatePath(`/${l}/staff/orders/${orderId}`);
    revalidatePath(`/${l}/orders/${orderId}`);
  }
}
const fail = (locale: string, code: string): PurchaseState => {
  const e = purchasingDict(locale).errors as Record<string, string>;
  return { error: e[code] ?? e.generic };
};
async function run(locale: string, fn: () => Promise<{ ok: true; value: { orderId: string } | null } | { ok: false; code: string }>, orderId?: string): Promise<PurchaseState> {
  try {
    const r = await fn();
    if (!r.ok) return fail(locale, r.code);
    const id = orderId ?? r.value?.orderId;
    if (id) refresh(id);
    return { ok: purchasingDict(locale).saved };
  } catch (e) {
    console.error('[purchasing]', e);
    return fail(locale, 'generic');
  }
}

const stageSchema = z.object({ orderId: z.string().uuid(), stage: z.enum(PURCHASE_STAGES), note: text(500) });

/** Moves the purchase stage forward or back. The payment gate is enforced in the service. */
export async function purchaseStageAction(_: PurchaseState, fd: FormData): Promise<PurchaseState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['ops']);
  const p = stageSchema.safeParse(fields(fd));
  if (!p.success) return fail(locale, 'invalid');
  return run(locale, () => setPurchaseStage(me, p.data.orderId, p.data.stage, p.data.note), p.data.orderId);
}

/** Management: start purchasing before the invoice is paid. */
export async function purchaseOverrideAction(_: PurchaseState, fd: FormData): Promise<PurchaseState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, []);
  const id = z.string().uuid().safeParse(fd.get('orderId'));
  if (!id.success) return fail(locale, 'invalid');
  return run(locale, () => overridePurchaseGate(me, id.data), id.data);
}

const itemSchema = z.object({
  itemId: z.coerce.number().int().positive(),
  factoryName: text(200),
  productUrl: z.string().trim().max(1000).optional().transform((v) => v || null).refine((v) => v === null || /^https?:\/\/\S+$/i.test(v), 'url'),
  unitPrice: z.string().trim().optional().transform((v) => (v ? Number(v.replace(/,/g, '')) : null)).refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v < 1e11)),
  priceCurrency: z.enum(PRICE_CURRENCIES).optional(),
});

/** Factory, link and price of one product; the service keeps only what this employee may change. */
export async function purchaseItemAction(_: PurchaseState, fd: FormData): Promise<PurchaseState> {
  const locale = loc(fd);
  const me = await requireStaff(locale, ['ops', 'finance']);
  const p = itemSchema.safeParse(fields(fd));
  if (!p.success) return fail(locale, p.error.issues.some((i) => i.message === 'url') ? 'url' : 'invalid');
  const { itemId, ...v } = p.data;
  return run(locale, () => savePurchaseItem(me, itemId, v));
}
