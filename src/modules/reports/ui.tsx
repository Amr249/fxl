import { PAGE_SIZE, pageSlice } from '@/lib/paging';
import { searchRows } from '@/lib/search';
import type { StaffDict } from '@/modules/staff/i18n';
import { Pager } from '@/modules/staff/ui';
import { Card, EmptyState, Table } from '@/ui';
import { money, type Cell, type Section } from './sections';

function Value({ v, type }: { v: Cell; type: Section['cols'][number]['type'] }) {
  if (v === null || v === '') return <span className="text-muted">—</span>;
  if (typeof v === 'number') return <span dir="ltr" className="whitespace-nowrap tabular-nums">{type === 'money' ? money(v) : v.toLocaleString('en-US')}</span>;
  return <bdi>{v}</bdi>;
}

/**
 * The tables of a report as cards (console page). Wide tables scroll inside their card.
 * `paging` shows 20 rows of each table a page: `pageOf(key)` is that table's page, `href(key)` builds its page links.
 * The report is computed in memory, so the rows are sliced here; the print view and the Excel file keep every row.
 * `search` narrows the rows of every table to those with the words in any cell (`none` = the "no results" text);
 * the headline numbers above the tables are not touched.
 */
export function ReportSections({ sections, empty, paging, search }: {
  sections: Section[]; empty: string; paging?: { d: { pager: StaffDict['pager'] }; pageOf: (key: string) => number; href: (key: string) => (p: number) => string };
  search?: { q?: string; none: string };
}) {
  return (
    <div className="mt-5 grid gap-5">
      {sections.map((s) => {
        const found = searchRows(s.rows, search?.q, (row) => row.map((v) => (v == null ? '' : String(v))));
        const shown = paging ? pageSlice(found, paging.pageOf(s.key)) : { rows: found, total: found.length, page: 1 };
        return (
          <Card key={s.key} title={s.title} pad={false}>
            {s.rows.length && !found.length ? <div className="px-5 pb-5 sm:px-6 sm:pb-6"><EmptyState title={search?.none ?? empty} icon="search" /></div> : s.rows.length ? (
              <>
                <Table head={s.cols.map((c) => c.label)}>
                  {shown.rows.map((row, i) => (
                    <tr key={i}>{s.cols.map((c, j) => <td key={j} className={j === 0 ? 'text-ink' : undefined}><Value v={row[j] ?? null} type={c.type} /></td>)}</tr>
                  ))}
                </Table>
                {paging && <Pager d={paging.d} page={shown.page} total={shown.total} size={PAGE_SIZE} href={paging.href(s.key)} />}
              </>
            ) : <div className="px-5 pb-5 sm:px-6 sm:pb-6"><EmptyState title={empty} icon="document" /></div>}
          </Card>
        );
      })}
    </div>
  );
}

/** The same tables for the A4 print view. */
export function PrintSections({ sections, empty }: { sections: Section[]; empty: string }) {
  const th = 'border-b border-ink px-2 py-2 text-start font-normal';
  const td = 'border-b border-line px-2 py-2 align-top';
  return (
    <>
      {sections.map((s) => (
        <section key={s.key} className="flex flex-col gap-2">
          <h2 className="text-[14px] text-primary">{s.title}</h2>
          {s.rows.length ? (
            <table className="w-full text-[11px]">
              <thead><tr>{s.cols.map((c, j) => <th key={j} className={th}>{c.label}</th>)}</tr></thead>
              <tbody>
                {s.rows.map((row, i) => (
                  <tr key={i} className="break-inside-avoid">{s.cols.map((c, j) => <td key={j} className={td}><Value v={row[j] ?? null} type={c.type} /></td>)}</tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-[11px] text-body">{empty}</p>}
        </section>
      ))}
    </>
  );
}
