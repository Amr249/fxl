import Link from '@/ui/link';
import type { ReactNode } from 'react';
import { fill } from '@/lib/i18n';
import { fmtDate } from '@/lib/format';
import { Badge, Card, cx, EmptyState, Money, StatusBadge, Table } from '@/ui';
import type { Waybill } from './waybill-fields';
import type { BillingDict } from './i18n';
import { Bulk, RowActions, RowCheck, SelectAll, type BulkAction } from '@/ui/table-kit';

export type InvoiceRow = {
  id: string; invoiceNo: string; orderId: string; orderNo: string; currency: string; total: string; amountPaid: string;
  status: string; kind?: string; dueDate: Date | null; issuedAt: Date; customerName?: string; companyName?: string | null; accountCode?: string;
};

export const isOverdue = (r: { status: string; dueDate: Date | null }, now = new Date()) =>
  (r.status === 'unpaid' || r.status === 'partially_paid') && !!r.dueDate && r.dueDate.getTime() < now.getTime();
export const balanceOf = (r: { total: string; amountPaid: string }) => Math.max(0, Number(r.total) - Number(r.amountPaid));

/** Status badge for staff: an invoice nobody approved yet is something that waits, not a grey draft. */
export const invoiceBadge = (status: string, t: BillingDict) =>
  status === 'draft' ? <Badge tone="warning">{t.status.draft}</Badge> : <StatusBadge status={status} label={t.status[status] ?? status} />;
const unsent = (status: string) => status === 'draft' || status === 'approved';

/** What the staff list adds: the bulk bar's actions and, for invoices the customer never saw, a delete icon. */
export type InvoiceKit = { actions: BulkAction[]; discard?: { action: BulkAction['action']; confirm: string } };

/** Invoices list: table from md up, cards on phones. Overdue rows are highlighted. */
export function InvoicesTable({ rows, t, locale, hrefBase, staff, empty, kit }: { rows: InvoiceRow[]; t: BillingDict; locale: string; hrefBase: string; staff?: boolean; empty: ReactNode; kit?: InvoiceKit }) {
  if (!rows.length) return <>{empty}</>;
  const now = new Date();
  const status = (r: InvoiceRow) => (
    <span className="flex flex-wrap items-center gap-1.5">
      {invoiceBadge(r.status, t)}
      {isOverdue(r, now) && <Badge tone="accent">{t.overdue}</Badge>}
    </span>
  );
  const table = (
      <Table className="hidden md:block" head={[...(kit ? [<SelectAll key="all" />] : []), t.col.invoice, ...(staff ? [t.col.customer, t.fin.kind] : []), t.col.order, t.col.issued, t.col.due, t.col.total, t.col.balance, t.col.status, '']}>
        {rows.map((r) => (
          <tr key={r.id} className={cx(isOverdue(r, now) && 'bg-danger-tint/40')}>
            {kit && <td className="w-10"><RowCheck id={r.id} label={r.invoiceNo} /></td>}
            <td className="whitespace-nowrap"><Link href={`${hrefBase}/${r.id}`} className="text-ink hover:text-primary"><bdi dir="ltr">{r.invoiceNo}</bdi></Link></td>
            {staff && <td className="text-body"><span className="block text-ink">{r.companyName || r.customerName}</span><bdi dir="ltr" className="text-xs text-muted">{r.accountCode}</bdi></td>}
            {staff && <td className="whitespace-nowrap text-body">{t.kind[r.kind ?? 'other'] ?? r.kind}</td>}
            <td className="whitespace-nowrap text-body"><bdi dir="ltr">{r.orderNo}</bdi></td>
            <td className="whitespace-nowrap text-body">{unsent(r.status) ? '—' : fmtDate(r.issuedAt, locale)}</td>
            <td className={cx('whitespace-nowrap', isOverdue(r, now) ? 'text-accent-text' : 'text-body')}>{fmtDate(r.dueDate, locale)}</td>
            <td className="text-ink"><Money amount={r.total} currency={r.currency} /></td>
            <td className="text-body">{r.status === 'void' || unsent(r.status) ? '—' : <Money amount={balanceOf(r)} currency={r.currency} />}</td>
            <td>{status(r)}</td>
            <td className="text-end">
              {kit
                ? <RowActions locale={locale} view={`${hrefBase}/${r.id}`} del={kit.discard && unsent(r.status) ? { action: kit.discard.action, id: r.id, confirm: kit.discard.confirm, extra: { cmd: 'discard' } } : undefined} />
                : <Link href={`${hrefBase}/${r.id}`} className="text-sm text-primary hover:underline">{t.view}</Link>}
            </td>
          </tr>
        ))}
      </Table>
  );
  return (
    <>
      {kit ? <div className="hidden md:block"><Bulk ids={rows.map((r) => r.id)} locale={locale} actions={kit.actions}>{table}</Bulk></div> : table}
      <ul className="flex flex-col gap-2 md:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`${hrefBase}/${r.id}`} className={cx('flex flex-col gap-2 rounded-xs p-4', isOverdue(r, now) ? 'bg-danger-tint/60' : 'bg-bg')}>
              <span className="flex items-center justify-between gap-2"><bdi dir="ltr" className="text-ink">{r.invoiceNo}</bdi>{status(r)}</span>
              {staff && <span className="text-sm text-ink">{r.companyName || r.customerName}</span>}
              <span className="flex items-center justify-between gap-2 text-sm text-body">
                <span><bdi dir="ltr">{r.orderNo}</bdi> · {unsent(r.status) ? t.fin.notIssued : fill(t.dueOn, { d: fmtDate(r.dueDate, locale) })}{staff && r.kind ? ` · ${t.kind[r.kind] ?? r.kind}` : ''}</span>
                <Money amount={r.total} currency={r.currency} className="text-ink" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Total / paid / balance (FXL invoices carry no VAT). */
export function Totals({ inv, t }: { inv: { subtotal: string; vatRate: string; vat: string; total: string; amountPaid: string; currency: string; status: string }; t: BillingDict }) {
  const row = (label: string, v: ReactNode, strong?: boolean) => (
    <div className={cx('flex items-center justify-between gap-4 py-2.5', strong ? 'text-base text-ink' : 'text-sm text-body')}>
      <span>{label}</span>{v}
    </div>
  );
  const bal = balanceOf(inv);
  return (
    <div className="flex flex-col divide-y divide-line">
      {row(t.total, <Money amount={inv.total} currency={inv.currency} />, true)}
      {row(t.paid, <Money amount={inv.amountPaid} currency={inv.currency} />)}
      {inv.status !== 'void' && (
        <div className="flex items-center justify-between gap-4 pt-3 text-base">
          <span className="text-ink">{t.balance}</span>
          <Money amount={bal} currency={inv.currency} className={cx('text-2xl', bal > 0 ? 'text-accent' : 'text-success')} />
        </div>
      )}
    </div>
  );
}

export function LinesTable({ lines, currency, t, locale }: { lines: { id: number; labelAr: string; labelEn: string; qty: string; unitPrice: string; amount: string }[]; currency: string; t: BillingDict; locale: string }) {
  return (
    <Table head={[t.col.item, t.col.qty, t.col.unit, t.col.amount]}>
      {lines.map((l) => (
        <tr key={l.id}>
          <td className="min-w-48 text-ink">{locale !== 'ar' ? l.labelEn : l.labelAr}<span className="block text-xs text-muted">{locale !== 'ar' ? l.labelAr : l.labelEn}</span></td>
          <td className="whitespace-nowrap text-body" dir="ltr">{Number(l.qty).toLocaleString('en-US', { maximumFractionDigits: 3 })}</td>
          <td className="text-body"><Money amount={l.unitPrice} currency={currency} /></td>
          <td className="text-ink"><Money amount={l.amount} currency={currency} /></td>
        </tr>
      ))}
    </Table>
  );
}

type PaymentItem = { payment: { id: string; method: string; status: string; amount: string; currency: string; paidAt: Date | null; createdAt: Date; reviewNote: string | null; receiptFileId: string | null }; receiptName: string | null };

/** `receipts={false}`: for staff who may not open payment receipts (operations, modules/files/access.ts). */
export function PaymentsList({ items, t, locale, receipts = true }: { items: PaymentItem[]; t: BillingDict; locale: string; receipts?: boolean }) {
  const shown = items.filter((i) => i.payment.status !== 'failed');
  if (!shown.length) return <EmptyState icon="cash" title={t.noPayments} />;
  return (
    <ul className="flex flex-col gap-2">
      {shown.map(({ payment: p, receiptName }) => (
        <li key={p.id} className="flex flex-col gap-2 rounded-xs bg-bg p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-ink">{t.method[p.method] ?? p.method} · <span className="text-body">{fmtDate(p.paidAt ?? p.createdAt, locale)}</span></span>
            <span className="flex items-center gap-3"><Money amount={p.amount} currency={p.currency} className="text-ink" /><StatusBadge status={p.status === 'rejected' ? 'failed' : p.status} label={t.payStatus[p.status] ?? p.status} /></span>
          </div>
          {receipts && p.receiptFileId && <a href={`/api/files/${p.receiptFileId}`} target="_blank" rel="noopener" className="w-fit text-xs text-primary hover:underline"><bdi>{receiptName ?? t.col.receipt}</bdi></a>}
          {p.reviewNote && <p className="text-xs leading-relaxed text-body">{p.reviewNote}</p>}
        </li>
      ))}
    </ul>
  );
}

/**
 * Shipment details on the customer's invoice page. The bill-to block above already shows the customer,
 * so repeated values are dropped (dedupeWaybill) and empty fields are not shown.
 */
export function WaybillCard({ wb, t, en, orderNo }: { wb: Waybill; t: BillingDict; en: boolean; orderNo: string }) {
  const f = t.wb.f, p = t.printPage;
  const join = (...xs: (string | undefined)[]) => xs.filter(Boolean).join(en ? ', ' : '، ') || undefined;
  const dims = [wb.lengthCm, wb.widthCm, wb.heightCm].every(Boolean) ? `${wb.lengthCm} × ${wb.widthCm} × ${wb.heightCm}` : undefined;
  const items: { label: string; value?: string; ltr?: boolean; wide?: boolean }[] = [
    { label: p.route, value: wb.origin || wb.dest ? `${wb.origin ?? '—'} ${en ? '→' : '←'} ${wb.dest ?? '—'}` : undefined, wide: true },
    { label: f.registrationName, value: wb.registrationName },
    { label: p.from, value: join(wb.senderName, wb.senderPhone) },
    { label: p.senderAddr, value: join(wb.senderArea, wb.senderAddress) },
    { label: p.contact, value: join(wb.recipientName, wb.recipientPhone) },
    { label: p.deliveryAddr, value: join(wb.recipientArea, wb.recipientAddress) },
    { label: f.shipmentType, value: wb.shipmentType },
    { label: f.serviceType, value: wb.serviceType },
    { label: f.packages, value: wb.packages },
    { label: f.weightKg, value: wb.weightKg },
    { label: f.volWeightKg, value: wb.volWeightKg },
    { label: p.dims, value: dims, ltr: true },
    { label: f.reference, value: wb.reference && wb.reference !== orderNo ? wb.reference.replace(`${orderNo} · `, '') : undefined, ltr: true },
    { label: f.supplierInvoice, value: wb.supplierInvoice, ltr: true },
    { label: f.items, value: wb.items, wide: true },
  ];
  const shown = items.filter((x) => x.value);
  if (!shown.length) return null;
  return (
    <Card title={t.wb.title}>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
        {shown.map((x) => (
          <div key={x.label} className={cx('flex flex-col gap-1', x.wide && 'col-span-full')}>
            <dt className="text-xs text-muted">{x.label}</dt>
            <dd className="text-sm text-ink" dir={x.ltr ? 'ltr' : 'auto'}>{x.value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
