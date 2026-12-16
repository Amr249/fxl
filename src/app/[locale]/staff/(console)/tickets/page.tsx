import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { fmtDate } from '@/lib/format';
import { fill } from '@/lib/i18n';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { TicketStatus, categoryLabel, waitedFor } from '@/modules/support/components';
import { dict } from '@/modules/support/i18n';
import { supportRepo, ticketOwnerScope } from '@/modules/support/repo';
import { TICKET_CATEGORIES, TICKET_STATUSES } from '@/modules/support/schema';
import { ButtonLink, Card, EmptyState, Input, PageHead, Select, TabLinks, Table, cx } from '@/ui';
import { Bulk, InlineSelect, RowActions, RowCheck, SelectAll } from '@/ui/table-kit';
import { ticketBulkAction } from '@/modules/support/staff-actions';
import { bulkText } from '@/modules/staff/bulk-i18n';

type SP = { q?: string; status?: string; category?: string; assigned?: string };

export default async function StaffTicketsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SP & { page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const st = await requireStaff(locale, ['support', 'ops']);
  const t = dict(locale);
  const s = t.staff;
  // '' = open + answered (default), 'all' = everything, or one status
  const status = sp.status === 'all' ? 'all' : (TICKET_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status! : '';
  const category = (TICKET_CATEGORIES as readonly string[]).includes(sp.category ?? '') ? sp.category : undefined;
  const assigned = sp.assigned === 'me' || sp.assigned === 'none' ? sp.assigned : undefined;
  const q = sp.q?.trim().slice(0, 80) || undefined;
  const page = pageNo(sp.page);
  const { rows, total } = await supportRepo.queue({ status: status === 'all' ? undefined : status || 'active', category, q, assigned, staffId: st.id, owner: ticketOwnerScope(st), page, size: PAGE_SIZE });

  const base = `/${locale}/staff/tickets`;
  const href = (p: SP) => {
    const v = { q, status: status || undefined, category, assigned, ...p };
    const qs = new URLSearchParams(Object.entries(v).filter(([, x]) => x) as [string, string][]).toString();
    return qs ? `${base}?${qs}` : base;
  };
  const open = (id: string) => `${base}/${id}`;
  // tabs and the filter form leave the page number out, so a new filter starts at page 1
  const pageLink = pageHref(base, { q, status, category, assigned });
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(pageLink(lastPage(total)));
  const b = bulkText(locale);
  const statusOptions = TICKET_STATUSES.map((x) => ({ value: x, label: t.status[x] }));

  return (
    <>
      <PageHead title={s.title} action={<ButtonLink href={`/${locale}/staff/tickets/new`} variant="accent" icon="plus">{t.newTicket}</ButtonLink>} />
      <div className="mb-4">
        <TabLinks tabs={[
          { href: href({ assigned: '' }), label: s.everyone, active: !assigned },
          { href: href({ assigned: 'me' }), label: s.mine, active: assigned === 'me' },
          { href: href({ assigned: 'none' }), label: s.unassigned, active: assigned === 'none' },
        ]} />
      </div>
      <Card>
        <form className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_200px_200px_auto]">
          {assigned && <input type="hidden" name="assigned" value={assigned} />}
          <Input name="q" defaultValue={q ?? ''} placeholder={s.search} className="h-10 text-sm" aria-label={s.search} />
          <Select name="status" defaultValue={status} className="h-10 text-sm" aria-label={t.col.status}>
            <option value="">{s.activeStatuses}</option>
            <option value="all">{s.allStatuses}</option>
            {TICKET_STATUSES.map((x) => <option key={x} value={x}>{t.status[x]}</option>)}
          </Select>
          <Select name="category" defaultValue={category ?? ''} className="h-10 text-sm" aria-label={t.col.category}>
            <option value="">{s.allCategories}</option>
            {TICKET_CATEGORIES.map((x) => <option key={x} value={x}>{t.category[x]}</option>)}
          </Select>
          <button className="h-10 rounded-xs bg-primary px-5 text-sm text-white hover:bg-primary-deep">{s.searchBtn}</button>
        </form>

        {!rows.length ? <EmptyState icon="chat" title={s.empty} /> : (
          <>
            <div className="hidden lg:block">
              <Bulk ids={rows.map((r) => r.id)} locale={locale} actions={[
                { key: 'status', label: b.status, action: ticketBulkAction, field: { name: 'status', placeholder: b.pickStatus, options: statusOptions } },
                { key: 'assign', label: b.assignMe, icon: 'user', action: ticketBulkAction, extra: { cmd: 'assign' } },
              ]}>
              <Table head={[<SelectAll key="all" />, t.col.ticket, t.col.subject, t.col.customer, t.col.order, t.col.status, t.col.waiting, t.col.assigned, '']}>
                {rows.map((r) => (
                  <tr key={r.id} className={cx(r.status === 'open' && 'bg-tint/40')}>
                    <td className="w-10"><RowCheck id={r.id} label={r.ticketNo} /></td>
                    <td><Link href={open(r.id)} className="text-primary hover:text-accent-text"><bdi dir="ltr">{r.ticketNo}</bdi></Link></td>
                    <td className="max-w-72">
                      <Link href={open(r.id)} className="block truncate text-ink hover:text-primary">{r.subject}</Link>
                      <span className="text-xs text-muted">{categoryLabel(t, r.category)}</span>
                    </td>
                    <td>
                      <span className="block text-ink">{r.customerName}</span>
                      <bdi dir="ltr" className="text-xs text-muted">{r.accountCode}</bdi>
                    </td>
                    <td className="text-body">{r.orderNo ? <bdi dir="ltr">{r.orderNo}</bdi> : '—'}</td>
                    <td><InlineSelect action={ticketBulkAction} id={r.id} name="status" value={r.status} locale={locale} label={t.col.status} options={statusOptions}
                      tones={{ open: 'warn', answered: 'good', resolved: 'good' }} /></td>
                    <td className="whitespace-nowrap">
                      {r.status === 'open' ? <span className="text-accent-text">{waitedFor(t, r.lastMessageAt)}</span> : <span className="text-muted">{fmtDate(r.lastMessageAt, locale, true)}</span>}
                    </td>
                    <td className={cx('whitespace-nowrap', r.assignedTo === st.id ? 'text-primary' : 'text-body')}>{r.assigneeName ?? <span className="text-muted">{s.nobody}</span>}</td>
                    <td className="w-12"><RowActions locale={locale} view={open(r.id)} /></td>
                  </tr>
                ))}
              </Table>
              </Bulk>
            </div>
            <ul className="flex flex-col gap-2 lg:hidden">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link href={open(r.id)} className={cx('flex flex-col gap-2 rounded-xs p-4 hover:bg-tint', r.status === 'open' ? 'bg-tint/60' : 'bg-bg')}>
                    <span className="flex items-center justify-between gap-3"><bdi dir="ltr" className="text-sm text-primary">{r.ticketNo}</bdi><TicketStatus t={t} status={r.status} /></span>
                    <span className="text-[15px] text-ink">{r.subject}</span>
                    <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                      <span>{r.customerName}</span>
                      {r.orderNo && <bdi dir="ltr">{r.orderNo}</bdi>}
                      {r.status === 'open' ? <span className="text-accent-text">{waitedFor(t, r.lastMessageAt)}</span> : <span>{fmtDate(r.lastMessageAt, locale, true)}</span>}
                      <span>{r.assigneeName ?? s.nobody}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        {total > PAGE_SIZE
          ? <div className="-mx-5 mt-4 -mb-5 sm:-mx-6 sm:-mb-6"><Pager d={staffDict(locale)} page={page} total={total} size={PAGE_SIZE} href={pageLink} /></div>
          : <p className="mt-4 text-xs text-muted">{fill(s.count, { n: total })}</p>}
      </Card>
    </>
  );
}
