import { releaseReceipts } from '@/modules/warehouse/service';
import { ringStaff } from '@/modules/notify/staff-bell';
import { inspectionMissing } from '@/modules/services/inspection/service';
import { isSimpleType } from '@/modules/services/simple/schema';
import { simpleMissing } from '@/modules/services/simple/service';
import { payeeMissing, supplierPayOf } from '@/modules/services/supplier-payment/payee';
import { supplierPaymentMissing } from '@/modules/services/supplier-payment/service';
import 'server-only';
import { and, eq, gt, inArray, isNull, ne, or } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { err, ok, type Result } from '@/lib/result';
import { issueInvoiceFromQuote } from '@/modules/billing/service';
import { autoStage } from '@/modules/crm/auto';
import { audit, notify, notifyStaff } from '@/modules/notify';
import { missingDocs } from '@/modules/orders/docs-repo';
import { DOC_FIELD, docsAtSend } from '@/modules/orders/required-docs';
import { canMove, ORDER_STATUSES, type Actor, type OrderStatus } from '@/modules/orders/machine';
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
export async function moveOrder(tx: Tx, m: { orderId: string; from: OrderStatus; to: OrderStatus; actor: Actor; actorId?: string | null; note?: string | null; force?: boolean }) {
  // force: an employee sets the status by hand (staffMove); any status may follow any other
  if (!(m.force && m.actor === 'staff') && !canMove(m.from, m.to, m.actor)) throw new FlowError('target');
  const r = await tx.update(s.orders).set({ status: m.to, updatedAt: new Date(), ...(m.from === 'draft' && m.to === 'awaiting_pricing' ? { submittedAt: new Date() } : {}) })
    .where(and(eq(s.orders.id, m.orderId), eq(s.orders.status, m.from))).returning({ id: s.orders.id });
  if (!r.length) throw new FlowError('state');
  await tx.insert(s.orderStatusHistory).values({ orderId: m.orderId, fromStatus: m.from, toStatus: m.to, actor: m.actor, actorId: m.actorId ?? null, note: m.note ?? null });
}

export type QuoteState = 'sent' | 'accepted' | 'rejected' | 'expired' | 'pending';
/**
 * A sent quote past its validity date counts as expired even before anything rewrites its status.
 * `pending` = waiting for management to approve a discount (never reaches the customer).
 */
export function quoteState(q: Pick<QuoteRow, 'status' | 'validUntil'>, now = new Date()): QuoteState {
  if (q.status === 'sent' && q.validUntil && q.validUntil.getTime() < now.getTime()) return 'expired';
  return (['sent', 'accepted', 'rejected', 'expired', 'pending'] as const).find((x) => x === q.status) ?? 'expired';
}

/** True when the quote is one the customer may see and answer (not waiting for, or refused by, management). */
const reachedCustomer = (q: Pick<QuoteRow, 'status' | 'approval'>) => q.status !== 'pending' && q.approval !== 'pending' && q.approval !== 'rejected';

const round2 = (n: number) => Math.round(n * 100) / 100;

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

/**
 * An employee doing the customer's step for them (agreed by phone, WhatsApp…). The rules are the customer's own; the
 * history row and the audit log name the employee. `note` is the line shown in the order's history.
 */
export type OnBehalf = { id: string; note: string; how?: string };
const actorOf = (customerId: string, by?: OnBehalf) => (by ? { actor: 'staff' as const, actorId: by.id } : { actor: 'customer' as const, actorId: customerId });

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
    if (v.packingMethod === 'contact') need(p.suppliers > 0, 'supplier');
    miss.push(...(await missingDocs(orderId, docsAtSend(v.packingMethod, v.mode === 'sea' && v.seaMethod === 'lcl'))).map((k) => DOC_FIELD[k]));
    const pay = supplierPayOf(p.details);
    if (pay && payeeMissing(pay).length) miss.push('supplierPay');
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

export async function submitDraft(customerId: string, orderId: string, prohibitedAck = false, by?: OnBehalf): Promise<Result<{ missing: string[] }>> {
  const o = await quotesRepo.order(orderId, customerId);
  if (!o) return err('notFound');
  if (o.status !== 'draft') return err('state');
  const missing = await missingForDraft(orderId, o.type);
  if (!o.prohibitedAck && !prohibitedAck) missing.push('prohibited');
  if (missing.length) return ok({ missing });
  return run(async (tx) => {
    if (!o.prohibitedAck) await tx.update(s.orders).set({ prohibitedAck: true }).where(eq(s.orders.id, orderId));
    await moveOrder(tx, { orderId, from: 'draft', to: 'awaiting_pricing', ...actorOf(customerId, by), note: by?.note });
    if (by) await audit(tx, { actorType: 'staff', actorId: by.id, action: 'order.submit', entity: 'order', entityId: orderId, diff: { from: 'draft', to: 'awaiting_pricing', onBehalf: true } });
    await notify(tx, customerId, 'order.submitted', { orderId, orderNo: o.orderNo });
    await notifyStaff(tx, 'order.submitted', { orderId, orderNo: o.orderNo }, { by: by?.id });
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

/** Accept: quote accepted, order accepted, invoice made for the accountant to approve (the customer gets it when staff send it), customer + staff notified — all or nothing. */
export async function acceptQuote(customerId: string, quoteId: number, by?: OnBehalf): Promise<Result<{ invoiceId: string; invoiceNo: string }>> {
  const r = await ownQuote(customerId, quoteId);
  if (!r || !reachedCustomer(r.quote)) return err('notFound');
  const state = quoteState(r.quote);
  if (state === 'expired') return err('expired');
  if (state !== 'sent' || r.order.status !== 'quote_ready') return err('state');
  return run(async (tx) => {
    // the validity is checked again in the update itself, so a quote cannot be accepted the second after it lapses
    const u = await tx.update(s.quotes).set({ status: 'accepted', respondedAt: new Date() })
      .where(and(eq(s.quotes.id, quoteId), eq(s.quotes.status, 'sent'), or(isNull(s.quotes.validUntil), gt(s.quotes.validUntil, new Date()))))
      .returning({ id: s.quotes.id });
    if (!u.length) throw new FlowError('state');
    // a revision still waiting for approval is void once the customer accepted the current quote
    await tx.update(s.quotes).set({ status: 'expired' }).where(and(eq(s.quotes.orderId, r.order.id), eq(s.quotes.status, 'pending')));
    await moveOrder(tx, { orderId: r.order.id, from: 'quote_ready', to: 'accepted', ...actorOf(customerId, by), note: by?.note });
    if (by) await audit(tx, { actorType: 'staff', actorId: by.id, action: 'quote.accept', entity: 'quote', entityId: String(quoteId), diff: { orderId: r.order.id, version: r.quote.version, total: r.quote.total, currency: r.quote.currency, how: by.how, onBehalf: true } });
    await autoStage(tx, customerId, 'confirmed');
    const inv = await issueInvoiceFromQuote(tx, { quoteId, ...actorOf(customerId, by) });
    await notify(tx, customerId, 'quote.accepted', { orderId: r.order.id, orderNo: r.order.orderNo, quoteId }, { staff: true, by: by?.id });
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

export async function rejectQuote(customerId: string, quoteId: number, code: RejectReason, text: string | null, by?: OnBehalf): Promise<Result<null>> {
  const r = await ownQuote(customerId, quoteId);
  if (!r || !reachedCustomer(r.quote)) return err('notFound');
  if (quoteState(r.quote) !== 'sent' || r.order.status !== 'quote_ready') return err('state');
  const reason = packReason(code, text);
  return run(async (tx) => {
    const u = await tx.update(s.quotes).set({ status: 'rejected', rejectReason: reason, respondedAt: new Date() })
      .where(and(eq(s.quotes.id, quoteId), eq(s.quotes.status, 'sent'))).returning({ id: s.quotes.id });
    if (!u.length) throw new FlowError('state');
    await moveOrder(tx, { orderId: r.order.id, from: 'quote_ready', to: 'rejected', ...actorOf(customerId, by), note: by ? packReason(code, [text, by.note].filter(Boolean).join(' · ')) : reason });
    if (by) {
      await notify(tx, customerId, 'order.status', { orderId: r.order.id, orderNo: r.order.orderNo, status: 'rejected' }, { bell: false });
      await audit(tx, { actorType: 'staff', actorId: by.id, action: 'quote.reject', entity: 'quote', entityId: String(quoteId), diff: { orderId: r.order.id, version: r.quote.version, reason, how: by.how, onBehalf: true } });
    }
    await notifyStaff(tx, 'quote.rejected', { orderId: r.order.id, orderNo: r.order.orderNo, quoteId, version: r.quote.version, reason }, { by: by?.id });
    return null;
  });
}

// ------------------------------------------------------------------ staff

export type StaffRef = { id: string; role: string };
/** Sales staff (`support`) only work on orders of their own customers; admin and operations on all. */
export const ownerScope = (st: StaffRef) => (st.role === 'support' ? st.id : null);

/** The order, or null when it does not exist or belongs to another sales employee's customer. */
async function staffOrder(st: StaffRef, orderId: string) {
  return (await quotesRepo.staffDetail(orderId, ownerScope(st)))?.order ?? null;
}

/**
 * Statuses staff may set by hand (order page and the orders list): every status except the current one.
 * FXL deals with customers on WhatsApp too, so the team decides the status; the history row names the employee.
 * `accepted` records the customer's yes to the open quote (invoice issued as when the customer accepts in the portal);
 * `quote_ready` and `accepted` need a quote first, since the customer would see the price and the invoice comes from it.
 */
export function staffTargets(status: OrderStatus): OrderStatus[] {
  return ORDER_STATUSES.filter((to) => to !== status);
}

export async function staffMove(st: StaffRef, orderId: string, to: OrderStatus, note: string | null): Promise<Result<null>> {
  const o = await staffOrder(st, orderId);
  if (!o) return err('notFound');
  const from = o.status as OrderStatus;
  if (!staffTargets(from).includes(to)) return err('target');
  if (to === 'accepted' || to === 'quote_ready') {
    const versions = await quotesRepo.versions(orderId);
    const open = versions.find((q) => quoteState(q) === 'sent');
    const done = versions.find((q) => q.status === 'accepted');
    if (to === 'accepted' && !done) {
      if (!open) return err('needQuote');
      // the customer's yes goes through acceptQuote, which starts from quote_ready
      if (from !== 'quote_ready') {
        const r0 = await run(async (tx) => { await moveOrder(tx, { orderId, from, to: 'quote_ready', actor: 'staff', actorId: st.id, force: true }); return null; });
        if (!r0.ok) return r0;
      }
      const r = await acceptQuote(o.customerId, open.id, { id: st.id, note: note ?? '' });
      return r.ok ? ok(null) : r;
    }
    if (to === 'quote_ready' && !open) return err('needQuote');
  }
  return run(async (tx) => {
    await moveOrder(tx, { orderId, from, to, actor: 'staff', actorId: st.id, note, force: true });
    if (to === 'cancelled') { // nothing left to answer; warehouse parcels go back in stock
      await tx.update(s.quotes).set({ status: 'expired' }).where(and(eq(s.quotes.orderId, orderId), inArray(s.quotes.status, ['sent', 'pending'])));
      await releaseReceipts(tx, orderId);
    }
    if (to === 'under_review') await autoStage(tx, o.customerId, 'replied', { staffId: st.id });
    await notify(tx, o.customerId, 'order.status', { orderId, orderNo: o.orderNo, status: to, note }, { by: st.id });
    await audit(tx, { actorType: 'staff', actorId: st.id, action: 'order.status', entity: 'order', entityId: orderId, diff: { from, to, note } });
    return null;
  });
}

export async function requestInfo(st: StaffRef, orderId: string, note: string): Promise<Result<null>> {
  const o = await staffOrder(st, orderId);
  if (!o) return err('notFound');
  const from = o.status as OrderStatus;
  if (!canMove(from, 'needs_action', 'staff')) return err('target');
  return run(async (tx) => {
    await moveOrder(tx, { orderId, from, to: 'needs_action', actor: 'staff', actorId: st.id, note });
    await autoStage(tx, o.customerId, 'replied', { staffId: st.id });
    await notify(tx, o.customerId, 'order.needs_action', { orderId, orderNo: o.orderNo, note }, { by: st.id });
    await audit(tx, { actorType: 'staff', actorId: st.id, action: 'order.request_info', entity: 'order', entityId: orderId, diff: { from, to: 'needs_action', note } });
    return null;
  });
}

export const QUOTE_CURRENCIES = ['USD', 'CNY', 'SAR', 'SDG'] as const;
export type QuoteInput = {
  currency: (typeof QUOTE_CURRENCIES)[number]; validUntil: Date; notes: string | null; discount: number;
  lines: { labelAr: string; labelEn: string; qty: number; unitPrice: number }[];
};

/** Staff can quote when the machine allows → quote_ready, or revise a quote that is still waiting for the customer. */
export const canQuote = (status: string) => status === 'quote_ready' || canMove(status as OrderStatus, 'quote_ready', 'staff');

/**
 * The discount is stored as one negative line, so the lines always add up to the total and the invoice
 * (copied from the lines on acceptance) carries the discount too. `listTotal` keeps the price before it.
 */
const DISCOUNT_LINE = { labelAr: 'خصم', labelEn: 'Discount' };
export const isDiscountLine = (l: { amount: string }) => Number(l.amount) < 0;

/**
 * The one place a quote reaches the customer (a normal send, or management approving a discount):
 * the previous open version expires, the order moves to quote_ready, the customer is notified and their stage follows.
 */
async function deliverQuote(tx: Tx, q: { id: number; version: number; total: string; currency: string; sentBy: string | null; validUntil: Date | null },
  o: { id: string; status: string; customerId: string; orderNo: string }, actorId: string) {
  await tx.update(s.quotes).set({ status: 'expired' }).where(and(eq(s.quotes.orderId, o.id), eq(s.quotes.status, 'sent'), ne(s.quotes.id, q.id)));
  const from = o.status as OrderStatus;
  if (from !== 'quote_ready') await moveOrder(tx, { orderId: o.id, from, to: 'quote_ready', actor: 'staff', actorId });
  else await tx.update(s.orders).set({ updatedAt: new Date() }).where(eq(s.orders.id, o.id));
  await notify(tx, o.customerId, 'quote.sent', { orderId: o.id, orderNo: o.orderNo, quoteId: q.id, version: q.version, total: q.total, currency: q.currency, validUntil: q.validUntil?.toISOString() });
  await autoStage(tx, o.customerId, 'quote_sent', { staffId: q.sentBy, claim: true });
}

/**
 * New quote version. Without a discount (or written by management) it goes straight to the customer.
 * A discount by anyone else is saved as `pending`: the customer sees nothing and the current quote stays open
 * until management approves it (approveQuote).
 *
 * Sale-price change: the same wait applies when a non-admin prices the order LOWER than the last quote the customer
 * received (totals before discount, same currency). ASSUMPTION: there is no price list in the system yet, so the
 * previous quote is the only baseline; a first quote, a higher price, or a quote in another currency is not compared.
 * `baseTotal` keeps the previous price so the approvals page shows old, new and the difference.
 */
export async function sendQuote(st: StaffRef, orderId: string, v: QuoteInput): Promise<Result<{ version: number; pending: boolean; price: boolean; quoteId: number; customerId: string }>> {
  if (!(await staffOrder(st, orderId))) return err('notFound');
  const lines = v.lines.map((l) => ({ ...l, amount: round2(l.qty * l.unitPrice) }));
  const listTotal = round2(lines.reduce((a, l) => a + l.amount, 0));
  if (listTotal <= 0) return err('lines');
  const discount = round2(v.discount);
  const total = round2(listTotal - discount);
  if (discount < 0 || total <= 0) return err('discount');
  const admin = st.role === 'admin';
  return run(async (tx) => {
    // lock the order: two quotes sent at once must not get the same version or both stay open
    const [o] = await tx.select().from(s.orders).where(eq(s.orders.id, orderId)).for('update');
    if (!o) throw new FlowError('notFound');
    if (!canQuote(o.status)) throw new FlowError('quoteNotAllowed');
    const prev = await tx.select({ version: s.quotes.version, status: s.quotes.status, approval: s.quotes.approval, currency: s.quotes.currency, total: s.quotes.total, listTotal: s.quotes.listTotal })
      .from(s.quotes).where(eq(s.quotes.orderId, orderId));
    const version = Math.max(0, ...prev.map((p) => p.version)) + 1;
    const last = prev.filter(reachedCustomer).sort((a, b) => b.version - a.version)[0];
    const base = last && last.currency === v.currency ? Number(last.listTotal ?? last.total) : null;
    const price = !admin && base !== null && listTotal < base;
    const pending = !admin && (discount > 0 || price);
    // an earlier request still waiting for approval is replaced by this one
    await tx.update(s.quotes).set({ status: 'expired' }).where(and(eq(s.quotes.orderId, orderId), eq(s.quotes.status, 'pending')));
    const [q] = await tx.insert(s.quotes).values({
      orderId, version, currency: v.currency, total: total.toFixed(2), listTotal: listTotal.toFixed(2), discount: discount.toFixed(2),
      validUntil: v.validUntil, status: pending ? 'pending' : 'sent', notes: v.notes, sentBy: st.id,
      approval: pending ? 'pending' : discount > 0 ? 'approved' : 'none',
      baseTotal: price ? base!.toFixed(2) : null,
      ...(discount > 0 && admin ? { approvedBy: st.id, approvedAt: new Date() } : {}),
    }).returning({ id: s.quotes.id });
    const rows = lines.map((l) => ({ quoteId: q.id, labelAr: l.labelAr, labelEn: l.labelEn, qty: String(l.qty), unitPrice: l.unitPrice.toFixed(2), amount: l.amount.toFixed(2) }));
    if (discount > 0) rows.push({ quoteId: q.id, ...DISCOUNT_LINE, qty: '1', unitPrice: (-discount).toFixed(2), amount: (-discount).toFixed(2) });
    await tx.insert(s.quoteLines).values(rows);
    if (!pending) await deliverQuote(tx, { id: q.id, version, total: total.toFixed(2), currency: v.currency, sentBy: st.id, validUntil: v.validUntil }, o, st.id);
    await audit(tx, {
      actorType: 'staff', actorId: st.id, action: pending ? 'quote.request_approval' : 'quote.send', entity: 'quote', entityId: String(q.id),
      diff: { orderId, version, listTotal: listTotal.toFixed(2), discount: discount.toFixed(2), total: total.toFixed(2), currency: v.currency, lines: lines.length, ...(price ? { baseTotal: base!.toFixed(2) } : {}) },
    });
    if (pending) await ringStaff(tx, 'quote.approval', { orderId, orderNo: o.orderNo, quoteId: q.id, total: total.toFixed(2), currency: v.currency }, { by: st.id });
    return { version, pending, price, quoteId: q.id, customerId: o.customerId };
  });
}

// ------------------------------------------------------------------ discount / sale-price approval (management)

/** Quote + its order, both locked, when the quote is still waiting for approval. */
async function pendingQuote(tx: Tx, quoteId: number) {
  const [r] = await tx.select({ quote: s.quotes, order: s.orders }).from(s.quotes)
    .innerJoin(s.orders, eq(s.orders.id, s.quotes.orderId)).where(eq(s.quotes.id, quoteId)).for('update');
  if (!r) throw new FlowError('notFound');
  if (r.quote.status !== 'pending' || r.quote.approval !== 'pending') throw new FlowError('state');
  return r;
}

/** Management approves the discount or the lower price: the quote goes to the customer exactly like a normal send. */
export async function approveQuote(st: StaffRef, quoteId: number, note: string | null): Promise<Result<{ orderId: string; version: number }>> {
  if (st.role !== 'admin') return err('forbidden');
  return run(async (tx) => {
    const { quote: q, order: o } = await pendingQuote(tx, quoteId);
    if (!canQuote(o.status)) throw new FlowError('quoteNotAllowed');
    if (q.validUntil && q.validUntil.getTime() < Date.now()) throw new FlowError('validityPassed');
    await tx.update(s.quotes).set({ status: 'sent', approval: 'approved', approvalNote: note, approvedBy: st.id, approvedAt: new Date() }).where(eq(s.quotes.id, quoteId));
    await deliverQuote(tx, q, o, st.id);
    await audit(tx, { actorType: 'staff', actorId: st.id, action: 'quote.approve', entity: 'quote', entityId: String(quoteId), diff: { orderId: o.id, version: q.version, discount: q.discount, total: q.total, currency: q.currency, baseTotal: q.baseTotal, note } });
    if (q.sentBy) await ringStaff(tx, 'quote.decided', { staffId: q.sentBy, orderId: o.id, orderNo: o.orderNo, result: 'approved', note }, { by: st.id });
    return { orderId: o.id, version: q.version };
  });
}

/** Management refuses the discount: the customer never sees the quote; the sales employee sees the note and can send another. */
export async function rejectApproval(st: StaffRef, quoteId: number, note: string | null): Promise<Result<{ orderId: string; price: boolean }>> {
  if (st.role !== 'admin') return err('forbidden');
  return run(async (tx) => {
    const { quote: q, order: o } = await pendingQuote(tx, quoteId);
    await tx.update(s.quotes).set({ status: 'rejected', approval: 'rejected', approvalNote: note, approvedBy: st.id, approvedAt: new Date() }).where(eq(s.quotes.id, quoteId));
    await audit(tx, { actorType: 'staff', actorId: st.id, action: 'quote.reject_approval', entity: 'quote', entityId: String(quoteId), diff: { orderId: o.id, version: q.version, discount: q.discount, baseTotal: q.baseTotal, note } });
    if (q.sentBy) await ringStaff(tx, 'quote.decided', { staffId: q.sentBy, orderId: o.id, orderNo: o.orderNo, result: 'rejected', note }, { by: st.id });
    return { orderId: o.id, price: q.baseTotal !== null };
  });
}

// ------------------------------------------------------------------ credit sale (البيع الآجل)

/** A credit sale can be asked for while the order is alive (not a draft, not closed). */
export const canRequestCredit = (status: string) => !['draft', 'cancelled', 'rejected', 'completed'].includes(status);

/**
 * An approved credit sale is the owner's decision to go on before payment. The one place the flow waits for payment is
 * purchasing (modules/purchasing: no stage until the invoice is paid), so the approval opens that gate the same way
 * management's "start anyway" does. Orders of other types have no payment gate: there the approval is a recorded decision.
 */
async function openPaymentGate(tx: Tx, orderId: string, by: string) {
  const r = await tx.update(s.purchaseDetails).set({ gateOverrideAt: new Date(), gateOverrideBy: by })
    .where(and(eq(s.purchaseDetails.orderId, orderId), isNull(s.purchaseDetails.gateOverrideAt))).returning({ orderId: s.purchaseDetails.orderId });
  return r.length > 0;
}

/** Sales asks for credit terms on an order: waits for the owner. Management's own request is approved at once. */
export async function requestCreditSale(st: StaffRef, orderId: string, reason: string, days: number): Promise<Result<{ approved: boolean }>> {
  if (!(await staffOrder(st, orderId))) return err('notFound');
  const admin = st.role === 'admin';
  return run(async (tx) => {
    const [o] = await tx.select().from(s.orders).where(eq(s.orders.id, orderId)).for('update'); // one open request per order
    if (!o) throw new FlowError('notFound');
    if (!canRequestCredit(o.status)) throw new FlowError('creditState');
    const open = await tx.select({ id: s.approvalRequests.id }).from(s.approvalRequests)
      .where(and(eq(s.approvalRequests.orderId, orderId), eq(s.approvalRequests.kind, 'credit_sale'), eq(s.approvalRequests.status, 'pending'))).limit(1);
    if (open.length) throw new FlowError('creditPending');
    const [r] = await tx.insert(s.approvalRequests).values({
      kind: 'credit_sale', orderId, requestedBy: st.id, reason, days,
      ...(admin ? { status: 'approved', decidedBy: st.id, decidedAt: new Date() } : {}),
    }).returning({ id: s.approvalRequests.id });
    const gateOpened = admin ? await openPaymentGate(tx, orderId, st.id) : false;
    await audit(tx, { actorType: 'staff', actorId: st.id, action: admin ? 'credit.approve' : 'credit.request', entity: 'approval_request', entityId: r.id, diff: { orderId, orderNo: o.orderNo, days, reason, ...(gateOpened ? { gateOpened } : {}) } });
    if (!admin) await ringStaff(tx, 'credit.requested', { orderId, orderNo: o.orderNo, count: days, note: reason }, { by: st.id });
    return { approved: admin };
  });
}

/** The owner's decision on a credit sale request; the employee who asked is told. */
export async function decideCreditSale(st: StaffRef, id: string, approve: boolean, note: string | null): Promise<Result<{ orderId: string }>> {
  if (st.role !== 'admin') return err('forbidden');
  return run(async (tx) => {
    const [r] = await tx.select().from(s.approvalRequests).where(and(eq(s.approvalRequests.id, id), eq(s.approvalRequests.kind, 'credit_sale'))).for('update');
    if (!r) throw new FlowError('notFound');
    if (r.status !== 'pending') throw new FlowError('state');
    const [o] = await tx.select({ orderNo: s.orders.orderNo }).from(s.orders).where(eq(s.orders.id, r.orderId));
    await tx.update(s.approvalRequests).set({ status: approve ? 'approved' : 'rejected', decisionNote: note, decidedBy: st.id, decidedAt: new Date() }).where(eq(s.approvalRequests.id, id));
    const gateOpened = approve ? await openPaymentGate(tx, r.orderId, st.id) : false;
    await audit(tx, { actorType: 'staff', actorId: st.id, action: approve ? 'credit.approve' : 'credit.reject', entity: 'approval_request', entityId: id, diff: { orderId: r.orderId, orderNo: o?.orderNo, days: r.days, note, ...(gateOpened ? { gateOpened } : {}) } });
    if (r.requestedBy !== st.id) await notifyStaff(tx, 'credit.decided', { staffId: r.requestedBy, orderId: r.orderId, orderNo: o?.orderNo, result: approve ? 'approved' : 'rejected', count: r.days, note });
    return { orderId: r.orderId };
  });
}

/** Everything waiting for management that this module owns: quotes (discount, lower price) and credit sales (badge on the staff menu). */
export const pendingApprovalCount = () => quotesRepo.pendingApprovalCount();
