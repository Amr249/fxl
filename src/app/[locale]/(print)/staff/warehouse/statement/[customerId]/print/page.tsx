import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { PrintNow } from '@/modules/labels/components';
import { requireStaff } from '@/modules/staff/session';
import { dict } from '@/modules/warehouse/i18n';
import { opsDict } from '@/modules/warehouse/ops-i18n';
import { opsRepo } from '@/modules/warehouse/ops-repo';
import { warehouseRepo } from '@/modules/warehouse/repo';
import { n3, receiptTotals } from '@/modules/warehouse/views';

// Customer goods statement on A4, outside the console shell: goods still in the China warehouse. Quantities only, no money.
export const metadata: Metadata = { title: 'Goods statement' };

export default async function StatementPrintPage({ params }: { params: Promise<{ locale: string; customerId: string }> }) {
  const { locale, customerId } = await params;
  await requireStaff(locale, ['ops', 'finance']);
  if (!/^[0-9a-f-]{36}$/i.test(customerId)) notFound();
  const c = await warehouseRepo.customer(customerId);
  if (!c) notFound();
  const t = dict(locale);
  const d = opsDict(locale);
  const rows = await opsRepo.statement(c.id);
  const tot = receiptTotals(rows.map((x) => x.r));
  const th = 'border-b border-ink px-2 py-2 text-start font-normal';
  const td = 'border-b border-line px-2 py-2 align-top';

  return (
    <div className="min-h-dvh bg-bg py-8 print:bg-white print:py-0">
      <style>{'@page { size: A4; margin: 12mm; } @media print { html, body { background: #fff !important; } }'}</style>
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end px-4 print:hidden"><PrintNow label={d.print} /></div>

      <article className="mx-auto flex w-full max-w-[210mm] flex-col gap-6 bg-white p-[12mm] text-[12px] text-ink print:p-0">
        <header className="flex items-start justify-between gap-8 border-b-2 border-primary pb-5">
          <div className="flex flex-col gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- a plain image prints reliably */}
            <img src="/brand/fxl-logo-primary.svg" alt="FXL" className="mb-1 h-10 w-auto self-start" />
            <p className="text-[13px]">{c.fullName}{c.companyName && <> · <bdi>{c.companyName}</bdi></>}</p>
            <p className="text-[11px] text-body"><bdi dir="ltr">{c.accountCode}</bdi> · <bdi dir="ltr">{c.phone}</bdi></p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <h1 className="text-[22px] leading-none text-primary">{d.statement}</h1>
            <p className="text-[11px] text-body">{d.printedOn}: {fmtDate(new Date(), locale)}</p>
          </div>
        </header>

        <table className="w-full text-[11px]">
          <thead>
            <tr>{[d.col.date, d.col.receipt, d.col.description, d.col.cartons, d.col.kg, d.col.cbm, d.col.condition, d.col.order].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map(({ r, orderNo, forOrderNo }) => (
              <tr key={r.id} className="break-inside-avoid">
                <td className={`${td} whitespace-nowrap`}>{fmtDate(r.receivedAt, locale)}</td>
                <td className={`${td} whitespace-nowrap`}><bdi dir="ltr">{r.receiptNo}</bdi></td>
                <td className={td}>{[r.supplierName, r.description].filter(Boolean).join(' · ') || '—'}</td>
                <td className={`${td} tabular-nums`} dir="ltr">{r.cartons}</td>
                <td className={`${td} tabular-nums`} dir="ltr">{n3(r.weightKg)}</td>
                <td className={`${td} tabular-nums`} dir="ltr">{n3(r.cbm)}</td>
                <td className={`${td} whitespace-nowrap`}>{t.condition[r.condition] ?? r.condition}{r.readyAt && <> · {d.ready}</>}</td>
                <td className={`${td} whitespace-nowrap`}>{forOrderNo ?? orderNo ? <bdi dir="ltr">{forOrderNo ?? orderNo}</bdi> : '—'}</td>
              </tr>
            ))}
            {!rows.length && <tr><td className={td} colSpan={8}>{d.emptyStatement}</td></tr>}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="text-[12px]">
                <td className="px-2 py-3" colSpan={3}>{d.total} · {rows.length}</td>
                <td className="px-2 py-3 tabular-nums" dir="ltr">{tot.cartons.toLocaleString('en-US')}</td>
                <td className="px-2 py-3 tabular-nums" dir="ltr">{n3(tot.kg)}</td>
                <td className="px-2 py-3 tabular-nums" dir="ltr">{n3(tot.cbm)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </article>
    </div>
  );
}
