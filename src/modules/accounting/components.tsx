import Link from '@/ui/link';
import type { ReactNode } from 'react';
import { fill } from '@/lib/i18n';
import { fmtDate } from '@/lib/format';
import { Alert, ButtonLink, Input, Table, cx } from '@/ui';
import type { ModDict } from './i18n';
import type { Cell, Report, ReportQuery } from './reports';
import { queryString } from './reports';
import type { SyncResult } from './sync';

const fmt = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const isDayText = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

/** What the automatic posting left behind: an error, documents waiting for a rate, documents in closed months. */
export function SyncNotice({ sync, t, locale }: { sync: { result: SyncResult | null; error: string | null }; t: ModDict; locale: string }) {
  const r = sync.result;
  if (!sync.error && !r?.waiting.length && !r?.closedSkipped && !r?.more) return null;
  return (
    <div className="mb-6 flex flex-col gap-2">
      {sync.error && <Alert tone="danger">{t.sync.error}</Alert>}
      {!!r?.waiting.length && (
        <Alert tone="warning">
          {fill(t.sync.waiting, { n: r.waiting.length })}{' '}
          <Link href={`/${locale}/staff/finance/rates`} className="underline">{t.sync.ratesLink}</Link>
        </Alert>
      )}
      {!!r?.closedSkipped && <Alert tone="info">{fill(t.sync.closedSkipped, { n: r.closedSkipped })}</Alert>}
      {r?.more && <Alert tone="info">{t.sync.more}</Alert>}
    </div>
  );
}

/** From / to filter shared by the report pages. Extra fields go in `children`. */
export function RangeFilter({ q, t, children }: { q: { from: string; to: string }; t: ModDict; children?: ReactNode }) {
  return (
    <form className="flex flex-wrap items-end gap-2">
      {children}
      <label className="flex w-full flex-col gap-1 text-xs text-muted sm:w-40">{t.from}<Input name="from" type="date" dir="ltr" defaultValue={q.from} className="h-10 text-sm" /></label>
      <label className="flex w-full flex-col gap-1 text-xs text-muted sm:w-40">{t.to}<Input name="to" type="date" dir="ltr" defaultValue={q.to} className="h-10 text-sm" /></label>
      <button className="h-10 rounded-xs bg-bg px-4 text-sm text-primary hover:bg-tint">{t.show}</button>
    </form>
  );
}

/** Print view and CSV download of a report with the same filters. */
export function ReportLinks({ locale, t, page, report, q, extra }: { locale: string; t: ModDict; page: string; report: string; q: ReportQuery; extra?: Record<string, string> }) {
  const qs = queryString(q, extra);
  return (
    <>
      <ButtonLink href={`/${locale}/staff/accounting/${page}/print?${qs}`} target="_blank" variant="white" size="sm" icon="document">{t.print}</ButtonLink>
      <ButtonLink href={`/api/staff/accounting/export?${queryString(q, { report, locale })}`} prefetch={false} target="_blank" download variant="white" size="sm" icon="download">{t.csv}</ButtonLink>
    </>
  );
}

function cell(c: Cell, locale: string, print: boolean): ReactNode {
  if (c === null || c === '') return '';
  if (typeof c === 'number') return <span dir="ltr" className={cx('tabular-nums whitespace-nowrap', c < 0 && 'text-accent-text')}>{fmt(c)}</span>;
  if (typeof c === 'string') return isDayText(c) ? <span className="whitespace-nowrap">{fmtDate(c, locale)}</span> : c;
  const inner = c.ltr ? <bdi dir="ltr" className="whitespace-nowrap">{c.t}</bdi> : c.t;
  return c.href && !print ? <Link href={c.href} className="text-primary hover:underline">{inner}</Link> : inner;
}
const rowCls = (kind?: string) => (kind === 'total' ? 'bg-bg text-ink' : kind === 'section' ? 'text-primary' : '');

/** A report on the console page. */
export function ReportTable({ report, locale }: { report: Report; locale: string }) {
  return (
    <Table head={report.head}>
      {report.rows.map((r, i) => (
        <tr key={i} className={rowCls(r.kind)}>{r.cells.map((c, j) => <td key={j}>{cell(c, locale, false)}</td>)}</tr>
      ))}
    </Table>
  );
}

/** The same report on A4. */
export function ReportSheet({ report, locale, t }: { report: Report; locale: string; t: ModDict }) {
  const th = 'border-b border-ink px-2 py-2 text-start font-normal';
  const td = 'border-b border-line px-2 py-1.5 align-top';
  return (
    <article className="mx-auto flex w-full max-w-[210mm] flex-col gap-6 bg-white p-[12mm] text-[12px] text-ink print:p-0">
      <header className="flex items-start justify-between gap-8 border-b-2 border-primary pb-5">
        <div className="flex flex-col gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element -- a plain image prints reliably */}
          <img src="/brand/fxl-logo-primary.svg" alt="FXL" className="mb-1 h-10 w-auto self-start" />
          <p className="text-[11px] text-body">{t.inUsd}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <h1 className="text-[20px] leading-tight text-primary">{report.title}</h1>
          <p className="text-[12px]" dir="auto">{report.sub}</p>
          <p className="text-[11px] text-body">{t.printedOn}: {fmtDate(new Date(), locale)}</p>
        </div>
      </header>
      {report.warnings.map((w) => <p key={w} className="border border-accent-text px-3 py-2 text-accent-text">{w}</p>)}
      <table className="w-full text-[11px]">
        <thead><tr>{report.head.map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody>
          {report.rows.map((r, i) => (
            <tr key={i} className={cx('break-inside-avoid', r.kind === 'total' && 'bg-bg', r.kind === 'section' && 'text-primary')}>
              {r.cells.map((c, j) => <td key={j} className={td}>{cell(c, locale, true)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}
