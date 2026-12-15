import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { dict } from '@/modules/accounting/i18n';
import { accountingRepo } from '@/modules/accounting/repo';
import { isUuid } from '@/modules/accounting/shared';
import { PrintNow } from '@/modules/labels/components';
import { requireStaff } from '@/modules/staff/session';
import { Money } from '@/ui';

// One receipt or payment voucher on A4 (half page), outside the console shell.
export const metadata: Metadata = { title: 'Voucher' };

export default async function VoucherPrintPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  await requireStaff(locale, ['finance']);
  if (!isUuid(id)) notFound();
  const r = await accountingRepo.voucher(id);
  if (!r) notFound();
  const t = dict(locale);
  const v = r.voucher;
  const receipt = v.kind === 'receipt';
  const name = (ar: string, en: string) => (locale === 'en' ? en : ar);
  const rows: [string, React.ReactNode][] = [
    [receipt ? t.vouchers.partyIn : t.vouchers.partyOut, v.party ?? r.customerName ?? '—'],
    ...(r.customerCode ? [[t.col.customer, <><bdi dir="ltr">{r.customerCode}</bdi> · {r.customerName}</>] as [string, React.ReactNode]] : []),
    [t.col.amount, <Money key="a" amount={v.amount} currency={v.currency} className="text-[15px]" />],
    ...(v.currency !== 'USD' ? [[t.vouchers.valueUsd, <><Money amount={v.amountUsd} currency="USD" /> <span className="text-body">· {t.col.rate} <bdi dir="ltr">{Number(v.rate)}</bdi></span></>] as [string, React.ReactNode]] : []),
    [t.col.cashAccount, <><bdi dir="ltr">{r.cashCode}</bdi> · {name(r.cashAr, r.cashEn)}</>],
    [t.col.counterAccount, <><bdi dir="ltr">{r.counterCode}</bdi> · {name(r.counterAr, r.counterEn)}</>],
    [t.vouchers.description, <span key="d" dir="auto">{v.description}</span>],
    ...(r.entryNo ? [[t.vouchers.entry, <bdi key="e" dir="ltr">{r.entryNo}</bdi>] as [string, React.ReactNode]] : []),
  ];

  return (
    <div className="min-h-dvh bg-bg py-8 print:bg-white print:py-0">
      <style>{'@page { size: A4; margin: 12mm; } @media print { html, body { background: #fff !important; } }'}</style>
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end px-4 print:hidden"><PrintNow label={t.print} /></div>
      <article className="mx-auto flex w-full max-w-[210mm] flex-col gap-6 bg-white p-[12mm] text-[12px] text-ink print:p-0">
        <header className="flex items-start justify-between gap-8 border-b-2 border-primary pb-5">
          {/* eslint-disable-next-line @next/next/no-img-element -- a plain image prints reliably */}
          <img src="/brand/fxl-logo-primary.svg" alt="FXL" className="h-10 w-auto" />
          <div className="flex flex-col items-end gap-2">
            <h1 className="text-[22px] leading-none text-primary">{receipt ? t.vouchers.receipt : t.vouchers.payment}</h1>
            <p className="text-[13px]"><bdi dir="ltr">{v.voucherNo}</bdi></p>
            <p className="text-[11px] text-body">{fmtDate(v.day, locale)}</p>
          </div>
        </header>
        <table className="w-full text-[12px]">
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label}>
                <th className="w-[38mm] border-b border-line px-2 py-2.5 text-start align-top font-normal text-body">{label}</th>
                <td className="border-b border-line px-2 py-2.5">{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <footer className="mt-10 grid grid-cols-2 gap-10 text-[11px] text-body">
          <div className="border-t border-ink pt-2">{t.vouchers.receiver}</div>
          <div className="border-t border-ink pt-2">{t.vouchers.accountant}{r.staffName ? <> · {r.staffName}</> : null}</div>
        </footer>
      </article>
    </div>
  );
}
