'use server';

import { confirmVolume } from './cbm-review';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireStaff } from '@/modules/staff/session';
import type { ActionResult } from '@/ui/toast';
import { dict } from './i18n';
import { opsDict } from './ops-i18n';
import { addReceiptPhotos, consolidateReceipts, dissolveBatch, saveReceiptLines, saveWaybill, setReceiptCheck, setReceiptCondition, setReceiptOrder, setReceiptsReady, shipBatch } from './ops-service';
import { checkSchema, conditionSchema, forOrderSchema, lineSchema, photosSchema, shipBatchSchema, statementSchema, waybillSchema, type LineInput } from './schema';
import { waybillDict } from './waybill-i18n';
import { asLocale } from '@/lib/i18n';

/** `at` changes on every success, so a form can reset its uploader. */
export type OpsState = { ok?: string; error?: string; at?: number } | null;
export type WaybillState = { ok?: string; error?: string; fields?: Record<string, string> } | null;

const loc = (fd: FormData) => asLocale(fd.get('locale'));
const strings = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === 'string'));
const uuids = (fd: FormData, name: string, max = 1000) => fd.getAll(name).map(String).filter((v) => /^[0-9a-f-]{36}$/i.test(v)).slice(0, max);

/** Warehouse list, the receipt, the customer's statement, the customer portal page, the orders the goods belong to, and the ops dashboard card. */
function refresh(locale: string, o: { receiptId?: string; customerId?: string; orderIds?: (string | null | undefined)[] } = {}) {
  revalidatePath(`/${locale}/staff/warehouse`);
  revalidatePath(`/${locale}/staff`);
  revalidatePath(`/${locale}/warehouse`);
  if (o.receiptId) revalidatePath(`/${locale}/staff/warehouse/${o.receiptId}`);
  if (o.customerId) revalidatePath(`/${locale}/staff/warehouse/statement/${o.customerId}`);
  for (const id of o.orderIds ?? []) if (id) { revalidatePath(`/${locale}/staff/orders/${id}`); revalidatePath(`/${locale}/orders/${id}`); }
}
/** The "incomplete goods" task follows receipts, their lines and their order: the tasks page and the sidebar badge. */
function refreshTasks(locale: string) {
  revalidatePath(`/${locale}/staff/tasks`);
  revalidatePath(`/${locale}/staff`, 'layout');
}

/** Which order the goods of a receipt belong to. */
export async function receiptOrderAction(_: OpsState, fd: FormData): Promise<OpsState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const d = opsDict(locale);
  const p = forOrderSchema.safeParse(strings(fd));
  if (!p.success) return { error: d.errors.invalid };
  const r = await setReceiptOrder(st.id, p.data.id, p.data.orderId);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, { receiptId: p.data.id, customerId: r.value.customerId, orderIds: r.value.orderIds });
  refreshTasks(locale);
  return { ok: d.saved };
}

/** The waybill of a receipt. `fields`: the message under each wrong field. */
export async function waybillAction(_: WaybillState, fd: FormData): Promise<WaybillState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const d = opsDict(locale);
  const w = waybillDict(locale);
  const p = waybillSchema.safeParse(strings(fd));
  if (!p.success) {
    const fields: Record<string, string> = {};
    for (const i of p.error.issues) fields[String(i.path[0])] ??= w.errors[i.message] ?? dict(locale).errors[i.message] ?? d.errors.invalid;
    return { error: Object.values(fields)[0] ?? d.errors.invalid, fields };
  }
  const r = await saveWaybill(st.id, p.data);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, { receiptId: p.data.id, customerId: r.value.customerId, orderIds: r.value.orderIds });
  refreshTasks(locale);
  return { ok: r.value.sent ? w.savedSent : w.saved };
}

/** Receipt condition (ok / short / damaged) with an internal note. */
export async function receiptConditionAction(_: OpsState, fd: FormData): Promise<OpsState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const d = opsDict(locale);
  const p = conditionSchema.safeParse(strings(fd));
  if (!p.success) return { error: d.errors.invalid };
  const r = await setReceiptCondition(st.id, p.data.id, p.data.condition, p.data.conditionNote);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, { receiptId: p.data.id, customerId: r.value.customerId });
  return { ok: d.saved };
}

export async function volumeAction(_: OpsState, fd: FormData): Promise<OpsState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const c = dict(locale).check;
  const p = z.object({
    orderId: z.string().uuid(), receiptId: z.string().uuid(),
    expected: z.coerce.number().positive(), received: z.coerce.number().nonnegative(),
  }).safeParse(strings(fd));
  if (!p.success) return { error: c.volumeChanged };
  const saved = await confirmVolume(st.id, p.data);
  if (!saved) return { error: c.volumeChanged };
  refresh(locale, { receiptId: p.data.receiptId, customerId: saved.customerId, orderIds: [p.data.orderId] });
  return { ok: saved.result === 'full' ? c.volumeChecked : c.volumeSent };
}

/** Match with the order, and permits. */
export async function receiptCheckAction(_: OpsState, fd: FormData): Promise<OpsState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const d = opsDict(locale);
  const p = checkSchema.safeParse(strings(fd));
  if (!p.success) return { error: d.errors.invalid };
  const r = await setReceiptCheck(st.id, p.data);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, { receiptId: p.data.id, customerId: r.value.customerId });
  return { ok: d.saved };
}

/** Item lines of a receipt: parallel fields lineItem / lineName / lineQty / lineCondition / lineNote, one of each per row. */
export async function receiptLinesAction(_: OpsState, fd: FormData): Promise<OpsState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const d = opsDict(locale);
  const id = z.string().uuid().safeParse(fd.get('id'));
  if (!id.success) return { error: d.errors.invalid };
  const col = (k: string) => fd.getAll(k).map(String);
  const [items, names, qtys, conds, notes] = ['lineItem', 'lineName', 'lineQty', 'lineCondition', 'lineNote'].map(col);
  if (names.length > 200 || [items, qtys, conds, notes].some((c) => c.length !== names.length)) return { error: d.errors.invalid };
  const lines: LineInput[] = [];
  for (let i = 0; i < names.length; i++) {
    if (!names[i].trim()) continue; // an empty extra row
    if (!items[i] && !qtys[i].trim()) continue;
    const p = lineSchema.safeParse({ purchaseItemId: items[i] || undefined, name: names[i], qty: qtys[i].trim() || 0, condition: conds[i] || 'ok', note: notes[i] });
    if (!p.success) return { error: d.errors.invalid };
    lines.push(p.data);
  }
  const r = await saveReceiptLines(st.id, id.data, lines);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, { receiptId: id.data, customerId: r.value.customerId, orderIds: [r.value.orderId] });
  refreshTasks(locale);
  return { ok: d.saved };
}

/** More photos on a receipt, tagged with the stage they were taken at. */
export async function receiptPhotosAction(_: OpsState, fd: FormData): Promise<OpsState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const d = opsDict(locale);
  const p = photosSchema.safeParse(strings(fd));
  if (!p.success) return { error: d.errors.invalid };
  const r = await addReceiptPhotos(st.id, p.data.id, p.data.kind, uuids(fd, 'photos', 30));
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, { receiptId: p.data.id, customerId: r.value.customerId });
  refreshTasks(locale);
  return { ok: r.value.sent ? waybillDict(locale).photosSent : d.saved, at: Date.now() };
}

/** Statement page: mark the selected receipts ready / not ready, or group them into a consolidation batch. `op` comes from the pressed button. */
export async function statementAction(_: OpsState, fd: FormData): Promise<OpsState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const d = opsDict(locale);
  const p = statementSchema.safeParse({ ...strings(fd), ids: uuids(fd, 'ids') });
  if (!p.success) return { error: p.error.issues.some((i) => i.message === 'pick') ? d.errors.pick : d.errors.invalid };
  const v = p.data;
  const r = v.op === 'consolidate' ? await consolidateReceipts(st.id, v.customerId, v.ids, v.note) : await setReceiptsReady(st.id, v.customerId, v.ids, v.op === 'ready');
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, { customerId: v.customerId });
  return { ok: 'batchNo' in r.value ? `${d.batch} ${r.value.batchNo}` : d.saved };
}

/** Statement page: an open batch leaves with one of the customer's shipments. The batch and its receipts become shipped. */
export async function shipBatchAction(_: OpsState, fd: FormData): Promise<OpsState> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const d = opsDict(locale);
  const p = shipBatchSchema.safeParse(strings(fd));
  if (!p.success) return { error: d.errors.shipment };
  const r = await shipBatch(st.id, p.data.id, p.data.shipmentId);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, { customerId: r.value.customerId, orderIds: [r.value.orderId] });
  revalidatePath(`/${locale}/staff/shipments/${p.data.shipmentId}`);
  return { ok: d.saved };
}

export async function dissolveBatchAction(fd: FormData): Promise<ActionResult> {
  const locale = loc(fd);
  const st = await requireStaff(locale, ['ops']);
  const id = z.string().uuid().safeParse(fd.get('id'));
  const d = opsDict(locale);
  if (!id.success) return { error: d.errors.invalid };
  const r = await dissolveBatch(st.id, id.data);
  if (!r.ok) return { error: d.errors[r.code] ?? d.errors.generic };
  refresh(locale, { customerId: r.value.customerId });
}
