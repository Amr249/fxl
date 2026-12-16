import Link from '@/ui/link';
import { redirect } from 'next/navigation';
import { lastPage, PAGE_SIZE, pageHref, pageNo } from '@/lib/paging';
import { searchQ } from '@/lib/search';
import { approves, invoiceScope } from '@/modules/billing/access';
import { InvoicesTable } from '@/modules/billing/components';
import { CreateDraftsForm, ShippingDefaultsForm } from '@/modules/billing/draft-forms';
import { DRAFT_DAYS_AHEAD, shippingDefaults } from '@/modules/billing/drafts';
import { dict } from '@/modules/billing/i18n';
import { INVOICE_KINDS } from '@/modules/billing/kinds';
import { billingRepo } from '@/modules/billing/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { invoiceBulkAction } from '@/modules/billing/staff-actions';
import { bulkText } from '@/modules/staff/bulk-i18n';
import type { BulkAction } from '@/ui/table-kit';
import { Alert, ButtonLink, Card, Checkbox, EmptyState, Frame, PageHead, SearchInput, Select, Stat } from '@/ui';

const STATUSES = ['draft', 'approved', 'unpaid', 'partially_paid', 'paid', 'void'];

export default async function StaffInvoicesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; kind?: string; q?: string; overdue?: string; page?: string; new?: string; drafts?: string; discarded?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale, ['finance', 'ops', 'support']);
  if (sp.new === '1') redirect(`/${locale}/staff/invoices/new`); // the address older links use
  const approver = approves(me.role);
  const scope = invoiceScope(me); // a sales employee: their own customers
  const t = dict(locale);
  const status = STATUSES.includes(sp.status ?? '') ? sp.status : undefined;
  const kind = (INVOICE_KINDS as readonly string[]).includes(sp.kind ?? '') ? sp.kind : undefined;
  const q = searchQ(sp.q);
  const sd = staffDict(locale);
  const overdue = sp.overdue === '1';
  const setup = approver && sp.drafts === '1';
  const page = pageNo(sp.page);
  const [{ rows, total }, k, def] = await Promise.all([billingRepo.staffList({ status, kind, q, overdue, page, ...scope }), billingRepo.staffCounts(scope.ownerId), setup ? shippingDefaults() : null]);
  const base = `/${locale}/staff/invoices`;
  const href = pageHref(base, { q, status, kind, overdue: overdue && '1' });
  // a page past the end (the list shrank, or a typed number) goes to the last page
  if (!rows.length && total > 0 && page > 1) redirect(href(lastPage(total)));
  const b = bulkText(locale);
  // approve: the accountant and management; send and delete (an invoice the customer never saw): everyone here, re-checked by the action
  const bulk: BulkAction[] = [
    ...(approver ? [{ key: 'approve', label: b.approve, icon: 'check' as const, action: invoiceBulkAction, extra: { cmd: 'approve' } }] : []),
    { key: 'send', label: t.fin.sendBtn, icon: 'send', action: invoiceBulkAction, extra: { cmd: 'send' } },
    { key: 'discard', label: b.del, icon: 'trash', action: invoiceBulkAction, extra: { cmd: 'discard' }, danger: true, confirm: t.fin.discardSub },
  ];

  return (
    <>
      <PageHead title={t.staff.title}
        action={<>
          {approver && !setup && <ButtonLink href={`${base}?drafts=1`} variant="white" size="sm" icon="container">{t.fin.preBtn}</ButtonLink>}
          <ButtonLink href={`${base}/new`} variant="accent" icon="plus">{t.staff.newInvoice}</ButtonLink>
        </>} />
      <Frame cols={4} className="mb-6">
        <Stat tone={approver && k.drafts ? 'accent' : 'plain'} icon="document" label={t.fin.kpiDrafts} value={k.drafts} href={`${base}?status=draft`} />
        <Stat tone={k.approved && !approver ? 'accent' : 'plain'} icon="send" label={t.fin.kpiApproved} value={k.approved} href={`${base}?status=approved`} />
        <Stat tone="primary" icon="invoice" label={t.staff.kpiOpen} value={k.open} href={`${base}?status=unpaid`} />
        <Stat icon="clock" label={t.staff.kpiOverdue} value={k.overdue} href={`${base}?overdue=1`} />
      </Frame>

      {sp.discarded === '1' && <div className="mb-6"><Alert tone="success">{t.fin.discarded}</Alert></div>}

      {setup && def && (
        <Card label={t.staff.label} title={t.fin.preTitle} className="mb-6" action={<Link href={base} className="text-sm text-muted hover:text-primary">{t.staff.close}</Link>}>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            <CreateDraftsForm locale={locale} days={DRAFT_DAYS_AHEAD} />
            <ShippingDefaultsForm locale={locale} pricePerCbm={def.pricePerCbm} currency={def.currency} />
          </div>
        </Card>
      )}

      <Card>
        <form className="mb-5 flex flex-wrap items-center gap-2">
          <SearchInput q={q} placeholder={t.staff.search} clearLabel={sd.search.clear} className="w-full sm:w-80" />
          <Select name="status" defaultValue={status ?? ''} className="w-full text-sm sm:w-48">
            <option value="">{t.staff.allStatuses}</option>
            {STATUSES.map((x) => <option key={x} value={x}>{t.status[x]}</option>)}
          </Select>
          <Select name="kind" defaultValue={kind ?? ''} className="w-full text-sm sm:w-44">
            <option value="">{t.fin.allKinds}</option>
            {INVOICE_KINDS.map((x) => <option key={x} value={x}>{t.kind[x]}</option>)}
          </Select>
          <Checkbox name="overdue" value="1" defaultChecked={overdue} label={t.staff.overdueOnly} className="px-2" />
          <button className="h-12 rounded-xs bg-bg px-4 text-sm text-primary hover:bg-tint">{t.staff.filter}</button>
        </form>
        <InvoicesTable rows={rows} t={t} locale={locale} hrefBase={base} staff kit={{ actions: bulk, discard: { action: invoiceBulkAction, confirm: t.fin.discardSub } }} empty={q ? <EmptyState icon="search" title={sd.search.none} sub={sd.search.noneSub} /> : <EmptyState icon="invoice" title={t.empty.all} />} />
        <div className="-mx-5 mt-5 -mb-5 sm:-mx-6 sm:-mb-6"><Pager d={sd} page={page} total={total} size={PAGE_SIZE} href={href} /></div>
      </Card>
    </>
  );
}
