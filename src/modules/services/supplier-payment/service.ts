import 'server-only';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getDb, schema as s } from '@/db';
import { err, ok, type Result } from '@/lib/result';
import { filesByIds } from '@/modules/files/service';
import { audit, notify } from '@/modules/notify';
import { canMove, type OrderStatus } from '@/modules/orders/machine';
import { createOrder, type Created } from '@/modules/orders/service';
import { FlowError, moveOrder } from '@/modules/quotes/service';
import { REF_TYPE, supplierPaymentRepo } from './repo';
import { PAYABLE_STATUSES, type RecordInput, type SupplierPaymentDetailsData, type SupplierPaymentInput } from './schema';

/** Only the customer's own uploads, not yet linked to an order. */
async function ownUploads(customerId: string, ids: string[]) {
  const rows = await filesByIds([...new Set(ids)]);
  return rows.filter((f) => f.customerId === customerId && f.uploadedBy === 'customer' && !f.orderId).map((f) => f.id);
}

/** New supplier payment request. The supplier invoice / PI is required when sending. */
export async function createSupplierPaymentOrder(customer: { id: string }, v: SupplierPaymentInput, invoiceIds: string[], otherIds: string[]): Promise<Created> {
  const invoices = await ownUploads(customer.id, invoiceIds);
  if (v.intent === 'submit' && !invoices.length) return err('invoiceFile', undefined, 'invoiceFiles');
  const others = (await ownUploads(customer.id, otherIds)).filter((x) => !invoices.includes(x));
  const bank = v.method === 'bank';
  const details: SupplierPaymentDetailsData = {
    beneficiary: v.beneficiary, method: v.method,
    bankName: bank ? v.bankName : undefined, accountNo: bank ? v.accountNo : undefined, swift: bank ? v.swift : undefined, bankAddress: bank ? v.bankAddress : undefined,
    walletId: v.method && !bank ? v.walletId : undefined,
    amount: v.amount, currency: v.currency, purpose: v.purpose, dueDate: v.dueDate,
  };
  return createOrder(
    customer,
    { type: 'supplier_payment', intent: v.intent, idempotencyKey: v.idempotencyKey, notes: v.notes, prohibitedAck: v.prohibitedAck, details },
    async () => {},
    [{ ids: invoices, kind: 'supplier_invoice' }, { ids: others, kind: 'other' }],
  );
}

/** Keys of required answers a draft still lacks (the supplier invoice is checked separately with the order files). */
export function supplierPaymentMissing(details: unknown, hasInvoice: boolean): string[] {
  const d = (details ?? {}) as Partial<SupplierPaymentDetailsData>;
  const miss: string[] = [];
  if (!d.beneficiary) miss.push('beneficiary');
  if (!d.method) miss.push('method');
  if (d.method === 'bank' && !(d.bankName && d.accountNo && d.swift)) miss.push('bank');
  if ((d.method === 'alipay' || d.method === 'wechat') && !d.walletId) miss.push('walletId');
  if (!d.amount) miss.push('amount');
  if (!d.purpose) miss.push('purpose');
  if (!hasInvoice) miss.push('invoiceFile');
  return miss;
}

export const paymentAllowed = (type: string, status: string) =>
  type === 'supplier_payment' && (PAYABLE_STATUSES as readonly string[]).includes(status);

/**
 * Staff records a payment made to the supplier. Receipts must be staff uploads on this order that are not linked yet.
 * A paid record on an accepted order moves it to processing (state machine, same transaction).
 */
export async function recordSupplierPayment(staffId: string, v: RecordInput): Promise<Result<{ id: number; moved: boolean }>> {
  const o = await supplierPaymentRepo.order(v.orderId);
  if (!o) return err('notFound');
  if (o.type !== 'supplier_payment') return err('type');
  if (!paymentAllowed(o.type, o.status)) return err('state');
  const receipts = (await filesByIds([...new Set(v.receipts)]))
    .filter((f) => f.orderId === o.id && f.uploadedBy === 'staff' && !f.refType).map((f) => f.id);
  const from = o.status as OrderStatus;
  const move = v.status === 'paid' && from === 'accepted' && canMove(from, 'processing', 'staff');

  const db = await getDb();
  try {
    const id = await db.transaction(async (tx) => {
      const [r] = await tx.insert(s.supplierPayments).values({
        orderId: o.id, amount: v.amount.toFixed(2), currency: v.currency, rate: v.rate != null ? v.rate.toFixed(6) : null,
        status: v.status, reference: v.reference ?? null, paidAt: new Date(`${v.paidAt}T12:00:00Z`), createdBy: staffId,
      }).returning({ id: s.supplierPayments.id });
      if (receipts.length)
        await tx.update(s.files).set({ refType: REF_TYPE, refId: String(r.id), kind: 'receipt', visibleToCustomer: 1, customerId: o.customerId })
          .where(and(inArray(s.files.id, receipts), eq(s.files.orderId, o.id), isNull(s.files.refType)));
      if (move) await moveOrder(tx, { orderId: o.id, from, to: 'processing', actor: 'staff', actorId: staffId });
      else await tx.update(s.orders).set({ updatedAt: new Date() }).where(eq(s.orders.id, o.id));
      await audit(tx, {
        actorType: 'staff', actorId: staffId, action: 'supplier_payment.recorded', entity: 'order', entityId: o.id,
        diff: { paymentId: r.id, amount: v.amount, currency: v.currency, rate: v.rate, status: v.status, reference: v.reference, receipts: receipts.length, ...(move ? { from, to: 'processing' } : {}) },
      });
      await notify(tx, o.customerId, 'supplier_payment.recorded', { orderId: o.id, orderNo: o.orderNo, amount: v.amount, currency: v.currency, result: v.status, paymentId: r.id });
      return r.id;
    });
    return ok({ id, moved: move });
  } catch (e) {
    if (e instanceof FlowError) return err('state');
    console.error('[supplier-payment]', e);
    return err('generic');
  }
}
