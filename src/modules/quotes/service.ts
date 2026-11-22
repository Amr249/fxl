import { releaseReceipts } from '@/modules/warehouse/service';
import { inspectionMissing } from '@/modules/services/inspection/service';
import { isSimpleType } from '@/modules/services/simple/schema';
import { simpleMissing } from '@/modules/services/simple/service';
import { supplierPaymentMissing } from '@/modules/services/supplier-payment/service';
import 'server-only';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { err, ok, type Result } from '@/lib/result';
import { issueInvoiceFromQuote } from '@/modules/billing/service';
import { audit, notify, notifyStaff } from '@/modules/notify';
import { canMove, type Actor, type OrderStatus } from '@/modules/orders/machine';
import { quotesRepo, type QuoteRow } from './repo';

type Db = Awaited<ReturnType<typeof getDb>>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Thrown inside a transaction to roll it back with a message code. */
export class FlowError extends Error {
  constructor(public code: string) { super(code); }
}

/**
 * The one way to change an order's status: checks the state machine, updates only if the status is still `from`
 * (so two people clicking at once cannot both win) and writes the history row in the same transaction.
 */
export async function moveOrder(tx: Tx, m: { orderId: string; from: OrderStatus; to: OrderStatus; actor: Actor; actorId?: string | null; note?: string | null }) {
  if (!canMove(m.from, m.to, m.actor)) throw new FlowError('target');
  const r = await tx.update(s.orders).set({ status: m.to, updatedAt: new Date(), ...(m.from === 'draft' && m.to === 'awaiting_pricing' ? { submittedAt: new Date() } : {}) })
    .where(and(eq(s.orders.id, m.orderId), eq(s.orders.status, m.from))).returning({ id: s.orders.id });
  if (!r.length) throw new FlowError('state');
  await tx.insert(s.orderStatusHistory).values({ orderId: m.orderId, fromStatus: m.from, toStatus: m.to, actor: m.actor, actorId: m.actorId ?? null, note: m.note ?? null });
}

/** A sent quote past its validity date counts as expired even before anything rewrites its status. */
export function quoteState(q: Pick<QuoteRow, 'status' | 'validUntil'>, now = new Date()) {
  if (q.status === 'sent' && q.validUntil && q.validUntil.getTime() < now.getTime()) return 'expired';
  return q.status as 'sent' | 'accepted' | 'rejected' | 'expired';
}

async function run<T>(fn: (tx: Tx) => Promise<T>): Promise<Result<T>> {
  const db = await getDb();
  try {
    return ok(await db.transaction(fn));
  } catch (e) {
    if (e instanceof FlowError) return err(e.code);
    console.error('[quotes]', e);
    return err('generic');
  }
}

// ------------------------------------------------------------------ customer

/** Which required fields a draft still lacks (keys of dict.missing). */
export async function missingForDraft(orderId: string, type: string): Promise<string[]> {
  const p = await quotesRepo.draftParts(orderId);
  const miss: string[] = [];
  const need = (cond: unknown, key: string) => { if (!cond) miss.push(key); };
  if (type === 'shipping') {
    const v = p.ship;
    if (!v) return ['details'];
    need(v.cnCityId, 'cnCity');
    need(v.destCityId, 'destCity');
    need(v.mode, 'mode');
    if (v.mode === 'sea') need(v.seaMethod, 'seaMethod');
    if (v.mode === 'sea' && v.seaMethod === 'fcl') need(p.containers > 0, 'containers');
    need(v.delivery, 'delivery');
    if (v.delivery === 'port' || v.delivery === 'airport') need(v.portId, 'port');
    if (!p.receipts) need(v.packingMethod, 'packing'); // parcels in FXL's warehouse are already counted and measured
    if (v.packingMethod === 'contact') need(p.suppliers > 0, 'supplier');
  } else if (type === 'customs') {
    if (!p.customs) return ['details'];
    need(p.customs.mode, 'mode');
    need(p.customs.goodsDescription, 'goods');
  } else if (type === 'purchase') {
    if (!p.purchase) return ['details'];
    need(p.items > 0, 'items');
    need(p.purchase.destCityId, 'destCity');
  } else if (type === 'transport') {
    const v = p.transport;
    if (!v) return ['details'];
    need(v.fromCityId, 'fromCity');
    need(v.toCityId, 'toCity');
    need(v.vehicleType, 'vehicle');
    need(v.cargoDescription, 'cargo');
  } else if (isSimpleType(type)) {
    miss.push(...simpleMissing(type, p.details));
  } else if (type === 'inspection') {
    miss.push(...inspectionMissing(p.details));
  } else if (type === 'supplier_payment') {
    miss.push(...supplierPaymentMissing(p.details, p.invoiceFiles > 0));
  }
  return miss;
}

export async function submitDraft(customerId: string, orderId: string, prohibitedAck = false): Promise<Result<{ missing: string[] }>> {
  const o = await quotesRepo.order(orderId, customerId);
  if (!o) return err('notFound');
  if (o.status !== 'draft') return err('state');
  const missing = await missingForDraft(orderId, o.type);
  if (!o.prohibitedAck && !prohibitedAck) missing.push('prohibited');
  if (missing.length) return ok({ missing });
  return run(async (tx) => {
    if (!o.prohibitedAck) await tx.update(s.orders).set({ prohibitedAck: true }).where(eq(s.orders.id, orderId));
    await moveOrder(tx, { orderId, from: 'draft', to: 'awaiting_pricing', actor: 'customer', actorId: customerId });
    await notify(tx, customerId, 'order.submitted', { orderId, orderNo: o.orderNo });
    await notifyStaff(tx, 'order.submitted', { orderId, orderNo: o.orderNo });
    return { missing: [] };
  });
}

/** Customer answers a "needs action" request: message + files, order goes back to review. */
export async function respondToRequest(customerId: string, orderId: string, message: string, fileIds: string[]): Promise<Result<null>> {
  const o = await quotesRepo.order(orderId, customerId);
  if (!o) return err('notFound');
  if (o.status !== 'needs_action') return err('state');
  return run(async (tx) => {
    if (fileIds.length) // files uploaded with this order id are linked already; this covers any uploaded without one
      await tx.update(s.files).set({ orderId }).where(and(inArray(s.files.id, fileIds), eq(s.files.customerId, customerId), isNull(s.files.orderId)));
    await moveOrder(tx, { orderId, from: 'needs_action', to: 'under_review', actor: 'customer', actorId: customerId, note: message });
    await notifyStaff(tx, 'order.customer_reply', { orderId, orderNo: o.orderNo, files: fileIds.length });
    return null;
  });
}

async function ownQuote(customerId: string, quoteId: number) {
  const db = await getDb();
  const [r] = await db.select({ quote: s.quotes, order: s.orders }).from(s.quotes)
    .innerJoin(s.orders, eq(s.orders.id, s.quotes.orderId))
    .where(and(eq(s.quotes.id, quoteId), eq(s.orders.customerId, customerId))).limit(1);
  return r ?? null;
}

/** Accept: quote accepted, order accepted, invoice issued, customer + staff notified — all or nothing. */
export async function acceptQuote(customerId: string, quoteId: number): Promise<Result<{ invoiceId: string; invoiceNo: string }>> {
  const r = await ownQuote(customerId, quoteId);
  if (!r) return err('notFound');
  const state = quoteState(r.quote);
  if (state === 'expired') return err('expired');
  if (state !== 'sent' || r.order.status !== 'quote_ready') return err('state');
  return run(async (tx) => {
    const u = await tx.update(s.quotes).set({ status: 'accepted', respondedAt: new Date() })
      .where(and(eq(s.quotes.id, quoteId), eq(s.quotes.status, 'sent'))).returning({ id: s.quotes.id });
    if (!u.length) throw new FlowError('state');
    await moveOrder(tx, { orderId: r.order.id, from: 'quote_ready', to: 'accepted', actor: 'customer', actorId: customerId });
    const inv = await issueInvoiceFromQuote(tx, { quoteId, actor: 'customer', actorId: customerId });
    await notify(tx, customerId, 'quote.accepted', { orderId: r.order.id, orderNo: r.order.orderNo, quoteId, invoiceNo: inv.invoiceNo, invoiceId: inv.id }, { staff: true });
    return { invoiceId: inv.id, invoiceNo: inv.invoiceNo };
  });
}

export const REJECT_REASONS = ['price_high', 'found_other', 'timing', 'changed_plans', 'other'] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];

/** Stored as "code — free text" so staff see both the reason and the words. */
export const packReason = (code: RejectReason, text?: string | null) => (text ? `${code} — ${text}` : code);
export function unpackReason(v: string | null) {
  if (!v) return null;
  const [code, ...rest] = v.split(' — ');
  return { code: (REJECT_REASONS as readonly string[]).includes(code) ? (code as RejectReason) : null, text: (REJECT_REASONS as readonly string[]).includes(code) ? rest.join(' — ') : v };
}

export async function rejectQuote(customerId: string, quoteId: number, code: RejectReason, text: string | null): Promise<Result<null>> {
  const r = await ownQuote(customerId, quoteId);
  if (!r) return err('notFound');
  if (r.quote.status !== 'sent' || r.order.status !== 'quote_ready') return err('state');
  const reason = packReason(code, text);
  return run(async (tx) => {
    const u = await tx.update(s.quotes).set({ status: 'rejected', rejectReason: reason, respondedAt: new Date() })
      .where(and(eq(s.quotes.id, quoteId), eq(s.quotes.status, 'sent'))).returning({ id: s.quotes.id });
    if (!u.length) throw new FlowError('state');
    await moveOrder(tx, { orderId: r.order.id, from: 'quote_ready', to: 'rejected', actor: 'customer', actorId: customerId, note: reason });
    await notifyStaff(tx, 'quote.rejected', { orderId: r.order.id, orderNo: r.order.orderNo, quoteId, version: r.quote.version, reason });
    return null;
  });
}

// ------------------------------------------------------------------ staff

/** Moves staff may make with the generic form; needs_action and quote_ready have their own flows (note / quote). */
export function staffTargets(status: OrderStatus): OrderStatus[] {
  const all: OrderStatus[] = ['under_review', 'processing', 'completed', 'cancelled'];
  return all.filter((to) => canMove(status, to, 'staff'));
}

export async function staffMove(staffId: string, orderId: string, to: OrderStatus, note: string | null): Promise<Result<null>> {
  const o = await quotesRepo.order(orderId, null);
  if (!o) return err('notFound');
  const from = o.status as OrderStatus;
  if (!staffTargets(from).includes(to)) return err('target');
  return run(async (tx) => {
    await moveOrder(tx, { orderId, from, to, actor: 'staff', actorId: staffId, note });
    if (to === 'cancelled') { // nothing left to answer; warehouse parcels go back in stock
      await tx.update(s.quotes).set({ status: 'expired' }).where(and(eq(s.quotes.orderId, orderId), eq(s.quotes.status, 'sent')));
      await releaseReceipts(tx, orderId);
    }
    await notify(tx, o.customerId, 'order.status', { orderId, orderNo: o.orderNo, status: to, note });
    await audit(tx, { actorType: 'staff', actorId: staffId, action: 'order.status', entity: 'order', entityId: orderId, diff: { from, to, note } });
    return null;
  });
}

export async function requestInfo(staffId: string, orderId: string, note: string): Promise<Result<null>> {
  const o = await quotesRepo.order(orderId, null);
  if (!o) return err('notFound');
  const from = o.status as OrderStatus;
  if (!canMove(from, 'needs_action', 'staff')) return err('target');
  return run(async (tx) => {
    await moveOrder(tx, { orderId, from, to: 'needs_action', actor: 'staff', actorId: staffId, note });
    await notify(tx, o.customerId, 'order.needs_action', { orderId, orderNo: o.orderNo, note });
    await audit(tx, { actorType: 'staff', actorId: staffId, action: 'order.request_info', entity: 'order', entityId: orderId, diff: { from, to: 'needs_action', note } });
    return null;
  });
}

export const QUOTE_CURRENCIES = ['SAR', 'USD', 'SDG'] as const;
export type QuoteInput = {
  currency: (typeof QUOTE_CURRENCIES)[number]; validUntil: Date; notes: string | null;
  lines: { labelAr: string; labelEn: string; qty: number; unitPrice: number }[];
};

/** Staff can quote when the machine allows → quote_ready, or revise a quote that is still waiting for the customer. */
export const canQuote = (status: string) => status === 'quote_ready' || canMove(status as OrderStatus, 'quote_ready', 'staff');

export async function sendQuote(staffId: string, orderId: string, v: QuoteInput): Promise<Result<{ version: number }>> {
  const o = await quotesRepo.order(orderId, null);
  if (!o) return err('notFound');
  const from = o.status as OrderStatus;
  if (!canQuote(from)) return err('quoteNotAllowed');
  const lines = v.lines.map((l) => ({ ...l, amount: Math.round(l.qty * l.unitPrice * 100) / 100 }));
  const total = lines.reduce((a, l) => a + l.amount, 0);
  if (total <= 0) return err('lines');
  return run(async (tx) => {
    const prev = await tx.select({ version: s.quotes.version }).from(s.quotes).where(eq(s.quotes.orderId, orderId));
    const version = Math.max(0, ...prev.map((p) => p.version)) + 1;
    await tx.update(s.quotes).set({ status: 'expired' }).where(and(eq(s.quotes.orderId, orderId), eq(s.quotes.status, 'sent')));
    const [q] = await tx.insert(s.quotes).values({
      orderId, version, currency: v.currency, total: total.toFixed(2), validUntil: v.validUntil, status: 'sent', notes: v.notes, sentBy: staffId,
    }).returning({ id: s.quotes.id });
    await tx.insert(s.quoteLines).values(lines.map((l) => ({
      quoteId: q.id, labelAr: l.labelAr, labelEn: l.labelEn, qty: String(l.qty), unitPrice: l.unitPrice.toFixed(2), amount: l.amount.toFixed(2),
    })));
    if (from !== 'quote_ready') await moveOrder(tx, { orderId, from, to: 'quote_ready', actor: 'staff', actorId: staffId });
    else await tx.update(s.orders).set({ updatedAt: new Date() }).where(eq(s.orders.id, orderId));
    await notify(tx, o.customerId, 'quote.sent', { orderId, orderNo: o.orderNo, quoteId: q.id, version, total: total.toFixed(2), currency: v.currency });
    await audit(tx, { actorType: 'staff', actorId: staffId, action: 'quote.send', entity: 'quote', entityId: String(q.id), diff: { orderId, version, total: total.toFixed(2), currency: v.currency, lines: lines.length } });
    return { version };
  });
}
