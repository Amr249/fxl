import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { fmtDate } from '@/lib/format';
import { fill, getDict } from '@/lib/i18n';
import { currentCustomer } from '@/modules/auth/session';
import { InvoicePdf } from '@/modules/billing/invoice-pdf';
import { validPreview } from '@/modules/billing/preview';
import { dict } from '@/modules/billing/i18n';
import { billingRepo } from '@/modules/billing/repo';
import { bankDetails, sellerInfo, WALLETS } from '@/modules/billing/settings';
import { invoiceScope } from '@/modules/billing/access';
import { staffStatus } from '@/modules/billing/kinds';
import { waybillFor } from '@/modules/billing/waybill';
import { dedupeWaybill } from '@/modules/billing/waybill-fields';
import { consoleStaff } from '@/modules/staff/session';

// Clean A4 invoice outside the portal shell, in the page language. Layout: header → parties → shipment →
// lines and total → payment → signatures. Every fact appears once (see dedupeWaybill).
export const metadata: Metadata = { title: 'Invoice', referrer: 'no-referrer', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const num = (v: string | number) => Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Label above value; renders nothing when there is no value. */
function Item({ label, children, wide }: { label: string; children?: ReactNode; wide?: boolean }) {
  if (children == null || children === '') return null;
  return (
    <div className={wide ? 'col-span-full flex flex-col gap-0.5' : 'flex flex-col gap-0.5'}>
      <dt className="text-[10px] text-muted">{label}</dt>
      <dd className="text-[12px] leading-snug text-ink" dir="auto">{children}</dd>
    </div>
  );
}

export default async function InvoicePrintPage({ params, searchParams }: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ preview?: string; download?: string }>;
}) {
  const { locale, id } = await params;
  const { preview, download } = await searchParams;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) notFound();
  const customer = await currentCustomer();
  const staff = customer ? null : await consoleStaff(); // not the price updater
  if (!customer && !staff && !preview) redirect(`/${locale}/sign-in`);
  const d = await billingRepo.detail(id, customer?.id);
  if (!customer && !staff && (!d || d.customer.status !== 'active' || d.invoice.status === 'draft' ||
      !validPreview(preview, id, d.customer.id, d.customer.email))) redirect(`/${locale}/sign-in`);
  if (!d) notFound();
  // not sent yet: staff only (billingRepo.detail already hides it from the customer). A sales employee: their own customers
  const { ownerId } = staff ? invoiceScope(staff) : {};
  if (ownerId && d.customer.ownerId !== ownerId) notFound();
  if (d.invoice.status === 'draft' && !staff) notFound();

  const t = dict(locale);
  const p = t.printPage, f = t.wb.f;
  const en = locale !== 'ar';
  const inv = d.invoice, c = d.customer;
  const seller = sellerInfo();
  const bank = bankDetails();
  const wb = dedupeWaybill((await waybillFor(inv, locale)).merged, c);
  const brand = en ? 'FXL Trading & Import' : getDict('ar').meta.brand;
  const balance = Math.max(0, Number(inv.total) - Number(inv.amountPaid));
  const open = inv.status === 'unpaid' || inv.status === 'partially_paid';
  const join = (...xs: (string | undefined)[]) => xs.filter(Boolean).join(en ? ', ' : '، ');
  const dims = [wb.lengthCm, wb.widthCm, wb.heightCm].every(Boolean) ? `${wb.lengthCm} × ${wb.widthCm} × ${wb.heightCm}` : undefined;
  const route = wb.origin || wb.dest ? `${wb.origin ?? '—'}  ←  ${wb.dest ?? '—'}` : undefined;
  const routeLtr = wb.origin || wb.dest ? `${wb.origin ?? '—'}  →  ${wb.dest ?? '—'}` : undefined;
  const hasSender = !!(wb.senderName || wb.senderArea || wb.senderAddress || wb.senderPhone);
  const h = 'mb-2 text-[11px] text-primary';

  return (
    <div className="min-h-dvh bg-bg py-8 print:bg-white print:py-0">
      <style>{'@page { size: A4; margin: 12mm; } @media print { html, body { background: #fff !important; } }'}</style>
      <InvoicePdf locale={locale} number={inv.invoiceNo} preview={!!preview} download={download === '1'} />

      <article id="invoice-sheet" dir={en ? 'ltr' : 'rtl'} className="mx-auto flex min-h-[273mm] w-full max-w-[210mm] flex-col gap-7 bg-white p-[12mm] text-[12px] text-ink print:min-h-0 print:p-0">
        {/* 1. header: who issues it, and the invoice identity */}
        <header className="flex items-start justify-between gap-8 border-b-2 border-primary pb-5">
          <div className="flex flex-col gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/fxl-logo-primary.svg" alt="FXL" className="mb-1 h-10 w-auto self-start" />
            <p className="text-[13px]">{brand}</p>
            {seller.address && <p className="whitespace-pre-line text-[11px] text-body" dir="auto">{seller.address}</p>}
            {seller.tollFree && <p className="text-[11px] text-body">{p.toll}: <bdi dir="ltr" className="text-ink">{seller.tollFree}</bdi></p>}
          </div>
          <div className="flex min-w-[62mm] flex-col gap-3">
            <div className="flex items-baseline justify-between gap-4">
              <h1 className="text-[24px] leading-none text-primary">{p.title}</h1>
              {inv.status === 'void'
                ? <span className="rounded-xs border border-accent-text px-2 py-0.5 text-[11px] text-accent-text">{t.status.void}</span>
                : <span className="text-[11px] text-body">{t.status[staffStatus(inv)]}</span>}
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2">
              <Item label={p.invoiceNo}><bdi dir="ltr">{inv.invoiceNo}</bdi></Item>
              <Item label={p.order}><bdi dir="ltr">{d.orderNo}</bdi></Item>
              <Item label={p.issued}>{inv.status === 'draft' ? undefined : fmtDate(inv.issuedAt, locale)}</Item>
              <Item label={p.due}>{inv.dueDate ? fmtDate(inv.dueDate, locale) : undefined}</Item>
            </dl>
          </div>
        </header>

        {/* 2. parties: bill-to customer (also the recipient unless a different one is given) and the sender */}
        <section className="grid grid-cols-2 gap-8">
          <div>
            <p className={h}>{p.to}</p>
            <p className="text-[14px]">{c.companyName || c.fullName}</p>
            <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2">
              {c.companyName && <Item label={p.person}>{c.fullName}</Item>}
              <Item label={t.accountCode}><bdi dir="ltr">{c.accountCode}</bdi></Item>
              <Item label={f.recipientPhone}><bdi dir="ltr">{c.phone}</bdi></Item>
              <Item label={p.email}><bdi dir="ltr">{c.email}</bdi></Item>
              <Item label={f.registrationName} wide>{wb.registrationName}</Item>
              <Item label={p.contact} wide>{wb.recipientName || wb.recipientPhone ? <>{wb.recipientName}{wb.recipientName && wb.recipientPhone ? ' · ' : ''}{wb.recipientPhone && <bdi dir="ltr">{wb.recipientPhone}</bdi>}</> : undefined}</Item>
              <Item label={p.deliveryAddr} wide>{join(wb.recipientArea, wb.recipientAddress) || undefined}</Item>
            </dl>
          </div>
          <div>
            <p className={h}>{p.from}</p>
            {hasSender ? (
              <>
                <p className="text-[14px]">{wb.senderName ?? '—'}</p>
                <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2">
                  <Item label={f.senderPhone}>{wb.senderPhone && <bdi dir="ltr">{wb.senderPhone}</bdi>}</Item>
                  <Item label={p.senderAddr} wide>{join(wb.senderArea, wb.senderAddress) || undefined}</Item>
                </dl>
              </>
            ) : <p className="text-body">—</p>}
          </div>
        </section>

        {/* 3. shipment */}
        <section className="rounded-xs bg-bg p-4 print:border print:border-line print:bg-white">
          <p className={h}>{p.shipment}</p>
          <dl className="grid grid-cols-4 gap-x-6 gap-y-3">
            <Item label={p.route} wide>{en ? routeLtr : route}</Item>
            <Item label={f.shipmentType}>{wb.shipmentType}</Item>
            <Item label={f.serviceType}>{wb.serviceType}</Item>
            <Item label={f.packages}>{wb.packages}</Item>
            <Item label={f.weightKg}>{wb.weightKg}</Item>
            <Item label={f.volWeightKg}>{wb.volWeightKg}</Item>
            <Item label={p.dims}>{dims && <bdi dir="ltr">{dims}</bdi>}</Item>
            <Item label={f.reference}>{wb.reference && wb.reference !== d.orderNo ? <bdi dir="ltr">{wb.reference.replace(`${d.orderNo} · `, '')}</bdi> : undefined}</Item>
            <Item label={f.supplierInvoice}>{wb.supplierInvoice && <bdi dir="ltr">{wb.supplierInvoice}</bdi>}</Item>
            <Item label={f.items} wide>{wb.items}</Item>
          </dl>
        </section>

        {/* 4. lines and total */}
        <section className="flex flex-col gap-4">
          <table className="w-full border-collapse text-start">
            <thead>
              <tr className="border-b-2 border-primary text-[11px] text-primary">
                <th className="w-8 py-2 text-start font-normal">#</th>
                <th className="py-2 pe-4 text-start font-normal">{t.col.item}</th>
                <th className="py-2 ps-4 text-end font-normal">{t.col.qty}</th>
                <th className="py-2 ps-4 text-end font-normal">{t.col.unit}</th>
                <th className="py-2 ps-4 text-end font-normal">{t.col.amount}</th>
              </tr>
            </thead>
            <tbody>
              {d.lines.map((l, i) => (
                <tr key={l.id} className="border-b border-line break-inside-avoid">
                  <td className="py-2.5 pe-2 align-top text-muted tabular-nums">{i + 1}</td>
                  <td className="py-2.5 pe-4 align-top">{en ? l.labelEn : l.labelAr}</td>
                  <td className="py-2.5 ps-4 text-end align-top tabular-nums">{Number(l.qty).toLocaleString('en-US', { maximumFractionDigits: 3 })}</td>
                  <td className="py-2.5 ps-4 text-end align-top tabular-nums">{num(l.unitPrice)}</td>
                  <td className="py-2.5 ps-4 text-end align-top tabular-nums">{num(l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex flex-wrap items-start justify-between gap-8 break-inside-avoid">
            {open ? (
              <div className="flex max-w-[95mm] flex-col gap-1.5">
                <p className={h + ' mb-0'}>{p.payTo}</p>
                <p className="whitespace-pre-line text-[11px] leading-relaxed text-body" dir="auto">{bank.text}</p>
                <p className="text-[11px] text-body">{fill(p.payRef, { n: inv.invoiceNo })}</p>
                {WALLETS.map((w) => (
                  <div key={w.method} className="mt-2 flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a static payment code on a printed page */}
                    <img src={w.qr} alt={w.name} className="w-[30mm] shrink-0" />
                    <p className="text-[11px]">{fill(p.payWallet, { w: w.name })}</p>
                  </div>
                ))}
              </div>
            ) : <div />}
            <dl className="flex min-w-[72mm] flex-col text-[12px]">
              <div className="flex items-center justify-between gap-6 bg-primary px-3 py-2.5 text-white">
                <dt>{t.total}</dt>
                <dd className="text-[16px] tabular-nums" dir="ltr">{num(inv.total)} {inv.currency}</dd>
              </div>
              {Number(inv.amountPaid) > 0 && (
                <div className="flex items-center justify-between gap-6 border-b border-line px-3 py-2"><dt className="text-body">{t.paid}</dt><dd className="tabular-nums" dir="ltr">{num(inv.amountPaid)} {inv.currency}</dd></div>
              )}
              {inv.status !== 'void' && Number(inv.amountPaid) > 0 && (
                <div className="flex items-center justify-between gap-6 px-3 py-2"><dt>{t.balance}</dt><dd className="text-[14px] tabular-nums" dir="ltr">{num(balance)} {inv.currency}</dd></div>
              )}
            </dl>
          </div>
        </section>

        {inv.notes && <p className="whitespace-pre-line rounded-xs bg-bg p-3 text-body print:border print:border-line print:bg-white" dir="auto">{inv.notes}</p>}

        {/* 5. signatures */}
        <section className="mt-auto grid grid-cols-2 gap-12 pt-6 break-inside-avoid">
          {[t.wb.senderSign, t.wb.receiverSign].map((label) => (
            <div key={label} className="flex flex-col gap-2">
              <div className="h-12 border-b border-ink" />
              <span className="text-[11px] text-body">{label}</span>
            </div>
          ))}
        </section>

        <footer className="flex items-center justify-between gap-4 border-t border-line pt-3 text-[10px] text-muted">
          <span>{p.thanks}</span>
          <span dir="ltr">{inv.invoiceNo}</span>
        </footer>
      </article>
    </div>
  );
}
