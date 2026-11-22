import 'server-only';
import { and, eq } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { randomDigits } from '@/lib/crypto';
import { err, ok, type Result } from '@/lib/result';
import { audit, notify, notifyStaff } from '@/modules/notify';
import { canMove, type OrderStatus } from '@/modules/orders/machine';
import { billingRepo, type Conn, type Tx } from './repo';
import { cleanWaybill } from './waybill-fields';

export const DUE_DAYS = 7;
const money = (n: number) => n.toFixed(2);
const round2 = (n: number) => Math.round(n * 100) / 100;

async function newInvoiceNo(db: Conn) {
  const yymm = new Date().toISOString().slice(2, 7).replace('-', '');
  for (let i = 0; i < 20; i++) {
    const no = `INV-${yymm}-${randomDigits(i < 10 ? 4 : 6)}`;
    if (!(await billingRepo.invoiceNoExists(db, no))) return no;
  }
  throw new Error('could not allocate an invoice number');
}

export type LineInput = { labelAr: string; labelEn: string; qty: number; unitPrice: number };

/** Inserts invoice + lines. FXL issues no tax invoices: no VAT is added, the total is the sum of the lines. */
async function createInvoice(tx: Tx, o: {
  orderId: string; customerId: string; country: string; currency: string; quoteId?: number | null; lines: LineInput[]; notes?: string | null; dueDays?: number; issuedAt?: Date;
}) {
  const lines = o.lines.map((l) => ({ ...l, amount: round2(l.qty * l.unitPrice) }));
  const subtotal = round2(lines.reduce((a, l) => a + l.amount, 0));
  const issuedAt = o.issuedAt ?? new Date();
  const invoiceNo = await newInvoiceNo(tx);
  const [inv] = await tx.insert(s.invoices).values({
    invoiceNo, orderId: o.orderId, customerId: o.customerId, quoteId: o.quoteId ?? null, currency: o.currency,
    subtotal: money(subtotal), vatRate: '0', vat: '0', total: money(subtotal),
    dueDate: new Date(issuedAt.getTime() + (o.dueDays ?? DUE_DAYS) * 86_400_000), issuedAt, notes: o.notes ?? null,
  }).returning();
  if (lines.length)
    await tx.insert(s.invoiceLines).values(lines.map((l) => ({
      invoiceId: inv.id, labelAr: l.labelAr, labelEn: l.labelEn, qty: l.qty.toFixed(3), unitPrice: money(l.unitPrice), amount: money(l.amount),
    })));
  return inv;
}

/**
 * CONTRACT (billing agent implements; quotes agent calls it):
 * Called inside the transaction that accepts a quote. Creates the invoice (lines copied from quote_lines, no VAT),
 * notifies the customer ('invoice.issued') and returns it. A quote without lines becomes one line for its total.
 */
export async function issueInvoiceFromQuote(tx: Tx, o: { quoteId: number; actor: 'customer' | 'staff' | 'system'; actorId?: string | null }): Promise<{ id: string; invoiceNo: string }> {
  const [q] = await tx.select({ quote: s.quotes, orderNo: s.orders.orderNo, customerId: s.orders.customerId, country: s.customers.country })
    .from(s.quotes).innerJoin(s.orders, eq(s.orders.id, s.quotes.orderId)).innerJoin(s.customers, eq(s.customers.id, s.orders.customerId))
    .where(eq(s.quotes.id, o.quoteId)).limit(1);
  if (!q) throw new Error('quote not found');
  const [existing] = await tx.select({ id: s.invoices.id, invoiceNo: s.invoices.invoiceNo }).from(s.invoices)
    .where(eq(s.invoices.quoteId, o.quoteId)).limit(1);
  if (existing) return existing; // one invoice per quote

  const ql = await tx.select().from(s.quoteLines).where(eq(s.quoteLines.quoteId, o.quoteId)).orderBy(s.quoteLines.id);
  const lines: LineInput[] = ql.length
    ? ql.map((l) => ({ labelAr: l.labelAr, labelEn: l.labelEn, qty: Number(l.qty), unitPrice: Number(l.unitPrice) }))
    : [{ labelAr: 'خدمات لوجستية حسب عرض السعر', labelEn: 'Logistics services as quoted', qty: 1, unitPrice: Number(q.quote.total) }];
  const inv = await createInvoice(tx, { orderId: q.quote.orderId, customerId: q.customerId, country: q.country, currency: q.quote.currency, quoteId: o.quoteId, lines });
  await notify(tx, q.customerId, 'invoice.issued', { invoiceId: inv.id, invoiceNo: inv.invoiceNo, orderId: q.quote.orderId, orderNo: q.orderNo, total: inv.total, currency: inv.currency, dueDate: inv.dueDate?.toISOString() });
  await audit(tx, { actorType: o.actor, actorId: o.actorId ?? null, action: 'invoice.issue', entity: 'invoice', entityId: inv.id, diff: { invoiceNo: inv.invoiceNo, quoteId: o.quoteId, total: inv.total } });
  return { id: inv.id, invoiceNo: inv.invoiceNo };
}

/** Staff issues an invoice by hand (extra charges, storage, re-delivery …) for an order. */
export async function issueManualInvoice(staff: { id: string }, o: { orderNo: string; currency: string; lines: LineInput[]; notes?: string | null; dueDays?: number }): Promise<Result<{ id: string; invoiceNo: string }>> {
  const order = await billingRepo.orderByNo(o.orderNo);
  if (!order) return err('orderNotFound', undefined, 'orderNo');
  if (!o.lines.length) return err('noLines', undefined, 'lines');
  const db = await getDb();
  const inv = await db.transaction(async (tx) => {
    const inv = await createInvoice(tx, { orderId: order.id, customerId: order.customerId, country: order.country, currency: o.currency, lines: o.lines, notes: o.notes, dueDays: o.dueDays });
    await notify(tx, order.customerId, 'invoice.issued', { invoiceId: inv.id, invoiceNo: inv.invoiceNo, orderId: order.id, orderNo: order.orderNo, total: inv.total, currency: inv.currency, dueDate: inv.dueDate?.toISOString() });
    await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'invoice.issue', entity: 'invoice', entityId: inv.id, diff: { invoiceNo: inv.invoiceNo, orderNo: order.orderNo, total: inv.total, manual: true } });
    return inv;
  });
  return ok({ id: inv.id, invoiceNo: inv.invoiceNo });
}

/** Staff voids an invoice nobody has paid anything on. */
export async function voidInvoice(staff: { id: string }, invoiceId: string, reason: string): Promise<Result<true>> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [inv] = await tx.select().from(s.invoices).where(eq(s.invoices.id, invoiceId)).limit(1);
    if (!inv) return err('notFound');
    if (inv.status !== 'unpaid' || Number(inv.amountPaid) > 0) return err('notVoidable');
    if (await billingRepo.pendingTransfers(tx, invoiceId)) return err('pendingTransfer');
    await tx.update(s.invoices).set({ status: 'void', notes: inv.notes ? `${inv.notes}\n${reason}` : reason }).where(and(eq(s.invoices.id, invoiceId), eq(s.invoices.status, 'unpaid')));
    await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'invoice.void', entity: 'invoice', entityId: invoiceId, diff: { invoiceNo: inv.invoiceNo, reason } });
    return ok(true as const);
  });
}

/**
 * Recomputes amount_paid / status from the paid payments. When the invoice becomes fully paid and its order is
 * still `accepted`, the order moves to `processing` (system actor, state machine, history row).
 */
async function applyPayments(tx: Tx, invoiceId: string) {
  const [inv] = await tx.select().from(s.invoices).where(eq(s.invoices.id, invoiceId)).limit(1);
  if (!inv) throw new Error('invoice not found');
  const paid = await billingRepo.paidSum(tx, invoiceId);
  if (inv.status === 'void') {
    await tx.update(s.invoices).set({ amountPaid: money(paid) }).where(eq(s.invoices.id, invoiceId));
    return { inv, becamePaid: false };
  }
  const total = Number(inv.total);
  const status = paid >= total - 0.005 ? 'paid' : paid > 0 ? 'partially_paid' : 'unpaid';
  const becamePaid = status === 'paid' && inv.status !== 'paid';
  await tx.update(s.invoices).set({ amountPaid: money(paid), status, paidAt: status === 'paid' ? (inv.paidAt ?? new Date()) : null }).where(eq(s.invoices.id, invoiceId));

  if (becamePaid) {
    const [o] = await tx.select({ status: s.orders.status }).from(s.orders).where(eq(s.orders.id, inv.orderId)).limit(1);
    if (o && o.status === 'accepted' && canMove(o.status as OrderStatus, 'processing', 'system')) {
      await tx.update(s.orders).set({ status: 'processing', updatedAt: new Date() }).where(and(eq(s.orders.id, inv.orderId), eq(s.orders.status, 'accepted')));
      await tx.insert(s.orderStatusHistory).values({ orderId: inv.orderId, fromStatus: 'accepted', toStatus: 'processing', actor: 'system', note: `payment received · ${inv.invoiceNo}` });
    }
  }
  return { inv, becamePaid };
}

async function paidNotice(tx: Tx, invoiceId: string, amount: string, currency: string, method: string) {
  const [r] = await tx.select({ customerId: s.invoices.customerId, invoiceNo: s.invoices.invoiceNo, orderId: s.invoices.orderId, orderNo: s.orders.orderNo, status: s.invoices.status })
    .from(s.invoices).innerJoin(s.orders, eq(s.orders.id, s.invoices.orderId)).where(eq(s.invoices.id, invoiceId)).limit(1);
  if (r) await notify(tx, r.customerId, 'payment.received', { invoiceId, invoiceNo: r.invoiceNo, orderId: r.orderId, orderNo: r.orderNo, amount, currency, method, invoiceStatus: r.status });
}

// ---------------------------------------------------------------- payments recorded by staff
// No online payments. Customers transfer to FXL's bank account and upload the receipt (below), or pay another way;
// finance staff can also record a payment directly (cash, transfer seen on the statement …).

export const PAY_METHODS = ['bank_transfer', 'cash', 'other'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

export async function recordPayment(staff: { id: string }, o: { invoiceId: string; amount: number; paidAt: Date; method: PayMethod; note?: string | null; receiptFileId?: string | null }): Promise<Result<{ id: string }>> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [inv] = await tx.select().from(s.invoices).where(eq(s.invoices.id, o.invoiceId)).limit(1);
    if (!inv) return err('notFound');
    if (!['unpaid', 'partially_paid'].includes(inv.status)) return err('notPayable');
    const balance = round2(Number(inv.total) - Number(inv.amountPaid));
    if (o.amount <= 0 || o.amount > balance + 0.01) return err('amountRange', { max: balance.toFixed(2) }, 'amount');
    let receipt: string | null = null;
    if (o.receiptFileId) {
      const [f] = await tx.select({ id: s.files.id }).from(s.files)
        .where(and(eq(s.files.id, o.receiptFileId), eq(s.files.orderId, inv.orderId), eq(s.files.uploadedBy, 'staff'))).limit(1);
      if (!f) return err('receipt', undefined, 'receipt');
      receipt = f.id;
      await tx.update(s.files).set({ kind: 'receipt' }).where(eq(s.files.id, f.id));
    }
    const [p] = await tx.insert(s.payments).values({
      invoiceId: inv.id, customerId: inv.customerId, method: o.method, provider: 'manual', amount: money(o.amount), currency: inv.currency,
      status: 'paid', receiptFileId: receipt, reviewedBy: staff.id, reviewNote: o.note ?? null, paidAt: o.paidAt,
    }).returning({ id: s.payments.id });
    await applyPayments(tx, inv.id);
    await paidNotice(tx, inv.id, money(o.amount), inv.currency, o.method);
    await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'payment.record', entity: 'payment', entityId: p.id, diff: { invoiceNo: inv.invoiceNo, amount: money(o.amount), method: o.method, note: o.note ?? null } });
    return ok({ id: p.id });
  });
}

// ---------------------------------------------------------------- bank transfer (customer uploads the receipt)

export async function submitBankTransfer(customer: { id: string }, o: { invoiceId: string; amount: number; transferDate: Date; receiptFileId: string }): Promise<Result<{ id: string }>> {
  const db = await getDb();
  const d = await billingRepo.detail(o.invoiceId, customer.id);
  if (!d) return err('notFound');
  if (!['unpaid', 'partially_paid'].includes(d.invoice.status)) return err('notPayable');
  const balance = round2(Number(d.invoice.total) - Number(d.invoice.amountPaid));
  if (o.amount <= 0 || o.amount > balance + 0.01) return err('amountRange', { max: balance.toFixed(2) }, 'amount');
  const [f] = await db.select({ id: s.files.id }).from(s.files)
    .where(and(eq(s.files.id, o.receiptFileId), eq(s.files.customerId, customer.id), eq(s.files.uploadedBy, 'customer'))).limit(1);
  if (!f) return err('receipt', undefined, 'receipt');

  const id = await db.transaction(async (tx) => {
    await tx.update(s.files).set({ kind: 'receipt', orderId: d.invoice.orderId }).where(eq(s.files.id, f.id));
    // paid_at holds the transfer date the customer gave while the row is pending; staff confirmation keeps it.
    const [p] = await tx.insert(s.payments).values({
      invoiceId: o.invoiceId, customerId: customer.id, method: 'bank_transfer', provider: 'manual', amount: money(o.amount), currency: d.invoice.currency,
      status: 'pending', receiptFileId: f.id, paidAt: o.transferDate,
    }).returning({ id: s.payments.id });
    await notifyStaff(tx, 'payment.receipt', { paymentId: p.id, invoiceId: o.invoiceId, invoiceNo: d.invoice.invoiceNo, orderNo: d.orderNo, amount: money(o.amount), currency: d.invoice.currency, customerId: customer.id });
    return p.id;
  });
  return ok({ id });
}

/** Staff confirms (optionally with the amount actually received) or rejects a bank transfer. */
export async function reviewTransfer(staff: { id: string }, o: { paymentId: string; decision: 'confirm' | 'reject'; note?: string | null; amount?: number | null }): Promise<Result<{ invoiceId: string }>> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const p = await billingRepo.paymentById(tx, o.paymentId);
    if (!p || p.method !== 'bank_transfer') return err('notFound');
    if (p.status !== 'pending') return err('alreadyReviewed');
    if (o.decision === 'reject') {
      if (!o.note) return err('noteRequired', undefined, 'note');
      await tx.update(s.payments).set({ status: 'rejected', reviewedBy: staff.id, reviewNote: o.note }).where(and(eq(s.payments.id, p.id), eq(s.payments.status, 'pending')));
      const [r] = await tx.select({ invoiceNo: s.invoices.invoiceNo, orderId: s.invoices.orderId }).from(s.invoices).where(eq(s.invoices.id, p.invoiceId)).limit(1);
      await notify(tx, p.customerId, 'payment.rejected', { invoiceId: p.invoiceId, invoiceNo: r?.invoiceNo, orderId: r?.orderId, amount: p.amount, currency: p.currency, note: o.note });
      await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'payment.reject', entity: 'payment', entityId: p.id, diff: { note: o.note, amount: p.amount } });
      return ok({ invoiceId: p.invoiceId });
    }
    const amount = o.amount && o.amount > 0 ? money(o.amount) : p.amount;
    await tx.update(s.payments).set({ status: 'paid', amount, reviewedBy: staff.id, reviewNote: o.note ?? null, paidAt: p.paidAt ?? new Date() })
      .where(and(eq(s.payments.id, p.id), eq(s.payments.status, 'pending')));
    await applyPayments(tx, p.invoiceId);
    await paidNotice(tx, p.invoiceId, amount, p.currency, 'bank_transfer');
    await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'payment.confirm', entity: 'payment', entityId: p.id, diff: { claimed: p.amount, confirmed: amount, note: o.note ?? null } });
    return ok({ invoiceId: p.invoiceId });
  });
}

/** Staff corrections to the shipment details printed on the invoice (empty fields fall back to the order data). */
export async function saveWaybill(staff: { id: string }, invoiceId: string, values: unknown): Promise<Result<true>> {
  const db = await getDb();
  const wb = cleanWaybill(values);
  return db.transaction(async (tx) => {
    const [inv] = await tx.select({ id: s.invoices.id, invoiceNo: s.invoices.invoiceNo }).from(s.invoices).where(eq(s.invoices.id, invoiceId)).limit(1);
    if (!inv) return err('notFound');
    await tx.update(s.invoices).set({ waybill: Object.keys(wb).length ? wb : null }).where(eq(s.invoices.id, invoiceId));
    await audit(tx, { actorType: 'staff', actorId: staff.id, action: 'invoice.waybill', entity: 'invoice', entityId: invoiceId, diff: { invoiceNo: inv.invoiceNo, ...wb } });
    return ok(true as const);
  });
}
