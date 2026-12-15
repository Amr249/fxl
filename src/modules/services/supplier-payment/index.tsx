// Supplier payment: request type `supplier_payment` (form + answers) and the payments FXL makes to the supplier.
import type { ReactNode } from 'react';
import { riyadhDateIn } from '@/modules/shipments/stages';
import { fmtDate } from '@/lib/format';
import { MONEY_FILE_KINDS, seesMoney } from '@/modules/files/access';
import type { Dict } from '@/lib/i18n';
import { Card, Money, StatusBadge } from '@/ui';
import { FileList } from '@/ui/upload';
import type { AddressRow, RefCity, RefPort } from '../types';
import { SupplierPaymentRequestForm } from './form';
import { dict } from './i18n';
import { PayeeView } from './payee-view';
import { supplierPaymentRepo } from './repo';
import type { SupplierPaymentDetailsData } from './schema';
import { paymentAllowed } from './service';
import { SupplierPaymentRecordForm } from './staff-form';

const Ltr = ({ children }: { children: ReactNode }) => <bdi dir="ltr">{children}</bdi>;
const dateOnly = (d?: string) => (d ? `${d}T12:00:00Z` : null);

export function SupplierPaymentForm({ locale }: { t: Dict; locale: string; cities: RefCity[]; ports: RefPort[]; addresses: AddressRow[] }) {
  return <SupplierPaymentRequestForm locale={locale} />;
}

/**
 * Request answers and the payments made to the supplier. The caller checked access to the order.
 * Staff view for operations (or with no viewer): no amounts, no exchange rate, no receipts and no supplier invoices.
 */
export async function SupplierPaymentDetails({ orderId, type, locale, staff, viewer }: { orderId: string; type: string; locale: string; staff: boolean; viewer?: { id: string; role: string } }) {
  if (type !== 'supplier_payment') return null;
  const money = !staff || seesMoney(viewer?.role ?? 'ops');
  const t = dict(locale);
  const [order, payments, allFiles] = await Promise.all([supplierPaymentRepo.order(orderId), supplierPaymentRepo.payments(orderId), supplierPaymentRepo.requestFiles(orderId, !staff)]);
  if (!order) return null;
  const d = (order.details ?? {}) as Partial<SupplierPaymentDetailsData>;
  const files = allFiles.filter((f) => f.id !== d.qrFileId && (money || !MONEY_FILE_KINDS.includes(f.kind))); // the code is shown as a picture
  const receipts = money ? await supplierPaymentRepo.receipts(payments.map((p) => p.id), !staff) : [];

  return (
    <>
      <Card title={t.requestTitle}>
        <PayeeView d={d} locale={locale} money={money} more={[
          { label: t.dueDate, value: fmtDate(dateOnly(d.dueDate), locale) },
          { label: t.purpose, value: d.purpose ? <span className="whitespace-pre-line">{d.purpose}</span> : '—' },
        ]} />
        {!!files.length && (
          <div className="mt-6 flex flex-col gap-3">
            <p className="text-sm text-ink">{t.attachments}</p>
            <FileList files={files.map((f) => ({ ...f, kindLabel: f.kind === 'supplier_invoice' ? t.invoice : undefined }))} locale={locale} />
          </div>
        )}
      </Card>

      <Card label={t.paymentsLabel} title={t.paymentsTitle}>
        {!payments.length ? <p className="text-sm text-muted">{t.noPayments}</p> : (
          <ul className="flex flex-col gap-4">
            {payments.map((p) => {
              const mine = receipts.filter((f) => f.refId === String(p.id));
              return (
                <li key={p.id} className="flex flex-col gap-4 rounded-xs bg-bg p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {money ? <span className="text-xl text-ink"><Money amount={p.amount} currency={p.currency} /></span> : <span className="text-[15px] text-ink">{fmtDate(p.paidAt, locale)}</span>}
                    <StatusBadge status={p.status} label={t.statuses[p.status] ?? p.status} />
                  </div>
                  <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
                    <div className="flex gap-2"><dt className="text-muted">{t.paidAt}:</dt><dd className="text-ink">{fmtDate(p.paidAt, locale)}</dd></div>
                    {money && p.rate && <div className="flex gap-2"><dt className="text-muted">{t.rate}:</dt><dd className="text-ink"><Ltr>{Number(p.rate).toLocaleString('en-US', { maximumFractionDigits: 6 })}</Ltr></dd></div>}
                    {p.reference && <div className="flex gap-2"><dt className="text-muted">{t.reference}:</dt><dd className="text-ink"><Ltr>{p.reference}</Ltr></dd></div>}
                  </dl>
                  {!!mine.length && <div className="[&_li]:bg-white"><FileList files={mine} locale={locale} /></div>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}

/** Staff console: record a payment to the supplier (only after the customer accepted the quote). Management and the accountant: it is money. */
export async function SupplierPaymentStaffPanel({ orderId, type, locale, viewer }: { orderId: string; type: string; locale: string; viewer?: { id: string; role: string } }) {
  if (type !== 'supplier_payment' || !viewer || (viewer.role !== 'admin' && viewer.role !== 'finance')) return null;
  const order = await supplierPaymentRepo.order(orderId);
  if (!order || !paymentAllowed(order.type, order.status)) return null;
  const t = dict(locale);
  const d = (order.details ?? {}) as Partial<SupplierPaymentDetailsData>;
  const today = riyadhDateIn(0);
  return (
    <Card label={t.paymentsLabel} title={t.staffTitle}>
      <p className="mb-5 text-sm text-body">{t.staffSub}</p>
      <SupplierPaymentRecordForm locale={locale} orderId={orderId} today={today} defaultAmount={d.amount ? String(d.amount) : undefined} defaultCurrency={d.currency} />
    </Card>
  );
}
