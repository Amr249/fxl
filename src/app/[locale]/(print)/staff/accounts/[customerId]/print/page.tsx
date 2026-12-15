import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { accountCustomer, statement, statementRange } from '@/modules/billing/accounts';
import { dict } from '@/modules/billing/i18n';
import { PrintNow } from '@/modules/labels/components';
import { requireStaff } from '@/modules/staff/session';

// Customer account statement on A4, outside the console shell: invoices (debit), confirmed payments (credit), running balance per currency.
export const metadata: Metadata = { title: 'Account statement' };

const num = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function AccountStatementPrintPage({ params, searchParams }: { params: Promise<{ locale: string; customerId: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { locale, customerId } = await params;
  await requireStaff(locale, ['finance']);
  if (!/^[0-9a-f-]{36}$/i.test(customerId)) notFound();
  const c = await accountCustomer(customerId);
  if (!c) notFound();
  const t = dict(locale);
  const f = t.fin;
  const sp = await searchParams;
  const range = statementRange(sp.from, sp.to);
  const blocks = await statement(c.id, range);
  const th = 'border-b border-ink px-2 py-2 text-start font-normal';
  const td = 'border-b border-line px-2 py-2 align-top';
  const day = (d?: string) => (d ? fmtDate(`${d}T12:00:00+03:00`, locale) : '…');

  return (
    <div className="min-h-dvh bg-bg py-8 print:bg-white print:py-0">
      <style>{'@page { size: A4; margin: 12mm; } @media print { html, body { background: #fff !important; } }'}</style>
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end px-4 print:hidden"><PrintNow label={f.print} /></div>

      <article className="mx-auto flex w-full max-w-[210mm] flex-col gap-6 bg-white p-[12mm] text-[12px] text-ink print:p-0">
        <header className="flex items-start justify-between gap-8 border-b-2 border-primary pb-5">
          <div className="flex flex-col gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- a plain image prints reliably */}
            <img src="/brand/fxl-logo-primary.svg" alt="FXL" className="mb-1 h-10 w-auto self-start" />
            <p className="text-[13px]">{c.fullName}{c.companyName && <> · <bdi>{c.companyName}</bdi></>}</p>
            <p className="text-[11px] text-body"><bdi dir="ltr">{c.accountCode}</bdi> · <bdi dir="ltr">{c.phone}</bdi></p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <h1 className="text-[22px] leading-none text-primary">{f.statementTitle}</h1>
            {(range.from || range.to) && <p className="text-[11px] text-body">{f.period}: {day(range.from)} — {day(range.to)}</p>}
            <p className="text-[11px] text-body">{f.printedOn}: {fmtDate(new Date(), locale)}</p>
          </div>
        </header>

        {!blocks.length && <p className="text-body">{f.noMoves}</p>}

        {blocks.map((b) => (
          <section key={b.currency} className="flex flex-col gap-2">
            <h2 className="text-[13px] text-primary" dir="ltr">{b.currency}</h2>
            <table className="w-full text-[11px]">
              <thead>
                <tr>{[f.date, f.description, f.debit, f.credit, f.balance].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
              </thead>
              <tbody>
                <tr>
                  <td className={td} colSpan={4}>{f.opening}</td>
                  <td className={`${td} tabular-nums`} dir="ltr">{num(b.opening)}</td>
                </tr>
                {b.rows.map((r) => (
                  <tr key={r.key} className="break-inside-avoid">
                    <td className={`${td} whitespace-nowrap`}>{fmtDate(r.at, locale)}</td>
                    <td className={td}>
                      {r.type === 'invoice'
                        ? <>{f.invoiceRow} <bdi dir="ltr">{r.invoiceNo}</bdi> · {t.kind[r.kind ?? 'other'] ?? r.kind} · <bdi dir="ltr">{r.orderNo}</bdi></>
                        : <>{f.paymentRow} · {t.method[r.method ?? ''] ?? r.method} · {f.forInvoice} <bdi dir="ltr">{r.invoiceNo}</bdi></>}
                    </td>
                    <td className={`${td} tabular-nums`} dir="ltr">{r.debit ? num(r.debit) : ''}</td>
                    <td className={`${td} tabular-nums`} dir="ltr">{r.credit ? num(r.credit) : ''}</td>
                    <td className={`${td} tabular-nums`} dir="ltr">{num(r.balance)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="text-[12px]">
                  <td className="px-2 py-3" colSpan={2}>{f.closing}</td>
                  <td className="px-2 py-3 tabular-nums" dir="ltr">{num(b.debit)}</td>
                  <td className="px-2 py-3 tabular-nums" dir="ltr">{num(b.credit)}</td>
                  <td className="px-2 py-3 tabular-nums" dir="ltr">{num(b.closing)} {b.currency}</td>
                </tr>
              </tfoot>
            </table>
          </section>
        ))}
      </article>
    </div>
  );
}
