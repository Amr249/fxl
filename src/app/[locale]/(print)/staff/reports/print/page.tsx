import type { Metadata } from 'next';
import { fmtDate } from '@/lib/format';
import { PrintNow } from '@/modules/labels/components';
import { dict } from '@/modules/reports/i18n';
import { currencyNote, headlines, money, periodLabel, reportSections } from '@/modules/reports/sections';
import { financeReport, isReportKind, parseAnchor, type ReportKind } from '@/modules/reports/service';
import { PrintSections } from '@/modules/reports/ui';
import { requireStaff } from '@/modules/staff/session';

// A financial report on A4, outside the console shell. "Save as PDF" in the browser's print dialog gives the PDF.
export const metadata: Metadata = { title: 'Financial report' };

export default async function ReportPrintPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ kind?: string; day?: string }> }) {
  const { locale } = await params;
  await requireStaff(locale, ['finance']);
  const q = await searchParams;
  const kind: ReportKind = isReportKind(q.kind) ? q.kind : 'daily';
  const d = dict(locale);
  const r = await financeReport(kind, parseAnchor(q.day));
  const heads = headlines(r, locale);

  return (
    <div className="min-h-dvh bg-bg py-8 print:bg-white print:py-0">
      <style>{'@page { size: A4; margin: 12mm; } @media print { html, body { background: #fff !important; } }'}</style>
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end px-4 print:hidden"><PrintNow label={d.print} /></div>

      <article className="mx-auto flex w-full max-w-[210mm] flex-col gap-6 bg-white p-[12mm] text-[12px] text-ink print:p-0">
        <header className="flex items-start justify-between gap-8 border-b-2 border-primary pb-5">
          <div className="flex flex-col gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- a plain image prints reliably */}
            <img src="/brand/fxl-logo-primary.svg" alt="FXL" className="mb-1 h-10 w-auto self-start" />
            <p className="text-[13px]">{d.period}: <bdi>{periodLabel(r, locale)}</bdi></p>
            <p className="text-[11px] text-body"><bdi dir="ltr">{r.from}</bdi>{r.from !== r.to && <> – <bdi dir="ltr">{r.to}</bdi></>}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <h1 className="text-[22px] leading-none text-primary">{d.reportOf[kind]}</h1>
            <p className="text-[11px] text-body">{d.printedOn}: {fmtDate(new Date(), locale, true)}</p>
          </div>
        </header>

        <div className={`grid gap-2 ${heads.length === 3 ? 'grid-cols-3' : 'grid-cols-4'}`}>
          {heads.map((h) => {
            const sub = [h.note, currencyNote(h.amount, locale)].filter(Boolean).join(' · ');
            return (
              <div key={h.key} className="flex flex-col gap-1.5 rounded-xs border border-line p-3">
                <p className="text-[11px] text-body">{h.label} ({d.usd})</p>
                <p className="text-[17px] tabular-nums" dir="ltr">{money(h.usd)}</p>
                {sub && <p className="text-[10px] leading-relaxed text-body">{sub}</p>}
              </div>
            );
          })}
        </div>

        {r.missingRates.length > 0 && <p className="border border-line p-3 text-[11px] leading-relaxed">{d.missing} <bdi dir="ltr">{r.missingRates.join(', ')}</bdi></p>}

        <PrintSections sections={reportSections(r, locale)} empty={d.empty} />
      </article>
    </div>
  );
}
